import type { ProjectAttention } from "../taskdo/types";
import { projectAfterContext } from "./afters";
import { projectDisplayStatus, waitingSince } from "./derive";
import type { Project } from "./types";
import { waitingLabel } from "./waiting-label";

export type ProjectStatusContext = {
  label: string;
  rowLabel: string;
  sortKey: string;
};

export function projectStatusContext(
  project: Project,
  conditions: readonly ProjectAttention[],
  projects: readonly Project[],
  now: Date = new Date(),
): ProjectStatusContext | null {
  const status = projectDisplayStatus(project, conditions, projects);
  if (status === "after") {
    const context = projectAfterContext(project.id, conditions, projects);
    return context
      ? {
          label: context.detailLabel,
          rowLabel: context.rowLabel,
          sortKey: context.sortKey,
        }
      : null;
  }
  if (status === "waiting") {
    const since = waitingSince(project, conditions);
    if (since == null) return null;
    const elapsed = waitingLabel(since, now);
    const label = elapsed === "just now" ? elapsed : `for ${elapsed}`;
    return { label, rowLabel: label, sortKey: since };
  }
  return null;
}
