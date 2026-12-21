import { advance, validateRecurrence, type Recurrence } from "@zeroapps/recurrence";
import { generateKeyBetween } from "fractional-indexing";
import type { MergeableStore, Row } from "tinybase";

import { RecordingModel } from "../recordings/model";
import { blockerIndex, blockerRefusal, parentRefusal, type BlockerRefusal } from "../tasks/blockers";
import { taskProjectId, unreachableParent } from "../tasks/parent";
import { blockersCellValue, readBlockersCell, sameBlocker } from "./task-blockers-cell";
import { parentCellValue, readParentCell } from "./task-parent-cell";
import type {
  Project,
  ProjectState,
  Task,
  TaskBlocker,
  TaskParent,
  TodoIssue,
  WaitingCondition,
} from "./types";

export type TodoModelResult<T, Conflict extends string = never> =
  | { ok: true; value: T; changed: boolean }
  | { ok: false; conflict: Conflict };

export type TodoProjection = {
  tasks: Task[];
  projects: Project[];
  conditions: WaitingCondition[];
  issues: TodoIssue[];
};

export type { BlockerRefusal };

// What waitFor wrote, so undoWaitFor can take exactly that back.
export type WaitForResult = {
  conditionId: string;
  createdCondition: boolean;
  blockedTaskIds: string[];
  createdTaskId: string | null;
};

export type ProjectDefaults = {
  icon?: string;
  description?: string | null;
  state?: ProjectState;
  createdAt?: string;
};

export type TaskInput = {
  id: string;
  text: string;
  showUpDate?: string | null;
  parent?: TaskParent | null;
  recordingId?: string | null;
  recurrence?: Recurrence | null;
  recurrenceDate?: string | null;
  completedAt?: string | null;
  sortKey?: string | null;
  createdAt?: string;
  blockers?: TaskBlocker[];
};

export type ProjectInput = ProjectDefaults & { id: string; title: string };

type TodoModelOptions = {
  store: MergeableStore;
  now?: () => Date;
};

const success = <T>(value: T, changed: boolean): TodoModelResult<T> => ({ ok: true, value, changed });
const conflict = <Conflict extends string>(value: Conflict): TodoModelResult<never, Conflict> =>
  ({ ok: false, conflict: value });

function parseRecurrence(raw: unknown): Recurrence | null {
  if (typeof raw !== "string") return null;
  try {
    const result = validateRecurrence(JSON.parse(raw));
    return result.ok ? result.value : null;
  } catch {
    return null;
  }
}

function put(store: MergeableStore, table: string, id: string, key: string, value: string | boolean | null | undefined) {
  if (value == null) store.delCell(table, id, key);
  else store.setCell(table, id, key, value);
}

export class TodoModel {
  readonly store: MergeableStore;
  private readonly now: () => Date;

  constructor({ store, now = () => new Date() }: TodoModelOptions) {
    this.store = store;
    this.now = now;
  }

  static orderKeyBetween(before: string | null, after: string | null): string {
    return generateKeyBetween(before, after);
  }

  static compareTasks(
    a: { sortKey: string | null; createdAt: string },
    b: { sortKey: string | null; createdAt: string },
  ): number {
    if (a.sortKey == null || b.sortKey == null) {
      if (a.sortKey == null && b.sortKey == null) return a.createdAt.localeCompare(b.createdAt);
      return a.sortKey == null ? 1 : -1;
    }
    return (a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : 0) || a.createdAt.localeCompare(b.createdAt);
  }

  private timestamp(): string {
    return this.now().toISOString();
  }

  getProject(id: string): Project | null {
    if (!this.store.hasRow("projects", id)) return null;
    const row = this.store.getRow("projects", id);
    if (row.deletedAt || typeof row.title !== "string" || typeof row.createdAt !== "string") return null;
    if (row.state !== "in-play" && row.state !== "backlog" && row.state !== "done") return null;
    return {
      id,
      title: row.title,
      icon: typeof row.icon === "string" ? row.icon : "📁",
      description: typeof row.description === "string" ? row.description : null,
      state: row.state,
      createdAt: row.createdAt,
    };
  }

