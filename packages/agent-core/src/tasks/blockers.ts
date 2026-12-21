// The one place that knows what blocks a Task, what a Project's status is, and
// which Tasks a change releases. Every surface (model writes, MCP, mobile, web)
// asks this module instead of re-deriving the rules.
import { advance } from "@zeroapps/recurrence";

import type { Project } from "../projects/types";
import { blockerKey, sameBlocker } from "../taskdo/task-blockers-cell";
import type { Task, TaskBlocker, TaskParent, WaitingCondition } from "../taskdo/types";
import { scheduleLabel } from "./dates";
import { compareByOrder } from "./order";

// The snapshot the replica publishes: open Tasks, every Project that is not
// deleted, and open Waiting conditions.
export type BlockerData = {
  tasks: readonly Task[];
  projects: readonly Project[];
  conditions: readonly WaitingCondition[];
};

export type BlockerIndex = {
  data: BlockerData;
  tasks: ReadonlyMap<string, Task>;
  projects: ReadonlyMap<string, Project>;
  conditions: ReadonlyMap<string, WaitingCondition>;
  // Open Tasks of each Project, in manual order.
  byProject: ReadonlyMap<string, readonly Task[]>;
};

export type BlockerSource = BlockerData | BlockerIndex;

export type BlockerRefusal = "duplicate" | "self" | "own-project" | "cycle" | "missing-blocker";

export type ProjectAttention =
  | { status: "active"; doable: number; blocked: number }
  | { status: "waiting"; reasons: TaskBlocker[] }
  | { status: "no-next-step" }
  | { status: "backlog" }
  | { status: "done" };

export type BlockerChange =
  | { kind: "task-completed"; id: string }
  | { kind: "condition-resolved"; id: string }
  | { kind: "project-done"; id: string }
  | { kind: "blocker-removed"; taskId: string; blocker: TaskBlocker };

type BlockableTask = { id: string; parent: TaskParent | null; blockers: readonly TaskBlocker[] };

const cache = new WeakMap<BlockerData, BlockerIndex>();

export function blockerIndex(source: BlockerSource): BlockerIndex {
  if ("byProject" in source) return source;
  const cached = cache.get(source);
  if (cached) return cached;
  const byProject = new Map<string, Task[]>();
  for (const task of source.tasks) {
    const projectId = projectOf(task);
    if (!projectId) continue;
    const list = byProject.get(projectId);
    if (list) list.push(task);
    else byProject.set(projectId, [task]);
  }
  for (const list of byProject.values()) list.sort(compareByOrder);
  const index: BlockerIndex = {
    data: source,
    tasks: new Map(source.tasks.map((task) => [task.id, task])),
    projects: new Map(source.projects.map((project) => [project.id, project])),
    conditions: new Map(source.conditions.map((condition) => [condition.id, condition])),
    byProject,
  };
  cache.set(source, index);
  return index;
}

function projectOf(task: Pick<Task, "parent">): string | null {
  return task.parent?.kind === "project" ? task.parent.projectId : null;
}

function projectDone(index: BlockerIndex, projectId: string | null): boolean {
  return projectId != null && index.projects.get(projectId)?.state === "done";
}

function blockerOpen(blocker: TaskBlocker, index: BlockerIndex): boolean {
  switch (blocker.kind) {
    case "task": {
      const target = index.tasks.get(blocker.taskId);
      return target != null && !projectDone(index, projectOf(target));
    }
    case "project": {
      const target = index.projects.get(blocker.projectId);
      return target != null && target.state !== "done";
    }
    case "waiting":
      return index.conditions.has(blocker.conditionId);
  }
}

export function openBlockers(task: { blockers: readonly TaskBlocker[] }, source: BlockerSource): TaskBlocker[] {
  const index = blockerIndex(source);
  return task.blockers.filter((blocker) => blockerOpen(blocker, index));
}

export function isBlocked(task: { blockers: readonly TaskBlocker[] }, source: BlockerSource): boolean {
  const index = blockerIndex(source);
  return task.blockers.some((blocker) => blockerOpen(blocker, index));
}

