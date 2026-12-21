// What the "Waits for" sheet and the completion "Waiting…" sheet offer, shared
// by mobile and web so both list the same choices with the same reasons.
import type { Task, TaskBlocker, WaitingCondition } from "../taskdo/types";
import {
  blockerIndex,
  blockerLabel,
  blockerRefusal,
  conditionHolds,
  openBlockers,
  projectTasks,
  type BlockerRefusal,
  shorten,
  type BlockerSource,
} from "./blockers";
import { compareByOrder } from "./order";
import { taskProjectId } from "./parent";

const REFUSAL_CAPTION: Record<BlockerRefusal, string> = {
  duplicate: "Already added",
  self: "Same task",
  "own-project": "Its own Project",
  cycle: "Would make a loop",
  "missing-blocker": "Already done",
};

export type BlockerOption = {
  blocker: TaskBlocker;
  title: string;
  caption: string | null;
  // Why it cannot be picked, shown in place of the caption; null when it can.
  refusal: string | null;
};

export type BlockerSheet = {
  current: { blocker: TaskBlocker; label: string }[];
  // The previous open Task in the Project's order, when waiting for it is allowed.
  above: { taskId: string; text: string } | null;
  // "Wait for “…”": a new condition from the typed text.
  create: { text: string } | null;
  heading: string | null;
  options: BlockerOption[];
  hint: string | null;
};

const MAX_MATCHES = 7;

type SheetTask = Pick<Task, "id" | "parent" | "blockers">;

export function blockerSheet(source: BlockerSource, task: SheetTask, query: string): BlockerSheet {
  const index = blockerIndex(source);
  const projectId = taskProjectId(task);
  const option = (blocker: TaskBlocker, title: string, caption: string | null): BlockerOption => {
    const refusal = blockerRefusal(index, task, blocker);
    return { blocker, title, caption, refusal: refusal ? REFUSAL_CAPTION[refusal] : null };
  };
  const holdsCaption = (conditionId: string) => {
    const icons = [...new Set(conditionHolds(conditionId, index).map((held) => {
      const heldProject = taskProjectId(held);
      return heldProject ? index.projects.get(heldProject)?.icon ?? "" : "";
    }))].filter(Boolean);
    return icons.length ? `Holds ${icons.join(" ")}` : "Holds nothing";
  };
  const conditionOption = (condition: WaitingCondition) =>
    option({ kind: "waiting", conditionId: condition.id }, condition.text, holdsCaption(condition.id));
  const taskOption = (other: Task) => {
    const otherProject = taskProjectId(other);
    const project = otherProject && otherProject !== projectId ? index.projects.get(otherProject) : undefined;
    return option({ kind: "task", taskId: other.id }, other.text, project ? `${project.icon} ${project.title}` : null);
  };
  const attached = (condition: WaitingCondition) =>
    task.blockers.some((blocker) => blocker.kind === "waiting" && blocker.conditionId === condition.id);

  const current = openBlockers(task, index).map((blocker) => ({ blocker, label: blockerLabel(blocker, index, projectId) }));
  const siblings = projectId ? projectTasks(projectId, index) : [];
  const position = siblings.findIndex((sibling) => sibling.id === task.id);
  const previous = position > 0 ? siblings[position - 1] : null;
  const above = previous && !blockerRefusal(index, task, { kind: "task", taskId: previous.id })
    ? { taskId: previous.id, text: previous.text }
    : null;

  const needle = query.trim().toLowerCase();
  if (!needle) {
    const conditions = index.data.conditions.filter((condition) => !attached(condition) &&
      conditionHolds(condition.id, index).some((held) => projectId != null && taskProjectId(held) === projectId));
    const others = siblings.filter((sibling) => sibling.id !== task.id);
    const options = [...conditions.map(conditionOption), ...others.map(taskOption)];
    return {
      current, above, create: null,
      heading: options.length ? "In this Project" : null,
      options,
      hint: options.length ? null : "Type what it waits for, or search for a task or Project.",
    };
  }
  const conditions = index.data.conditions
    .filter((condition) => !attached(condition) && condition.text.toLowerCase().includes(needle));
  const projects = index.data.projects
    .filter((project) => project.state !== "done" && project.title.toLowerCase().includes(needle));
  const tasks = index.data.tasks
    .filter((other) => other.id !== task.id && other.text.toLowerCase().includes(needle))
    .sort((a, b) => Number(taskProjectId(b) === projectId) - Number(taskProjectId(a) === projectId) || compareByOrder(a, b));
  const options = [
    ...conditions.map(conditionOption),
    ...projects.map((project) => option({ kind: "project", projectId: project.id }, `${project.icon} ${project.title}`, "Until the Project is done")),
    ...tasks.map(taskOption),
  ].slice(0, MAX_MATCHES);
  return { current, above, create: { text: query.trim() }, heading: null, options, hint: null };
}

export type WaitAfterChoices = {
  // The Project's open Tasks, in manual order, without the completed one.
  tasks: Task[];
  // The next open Task after the completed one, or else the first open Task.
  preselected: string[];
  // Open conditions the user can reuse instead of writing a new one.
  reusable: WaitingCondition[];
};

const REUSABLE = 4;

export function waitAfterChoices(source: BlockerSource, completed: Task): WaitAfterChoices {
  const index = blockerIndex(source);
  const projectId = taskProjectId(completed);
  const tasks = projectId ? projectTasks(projectId, index).filter((task) => task.id !== completed.id) : [];
  const next = tasks.find((task) => compareByOrder(task, completed) > 0) ?? tasks[0];
  return {
    tasks: [...tasks],
    preselected: next ? [next.id] : [],
    reusable: index.data.conditions.slice(0, REUSABLE),
  };
}

export type ProjectWaitingOn = {
  condition: WaitingCondition;
  // "Also holds 🏠 Pay for the new keys": the Tasks elsewhere it holds, or null.
  also: string | null;
};

// The open Waiting conditions that hold this Project's Tasks, for its "Waiting on" section.
export function projectWaitingOn(projectId: string, source: BlockerSource): ProjectWaitingOn[] {
  const index = blockerIndex(source);
  return index.data.conditions.flatMap((condition) => {
    const held = conditionHolds(condition.id, index);
    if (!held.some((task) => taskProjectId(task) === projectId)) return [];
    const also = held.filter((task) => taskProjectId(task) !== projectId).map((task) => {
      const icon = index.projects.get(taskProjectId(task) ?? "")?.icon;
      return `${icon ? `${icon} ` : ""}${shorten(task.text, 28)}`;
    });
    return [{ condition, also: also.length ? `Also holds ${also.join(", ")}` : null }];
  });
}
