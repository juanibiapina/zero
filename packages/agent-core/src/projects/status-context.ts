import { blockerIndex, blockerLabel, projectAttention, projectTasks, type BlockerSource } from "../tasks/blockers";
import type { TaskBlocker } from "../taskdo/types";
import type { Project, ProjectDisplayStatus } from "./types";

export type ProjectStatusContext = {
  status: ProjectDisplayStatus;
  // The Project's status pill: "Active · 2 to do", "Waiting · Gas bill arrives".
  label: string;
  // The caption under the Project in a list: "2 to do · 1 blocked", "Add the next step".
  rowLabel: string;
  // Which icon fits the first reason of a Waiting Project.
  reasonKind: "waiting" | "after" | null;
};

const countTasks = (n: number) => `${n} ${n === 1 ? "task" : "tasks"}`;

export function projectStatusContext(project: Project, source: BlockerSource): ProjectStatusContext {
  const index = blockerIndex(source);
  const attention = projectAttention(project, index);
  const reason = (blocker: TaskBlocker) => blockerLabel(blocker, index, project.id).replace(/^Waiting: /, "");
  switch (attention.status) {
    case "active":
      return {
        status: "active",
        label: `Active · ${attention.doable} to do`,
        rowLabel: `${attention.doable} to do${attention.blocked ? ` · ${attention.blocked} blocked` : ""}`,
        reasonKind: null,
      };
    case "waiting": {
      const reasons = attention.reasons.map(reason).join(" · ");
      return {
        status: "waiting",
        label: reasons ? `Waiting · ${reasons}` : "Waiting",
        rowLabel: reasons || "Every task is blocked",
        reasonKind: attention.reasons[0]?.kind === "waiting" ? "waiting" : "after",
      };
    }
    case "no-next-step":
      return { status: "no-next-step", label: "No next step", rowLabel: "Add the next step", reasonKind: null };
    case "backlog":
      return { status: "backlog", label: "Backlog", rowLabel: countTasks(projectTasks(project.id, index).length), reasonKind: null };
    case "done":
      return { status: "done", label: "Done", rowLabel: countTasks(projectTasks(project.id, index).length), reasonKind: null };
  }
}