  getTask(id: string): Task | null {
    if (!this.store.hasRow("tasks", id)) return null;
    const row = this.store.getRow("tasks", id);
    if (typeof row.text !== "string" || typeof row.createdAt !== "string") return null;
    return {
      id,
      text: row.text,
      createdAt: row.createdAt,
      showUpDate: typeof row.showUpDate === "string" ? row.showUpDate : null,
      completedAt: typeof row.completedAt === "string" ? row.completedAt : null,
      recurrence: parseRecurrence(row.recurrence),
      recurrenceDate: typeof row.recurrenceDate === "string" ? row.recurrenceDate : null,
      parent: this.readParent(row),
      recordingId: typeof row.recordingId === "string" && this.recordingExists(row.recordingId) ? row.recordingId : null,
      sortKey: typeof row.sortKey === "string" ? row.sortKey : null,
      blockers: readBlockersCell(row),
    };
  }

  // Every Task that refers to a Recording, open and completed, oldest first.
  tasksForRecording(recordingId: string): Task[] {
    return Object.entries(this.store.getTable("tasks"))
      .filter(([, row]) => row.recordingId === recordingId)
      .flatMap(([id]) => this.getTask(id) ?? [])
      .filter((task) => task.recordingId === recordingId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  private recordingExists(id: string): boolean {
    return new RecordingModel(this.store).get(id) !== null;
  }

  private recordingMissing(id: string | null | undefined): boolean {
    return id != null && !this.recordingExists(id);
  }

  private medicineExists(id: string): boolean {
    return this.store.hasRow("medicines", id) && !this.store.getCell("medicines", id, "deletedAt");
  }

  private readParent(row: Row): TaskParent | null {
    const parent = readParentCell(row);
    return parent && !this.parentMissing(parent) ? parent : null;
  }

  private parentMissing(parent: TaskParent | null | undefined): boolean {
    if (parent == null) return false;
    switch (parent.kind) {
      case "project": return !this.getProject(parent.projectId);
      case "medicine": return !this.medicineExists(parent.medicineId);
      default: return unreachableParent(parent);
    }
  }

  private writeParent(id: string, parent: TaskParent | null) {
    put(this.store, "tasks", id, "parent", parentCellValue(parent));
  }

  // A free-text row is a Waiting condition. Rows written before conditions left
  // Projects keep a projectId cell that is ignored; After rows (project-status) are not read.
  private getCondition(id: string): WaitingCondition | null {
    if (!this.store.hasRow("conditions", id)) return null;
    const row = this.store.getRow("conditions", id);
    if (row.kind !== "free-text" || typeof row.text !== "string" || typeof row.createdAt !== "string") return null;
    return { id, text: row.text, resolvedAt: typeof row.resolvedAt === "string" ? row.resolvedAt : null, createdAt: row.createdAt };
  }

  private classifyConditions(): { open: WaitingCondition[]; issues: TodoIssue[] } {
    const open: WaitingCondition[] = [];
    const issues: TodoIssue[] = [];
    for (const [id, row] of Object.entries(this.store.getTable("conditions")).sort(([a], [b]) => a.localeCompare(b))) {
      if (row.kind === "project-status") continue;
      if (row.kind !== "free-text" || typeof row.createdAt !== "string" ||
          (row.resolvedAt !== undefined && typeof row.resolvedAt !== "string")) {
        issues.push({ table: "conditions", id, reason: "invalid-condition" });
        continue;
      }
      if (typeof row.text !== "string" || !row.text.trim()) {
        issues.push({ table: "conditions", id, reason: "invalid-waiting" });
        continue;
      }
      if (!row.resolvedAt) open.push({ id, text: row.text, resolvedAt: null, createdAt: row.createdAt });
    }
    open.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
    return { open, issues };
  }

  project(options: { taskOrder?: "manual" | "created" } = {}): TodoProjection {
    const issues: TodoIssue[] = [];
    const projects: Project[] = [];
    for (const [id, row] of Object.entries(this.store.getTable("projects"))) {
      if (row.deletedAt) continue;
      const project = this.getProject(id);
      if (project) projects.push(project);
      else issues.push({ table: "projects", id, reason: "invalid-project" });
    }
    const tasks: Task[] = [];
    for (const [id, row] of Object.entries(this.store.getTable("tasks"))) {
      const parent = readParentCell(row);
      const projectId = parent?.kind === "project" ? parent.projectId : null;
      if (typeof row.text !== "string" || typeof row.createdAt !== "string") {
        issues.push({ table: "tasks", id, projectId, reason: "invalid-task" });
      }
      if (row.recurrence !== undefined && !parseRecurrence(row.recurrence)) {
        issues.push({ table: "tasks", id, projectId, reason: "invalid-recurrence" });
      }
      if (projectId && !this.getProject(projectId)) {
        const rawProject = this.store.getRow("projects", projectId);
        issues.push({ table: "tasks", id, projectId, reason: rawProject.deletedAt ? "deleted-project" : "missing-project" });
      }
      const task = this.getTask(id);
      if (task && !task.completedAt) tasks.push(task);
    }
    tasks.sort(options.taskOrder === "created"
      ? (a, b) => a.createdAt.localeCompare(b.createdAt)
      : (a, b) => TodoModel.compareTasks(a, b));
    projects.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const conditions = this.classifyConditions();
    return {
      tasks,
      projects,
      conditions: conditions.open,
      issues: [...issues, ...conditions.issues],
    };
  }

  createProject(input: ProjectInput): TodoModelResult<Project, "id-conflict"> {
    if (this.store.hasRow("projects", input.id)) {
      const existing = this.getProject(input.id);
      return existing ? success(existing, false) : conflict("id-conflict");
    }
    this.store.setRow("projects", input.id, {
      title: input.title,
      icon: input.icon ?? "📁",
      state: input.state ?? "in-play",
      createdAt: input.createdAt ?? this.timestamp(),
      ...(input.description ? { description: input.description } : {}),
    });
    return success(this.getProject(input.id)!, true);
  }

  restoreProject(project: Project): TodoModelResult<Project, "missing-project" | "id-conflict"> {
    if (!this.store.hasRow("projects", project.id)) return this.createProject(project);
    const existing = this.getProject(project.id);
    if (!existing) return conflict("missing-project");
    if (existing.state !== "done") return conflict("id-conflict");
    return this.setProjectState(project.id, project.state);
  }

  editProject(id: string, fields: { title?: string; icon?: string; description?: string | null }): TodoModelResult<Project, "missing-project"> {
    if (!this.getProject(id)) return conflict("missing-project");
    this.store.transaction(() => {
      if (fields.title !== undefined) this.store.setCell("projects", id, "title", fields.title);
      if (fields.icon !== undefined) this.store.setCell("projects", id, "icon", fields.icon);
      if (fields.description !== undefined) put(this.store, "projects", id, "description", fields.description);
    });
    return success(this.getProject(id)!, true);
  }

  setProjectState(id: string, state: ProjectState): TodoModelResult<Project, "missing-project"> {
    const before = this.getProject(id);
    if (!before) return conflict("missing-project");
    if (before.state === state) return success(before, false);
    this.store.setCell("projects", id, "state", state);
    return success(this.getProject(id)!, true);
  }

  // Deletes the Project and its Tasks. Conditions belong to no Project and stay.
  deleteProject(id: string): TodoModelResult<{ tasks: number }> {
    let tasks = 0;
    let changed = false;
    this.store.transaction(() => {
      if (!this.getProject(id)) return;
      changed = true;
      this.store.setCell("projects", id, "deletedAt", this.timestamp());
      for (const [taskId, row] of Object.entries(this.store.getTable("tasks"))) {
        const parent = readParentCell(row);
        if (parent?.kind === "project" && parent.projectId === id) { this.store.delRow("tasks", taskId); tasks++; }
      }
    });
    return success({ tasks }, changed);
  }

  createWaiting(id: string, text: string, createdAt = this.timestamp()): TodoModelResult<WaitingCondition, "id-conflict"> {
    const existing = this.getCondition(id);
    if (existing) return success(existing, false);
    if (this.store.hasRow("conditions", id)) return conflict("id-conflict");
    this.store.setRow("conditions", id, { kind: "free-text", text, createdAt });
    return success(this.getCondition(id)!, true);
  }

  resolveWaiting(id: string): TodoModelResult<WaitingCondition, "missing-condition"> {
    const existing = this.getCondition(id);
    if (!existing) return conflict("missing-condition");
    if (existing.resolvedAt) return success(existing, false);
    this.store.setCell("conditions", id, "resolvedAt", this.timestamp());
    return success(this.getCondition(id)!, true);
  }

  setConditionResolvedAt(id: string, resolvedAt: string | null): TodoModelResult<WaitingCondition, "missing-condition"> {
    if (!this.getCondition(id)) return conflict("missing-condition");
    put(this.store, "conditions", id, "resolvedAt", resolvedAt);
    return success(this.getCondition(id)!, true);
  }

  deleteCondition(id: string): TodoModelResult<void> {
    if (!this.store.hasRow("conditions", id)) return success(undefined, false);
    this.store.delRow("conditions", id);
    return success(undefined, true);
  }

  // Checks the entries the Task does not hold yet, one after another, so two
  // new entries cannot form a loop between them.
  private refuseBlockers(task: { id: string; parent: TaskParent | null; blockers: TaskBlocker[] },
    next: readonly TaskBlocker[], { allowClosed = false } = {}): BlockerRefusal | null {
    const index = blockerIndex(this.project());
    const accepted = task.blockers.filter((entry) => next.some((candidate) => sameBlocker(candidate, entry)));
    for (const blocker of next) {
      if (accepted.some((entry) => sameBlocker(entry, blocker))) continue;
      const refusal = blockerRefusal(index, { ...task, blockers: accepted }, blocker);
      if (refusal && !(allowClosed && refusal === "missing-blocker")) return refusal;
      accepted.push(blocker);
    }
    return null;
  }

  private refuseParent(task: Task, parent: TaskParent | null | undefined): "cycle" | null {
    if (parent === undefined || parent?.kind !== "project") return null;
    if (taskProjectId(task) === parent.projectId) return null;
    return parentRefusal(this.project(), task, parent.projectId);
  }

  addTaskBlocker(taskId: string, blocker: TaskBlocker): TodoModelResult<Task, "missing-task" | Exclude<BlockerRefusal, "duplicate">> {
    const task = this.getTask(taskId);
    if (!task) return conflict("missing-task");
    if (task.blockers.some((entry) => sameBlocker(entry, blocker))) return success(task, false);
    const refusal = this.refuseBlockers(task, [...task.blockers, blocker]);
    if (refusal && refusal !== "duplicate") return conflict(refusal);
    put(this.store, "tasks", taskId, "blockers", blockersCellValue([...task.blockers, blocker]));
    return success(this.getTask(taskId)!, true);
  }

  removeTaskBlocker(taskId: string, blocker: TaskBlocker): TodoModelResult<Task, "missing-task"> {
    const task = this.getTask(taskId);
    if (!task) return conflict("missing-task");
    const rest = task.blockers.filter((entry) => !sameBlocker(entry, blocker));
    if (rest.length === task.blockers.length) return success(task, false);
    put(this.store, "tasks", taskId, "blockers", blockersCellValue(rest));
    return success(this.getTask(taskId)!, true);
  }

  // Makes Tasks wait for a condition in one transaction: an existing open
  // condition, or a new one from text. With newTask, creates that Task waiting for it.
  waitFor(
    target: { conditionId: string } | { id: string; text: string },
    taskIds: readonly string[],
    newTask?: TaskInput,
  ): TodoModelResult<WaitForResult, "missing-blocker" | "missing-task" | "id-conflict" | "missing-project"> {
    if ("conditionId" in target) {
      const existing = this.getCondition(target.conditionId);
      if (!existing || existing.resolvedAt) return conflict("missing-blocker");
    } else if (this.store.hasRow("conditions", target.id)) return conflict("id-conflict");
    const tasks = taskIds.map((id) => this.getTask(id));
    if (tasks.some((task) => !task)) return conflict("missing-task");
    if (newTask && this.store.hasRow("tasks", newTask.id)) return conflict("id-conflict");
    if (newTask && this.parentMissing(newTask.parent)) return conflict("missing-project");
    const conditionId = "conditionId" in target ? target.conditionId : target.id;
    const blocker: TaskBlocker = { kind: "waiting", conditionId };
    const result: WaitForResult = { conditionId, createdCondition: !("conditionId" in target), blockedTaskIds: [], createdTaskId: null };
    this.store.transaction(() => {
      if (!("conditionId" in target)) this.createWaiting(target.id, target.text);
      for (const task of tasks as Task[]) {
        if (task.blockers.some((entry) => sameBlocker(entry, blocker))) continue;
        put(this.store, "tasks", task.id, "blockers", blockersCellValue([...task.blockers, blocker]));
        result.blockedTaskIds.push(task.id);
      }
      if (newTask) {
        this.insertTask({ ...newTask, blockers: [blocker] });
        result.createdTaskId = newTask.id;
      }
    });
    return success(result, true);
  }

  undoWaitFor(result: WaitForResult): TodoModelResult<void> {
    const blocker: TaskBlocker = { kind: "waiting", conditionId: result.conditionId };
    this.store.transaction(() => {
      for (const id of result.blockedTaskIds) this.removeTaskBlocker(id, blocker);
      if (result.createdTaskId) this.store.delRow("tasks", result.createdTaskId);
      if (result.createdCondition) this.deleteCondition(result.conditionId);
    });
    return success(undefined, true);
  }

  createTask(input: TaskInput): TodoModelResult<Task, "id-conflict" | "missing-project" | "missing-recording" | BlockerRefusal> {
    if (this.store.hasRow("tasks", input.id)) {
      const existing = this.getTask(input.id);
      return existing ? success(existing, false) : conflict("id-conflict");
    }
    if (this.parentMissing(input.parent)) return conflict("missing-project");
    if (this.recordingMissing(input.recordingId)) return conflict("missing-recording");
    const refusal = this.refuseBlockers({ id: input.id, parent: input.parent ?? null, blockers: [] }, input.blockers ?? []);
    if (refusal) return conflict(refusal);
    return success(this.insertTask(input), true);
  }

  private insertTask(input: TaskInput): Task {
    const keys = Object.values(this.store.getTable("tasks"))
      .flatMap((row) => typeof row.sortKey === "string" ? [row.sortKey] : []).sort().reverse();
    let sortKey = TodoModel.orderKeyBetween(null, null);
    for (const key of keys) {
      try { sortKey = TodoModel.orderKeyBetween(key, null); break; } catch { /* Keep malformed synchronized keys raw. */ }
    }
    const recurrenceDate = input.recurrenceDate ?? input.recurrence?.origin ?? null;
    const showUpDate = input.recurrence?.origin ?? input.showUpDate ?? null;
    this.store.setRow("tasks", input.id, {
      text: input.text,
      createdAt: input.createdAt ?? this.timestamp(),
      sortKey: input.sortKey ?? sortKey,
      ...(showUpDate ? { showUpDate } : {}),
      ...(input.parent ? { parent: parentCellValue(input.parent)! } : {}),
      ...(input.recordingId ? { recordingId: input.recordingId } : {}),
      ...(input.recurrence ? { recurrence: JSON.stringify(input.recurrence) } : {}),
      ...(recurrenceDate ? { recurrenceDate } : {}),
      ...(input.completedAt ? { completedAt: input.completedAt } : {}),
      ...(input.blockers?.length ? { blockers: blockersCellValue(input.blockers)! } : {}),
    });
    return this.getTask(input.id)!;
  }

  // Puts back a Task as it was, blockers included: a blocker whose target is
  // gone reads as released, so restoring needs no checks on them.
  restoreTask(task: Task): TodoModelResult<Task, "id-conflict" | "missing-project" | "missing-recording"> {
    if (this.parentMissing(task.parent)) return conflict("missing-project");
    if (!this.store.hasRow("tasks", task.id)) {
      const recordingId = this.recordingMissing(task.recordingId) ? null : task.recordingId;
      return success(this.insertTask({ ...task, recordingId, completedAt: null }), true);
    }
    const existing = this.getTask(task.id);
    if (!existing || !existing.completedAt) return conflict("id-conflict");
    this.store.transaction(() => {
      this.store.delCell("tasks", task.id, "completedAt");
      put(this.store, "tasks", task.id, "recurrenceDate", task.recurrenceDate);
      put(this.store, "tasks", task.id, "showUpDate", task.showUpDate);
    });
    return success(this.getTask(task.id)!, true);
  }

  patchTask(id: string, fields: { text?: string; showUpDate?: string | null; sortKey?: string; parent?: TaskParent | null; recordingId?: string | null }): TodoModelResult<Task, "missing-task" | "missing-project" | "missing-recording" | "cycle"> {
    const task = this.getTask(id);
    if (!task) return conflict("missing-task");
    if (this.parentMissing(fields.parent)) return conflict("missing-project");
    if (this.recordingMissing(fields.recordingId)) return conflict("missing-recording");
    if (this.refuseParent(task, fields.parent)) return conflict("cycle");
    this.store.transaction(() => {
      for (const [key, value] of Object.entries(fields)) {
        if (key === "parent") this.writeParent(id, value as TaskParent | null);
        else put(this.store, "tasks", id, key, value as string | null | undefined);
      }
    });
    return success(this.getTask(id)!, true);
  }

  updateTask(id: string, fields: Partial<Omit<Task, "id" | "createdAt">>): TodoModelResult<Task, "missing-task" | "missing-project" | "invalid-recurrence" | BlockerRefusal> {
    const task = this.getTask(id);
    if (!task) return conflict("missing-task");
    if (("completedAt" in fields || "recurrenceDate" in fields) &&
        this.store.hasCell("tasks", id, "recurrence") && !task.recurrence) return conflict("invalid-recurrence");
    if (this.parentMissing(fields.parent)) return conflict("missing-project");
    if (this.refuseParent(task, fields.parent)) return conflict("cycle");
    if (fields.blockers) {
      // A closed target reads as released, so Undo of a removal may put one back.
      const refusal = this.refuseBlockers({ ...task, parent: fields.parent === undefined ? task.parent : fields.parent }, fields.blockers, { allowClosed: true });
      if (refusal) return conflict(refusal);
    }
    this.store.transaction(() => {
      for (const [key, value] of Object.entries(fields)) {
        if (key === "parent") { this.writeParent(id, value as TaskParent | null); continue; }
        if (key === "blockers") { put(this.store, "tasks", id, key, blockersCellValue(value as TaskBlocker[])); continue; }
        put(this.store, "tasks", id, key, key === "recurrence" && value ? JSON.stringify(value) : value as string | null | undefined);
      }
    });
    return success(this.getTask(id)!, true);
  }

  completeTask(id: string): TodoModelResult<Task, "missing-task"> {
    const task = this.getTask(id);
    if (!task) return conflict("missing-task");
    if (task.completedAt) return success(task, false);
    this.store.setCell("tasks", id, "completedAt", this.timestamp());
    return success(this.getTask(id)!, true);
  }

  reopenTask(id: string): TodoModelResult<Task, "missing-task"> {
    const task = this.getTask(id);
    if (!task) return conflict("missing-task");
    if (!task.completedAt) return success(task, false);
    this.store.delCell("tasks", id, "completedAt");
    return success(this.getTask(id)!, true);
  }

  setTaskRecurrence(id: string, recurrence: Recurrence | null): TodoModelResult<Task, "missing-task"> {
    if (!this.getTask(id)) return conflict("missing-task");
    this.store.transaction(() => {
      put(this.store, "tasks", id, "recurrence", recurrence ? JSON.stringify(recurrence) : null);
      put(this.store, "tasks", id, "recurrenceDate", recurrence?.origin ?? null);
      if (recurrence) this.store.setCell("tasks", id, "showUpDate", recurrence.origin);
    });
    return success(this.getTask(id)!, true);
  }

  planTaskCompletion(task: Task, completedOn: string): Partial<Task> {
    if (task.recurrence && task.recurrenceDate) {
      const next = advance(task.recurrence, { scheduledOn: task.recurrenceDate, completedOn });
      if (next.kind === "next") return { recurrenceDate: next.scheduledOn, showUpDate: next.scheduledOn };
    }
    return { completedAt: this.timestamp() };
  }

  planTaskRecurrence(recurrence: Recurrence | null): Partial<Task> {
    return recurrence
      ? { recurrence, recurrenceDate: recurrence.origin, showUpDate: recurrence.origin }
      : { recurrence: null, recurrenceDate: null };
  }

  completeOccurrence(id: string, scheduledOn: string, completedOn: string): TodoModelResult<Task, "missing-task" | "invalid-recurrence"> {
    const task = this.getTask(id);
    if (!task) return conflict("missing-task");
    if (this.store.hasCell("tasks", id, "recurrence") && !task.recurrence) return conflict("invalid-recurrence");
    if (!task.recurrence || !task.recurrenceDate) return this.completeTask(id);
    if (task.completedAt || task.recurrenceDate !== scheduledOn) return success(task, false);
    const result = advance(task.recurrence, { scheduledOn, completedOn });
    if (result.kind === "finished") return this.completeTask(id);
    this.store.transaction(() => {
      this.store.setCell("tasks", id, "recurrenceDate", result.scheduledOn);
      this.store.setCell("tasks", id, "showUpDate", result.scheduledOn);
    });
    return success(this.getTask(id)!, true);
  }

  undoOccurrence(id: string, expectedRecurrenceDate: string, recurrenceDateBefore: string,
    showUpDateBefore: string | null): TodoModelResult<Task, "missing-task" | "invalid-recurrence"> {
    const task = this.getTask(id);
    if (!task) return conflict("missing-task");
    if (this.store.hasCell("tasks", id, "recurrence") && !task.recurrence) return conflict("invalid-recurrence");
    if (!task.recurrence) return this.reopenTask(id);
    const matchesExpected = task.recurrenceDate === expectedRecurrenceDate;
    const alreadyRestored = task.recurrenceDate === recurrenceDateBefore && !task.completedAt;
    if (!matchesExpected && !alreadyRestored) return success(task, false);
    this.store.transaction(() => {
      this.store.setCell("tasks", id, "recurrenceDate", recurrenceDateBefore);
      put(this.store, "tasks", id, "showUpDate", showUpDateBefore);
      this.store.delCell("tasks", id, "completedAt");
    });
    return success(this.getTask(id)!, true);
  }

  repair(issue: TodoIssue): boolean {
    const current = this.project().issues.some((candidate) => JSON.stringify(candidate) === JSON.stringify(issue));
    if (!current) return false;
    if (issue.table === "tasks" && (issue.reason === "missing-project" || issue.reason === "deleted-project")) {
      this.store.delCell("tasks", issue.id, "parent");
      return true;
    }
    if (issue.table === "tasks" && issue.reason === "invalid-recurrence") {
      this.store.transaction(() => {
        this.store.delCell("tasks", issue.id, "recurrence");
        this.store.delCell("tasks", issue.id, "recurrenceDate");
      });
      return true;
    }
    return false;
  }
}

export type {
  Project,
  ProjectState,
  Task,
  TaskBlocker,
  TaskParent,
  TodoIssue,
  WaitingCondition,
} from "./types";
