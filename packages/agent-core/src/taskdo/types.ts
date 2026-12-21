import type { PlainDate, Recurrence } from "@zeroapps/recurrence";

export type ProjectState = "in-play" | "backlog" | "done";

export type TaskParent =
  | { kind: "project"; projectId: string }
  | { kind: "medicine"; medicineId: string; role: "restock" | null };

// What a Task waits for. A Task is blocked while any of its blockers is open.
export type TaskBlocker =
  | { kind: "task"; taskId: string }
  | { kind: "project"; projectId: string }
  | { kind: "waiting"; conditionId: string };

export type Task = {
  id: string;
  text: string;
  showUpDate: PlainDate | null;
  recurrence: Recurrence | null;
  recurrenceDate: PlainDate | null;
  createdAt: string;
  completedAt: string | null;
  parent: TaskParent | null;
  // The Recording this Task came from. A deleted Recording reads as null.
  recordingId: string | null;
  sortKey: string | null;
  // Stored entries, open or not; empty when the cell is absent.
  blockers: TaskBlocker[];
};

export type Project = {
  id: string;
  title: string;
  icon: string;
  description: string | null;
  state: ProjectState;
  createdAt: string;
};

export type WaitingCondition = {
  id: string;
  text: string;
  resolvedAt: string | null;
  createdAt: string;
};

export type TodoIssue =
  | { table: "projects"; id: string; reason: "invalid-project" }
  | {
      table: "tasks";
      id: string;
      projectId: string | null;
      reason: "invalid-task" | "invalid-recurrence" | "missing-project" | "deleted-project";
    }
  | { table: "conditions"; id: string; reason: "invalid-condition" | "invalid-waiting" };