// Loose and Medicine Tasks are always in play; a Project Task needs an in-play Project.
export function taskInPlay(task: Pick<Task, "parent">, source: BlockerSource): boolean {
  const projectId = projectOf(task);
  return projectId == null || blockerIndex(source).projects.get(projectId)?.state === "in-play";
}

// The open Tasks of a Project, in manual order.
export function projectTasks(projectId: string, source: BlockerSource): readonly Task[] {
  return blockerIndex(source).byProject.get(projectId) ?? [];
}

type Node = { kind: "task"; id: string } | { kind: "project"; id: string };

// The graph's nodes are open Tasks and Projects that are not Done. A Task points
// at its open blocker Tasks and Projects; a Project points at its open Tasks.
function reaches(index: BlockerIndex, start: Node[], hit: (node: Node) => boolean): boolean {
  const pending = [...start];
  const visited = new Set<string>();
  while (pending.length) {
    const node = pending.pop()!;
    if (hit(node)) return true;
    const key = `${node.kind}:${node.id}`;
    if (visited.has(key)) continue;
    visited.add(key);
    if (node.kind === "task") {
      const task = index.tasks.get(node.id);
      if (!task || projectDone(index, projectOf(task))) continue;
      pending.push(...edges(task, index));
    } else {
      const project = index.projects.get(node.id);
      if (!project || project.state === "done") continue;
      pending.push(...(index.byProject.get(node.id) ?? []).map((task): Node => ({ kind: "task", id: task.id })));
    }
  }
  return false;
}

function edges(task: { blockers: readonly TaskBlocker[] }, index: BlockerIndex): Node[] {
  return openBlockers(task, index).flatMap((blocker): Node[] => {
    if (blocker.kind === "task") return [{ kind: "task", id: blocker.taskId }];
    if (blocker.kind === "project") return [{ kind: "project", id: blocker.projectId }];
    return [];
  });
}

function hitsTask(task: BlockableTask): (node: Node) => boolean {
  const projectId = projectOf(task);
  return (node) => node.kind === "task" ? node.id === task.id : node.id === projectId;
}

// Why the Task cannot wait for this blocker, or null when it can. The Task need
// not exist yet: a new Task is checked through its Project.
export function blockerRefusal(source: BlockerSource, task: BlockableTask, blocker: TaskBlocker): BlockerRefusal | null {
  const index = blockerIndex(source);
  if (task.blockers.some((entry) => sameBlocker(entry, blocker))) return "duplicate";
  if (blocker.kind === "task" && blocker.taskId === task.id) return "self";
  if (blocker.kind === "project" && blocker.projectId === projectOf(task)) return "own-project";
  if (!blockerOpen(blocker, index)) return "missing-blocker";
  const start = edges({ blockers: [blocker] }, index);
  return reaches(index, start, hitsTask(task)) ? "cycle" : null;
}

// Whether moving the Task into this Project would close a loop through its blockers.
export function parentRefusal(source: BlockerSource, task: BlockableTask, projectId: string | null): "cycle" | null {
  if (projectId == null) return null;
  const index = blockerIndex(source);
  const start = edges(task, index);
  return reaches(index, start, (node) => (node.kind === "project" && node.id === projectId) ||
    (node.kind === "task" && node.id === task.id)) ? "cycle" : null;
}

export function projectAttention(project: Project, source: BlockerSource): ProjectAttention {
  if (project.state === "backlog" || project.state === "done") return { status: project.state };
  const index = blockerIndex(source);
  const open = index.byProject.get(project.id) ?? [];
  if (!open.length) return { status: "no-next-step" };
  const doable = open.filter((task) => !isBlocked(task, index)).length;
  if (doable) return { status: "active", doable, blocked: open.length - doable };
  // A chain of sibling steps is the plan; only reasons from outside the Project explain the wait.
  const reasons = new Map<string, TaskBlocker>();
  for (const task of open) {
    for (const blocker of openBlockers(task, index)) {
      if (blocker.kind === "task" && projectOf(index.tasks.get(blocker.taskId)!) === project.id) continue;
      if (!reasons.has(blockerKey(blocker))) reasons.set(blockerKey(blocker), blocker);
    }
  }
  return { status: "waiting", reasons: [...reasons.values()] };
}

