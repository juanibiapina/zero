import type { Row } from "tinybase";

import type { TaskBlocker } from "./types";

const BLOCKERS = "blockers";

export function blockersCellValue(blockers: readonly TaskBlocker[]): string | null {
  return blockers.length ? JSON.stringify(blockers) : null;
}

function parseBlocker(value: unknown): TaskBlocker | null {
  if (typeof value !== "object" || value === null) return null;
  const entry = value as Record<string, unknown>;
  if (entry.kind === "task" && typeof entry.taskId === "string") return { kind: "task", taskId: entry.taskId };
  if (entry.kind === "project" && typeof entry.projectId === "string") return { kind: "project", projectId: entry.projectId };
  if (entry.kind === "waiting" && typeof entry.conditionId === "string") return { kind: "waiting", conditionId: entry.conditionId };
  return null;
}

// Entries this build cannot parse, or of a kind it does not know, are dropped.
export function readBlockersCell(row: Row): TaskBlocker[] {
  if (typeof row[BLOCKERS] !== "string") return [];
  try {
    const value: unknown = JSON.parse(row[BLOCKERS]);
    return Array.isArray(value) ? value.flatMap((entry) => parseBlocker(entry) ?? []) : [];
  } catch {
    return [];
  }
}

export function sameBlocker(a: TaskBlocker, b: TaskBlocker): boolean {
  return blockerKey(a) === blockerKey(b);
}

export function blockerKey(blocker: TaskBlocker): string {
  switch (blocker.kind) {
    case "task": return `task:${blocker.taskId}`;
    case "project": return `project:${blocker.projectId}`;
    case "waiting": return `waiting:${blocker.conditionId}`;
  }
}