export function blockerLabel(blocker: TaskBlocker, source: BlockerSource, fromProjectId: string | null): string {
  const index = blockerIndex(source);
  switch (blocker.kind) {
    case "waiting":
      return `Waiting: ${index.conditions.get(blocker.conditionId)?.text ?? "a resolved condition"}`;
    case "project": {
      const project = index.projects.get(blocker.projectId);
      return project ? `After ${project.icon} ${project.title}` : "After a deleted Project";
    }
    case "task": {
      const target = index.tasks.get(blocker.taskId);
      if (!target) return "After a completed task";
      const projectId = projectOf(target);
      const icon = projectId && projectId !== fromProjectId ? index.projects.get(projectId)?.icon : undefined;
      return `After ${icon ? `${icon} ` : ""}${target.text}`;
    }
  }
}

// The reason line under a blocked Task: its first open blocker, plus how many more.
export function taskBlockedCaption(task: Pick<Task, "blockers" | "parent">, source: BlockerSource): string | null {
  const open = openBlockers(task, source);
  if (!open.length) return null;
  const more = open.length > 1 ? ` +${open.length - 1}` : "";
  return `${blockerLabel(open[0], source, projectOf(task))}${more}`;
}

// The Tasks a change would release, computed before the change is written so
// the feedback can name them.
export function releasedBy(source: BlockerSource, change: BlockerChange, today: string): Task[] {
  const index = blockerIndex(source);
  const { data } = index;
  let after: BlockerData;
  switch (change.kind) {
    case "task-completed": {
      const task = index.tasks.get(change.id);
      if (task?.recurrence && task.recurrenceDate &&
          advance(task.recurrence, { scheduledOn: task.recurrenceDate, completedOn: today }).kind === "next") return [];
      after = { ...data, tasks: data.tasks.filter((candidate) => candidate.id !== change.id) };
      break;
    }
    case "condition-resolved":
      after = { ...data, conditions: data.conditions.filter((condition) => condition.id !== change.id) };
      break;
    case "project-done":
      after = {
        ...data,
        projects: data.projects.map((project) => project.id === change.id ? { ...project, state: "done" as const } : project),
      };
      break;
    case "blocker-removed":
      after = {
        ...data,
        tasks: data.tasks.map((task) => task.id === change.taskId
          ? { ...task, blockers: task.blockers.filter((blocker) => !sameBlocker(blocker, change.blocker)) }
          : task),
      };
      break;
  }
  const next = blockerIndex(after);
  return after.tasks.filter((task) => {
    const before = index.tasks.get(task.id);
    return before != null && isBlocked(before, index) && !isBlocked(task, next) && !projectDone(next, projectOf(task));
  });
}

export function shorten(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

// The toast's second line: where the released Tasks went.
export function releaseLine(released: readonly Task[], source: BlockerSource, today: string): string | null {
  if (!released.length) return null;
  const index = blockerIndex(source);
  const onHome = (task: Task) => (task.showUpDate == null || task.showUpDate <= today) && taskInPlay(task, index);
  const later = (task: Task) => task.showUpDate != null && task.showUpDate > today
    ? `shows on ${scheduleLabel(task.showUpDate, today)}`
    : "is no longer blocked";
  const home = released.filter(onHome);
  if (released.length === 1) {
    return `“${shorten(released[0].text, 40)}” ${home.length ? "is now on Home" : later(released[0])}`;
  }
  if (home.length === released.length) return `${released.length} tasks are back on Home`;
  const rest = released.filter((task) => !onHome(task));
  return `${home.length} back on Home · ${rest.length === 1 ? `1 ${later(rest[0])}` : `${rest.length} later`}`;
}

// The open Tasks, outside Done Projects, that wait for this condition.
export function conditionHolds(conditionId: string, source: BlockerSource): Task[] {
  const index = blockerIndex(source);
  return index.data.tasks.filter((task) => !projectDone(index, projectOf(task)) &&
    task.blockers.some((blocker) => blocker.kind === "waiting" && blocker.conditionId === conditionId));
}
