import { createCollection, safeRandomUUID, type Collection, type Transaction } from "@tanstack/db";
import { queryCollectionOptions } from "@tanstack/query-db-collection";
import type { QueryClient } from "@tanstack/react-query";
import type { PlainDate, Recurrence, Schedule } from "@zeroapps/recurrence";
import type { MergeableStore } from "tinybase";

import type { Project, ProjectState } from "../projects/types";
import { projectParent } from "../tasks/parent";
import { sameBlocker } from "./task-blockers-cell";
import { localToday } from "../tasks/today";
import type { Task, TaskBlocker, WaitingCondition } from "./types";
import { TodoModel, type TodoIssue, type WaitForResult } from "./model";
import { MedicineModel, type MedicineInput, type Medicine, type Dose, type Intake, type MedicineReceipt, type MedicineRestock } from "../medicines/model";
import { NightRoutineModel, readNights, type Night, type NightStep } from "../night-routine/model";
import { PromptModel, type Prompt, type PromptCommentInput, type PromptResult } from "../prompts/model";
import { RecordingModel, type NewRecording, type Recording } from "../recordings/model";
import { ShoppingListModel, type ShoppingItem, type ShoppingResult } from "../shopping/model";

export type TodoRecoveryRepair =
  | "make-task-loose"
  | "clear-task-recurrence";

export type TodoRecovery = {
  table: "tasks" | "projects" | "conditions" | "medicines" | "doses" | "intakes";
  id: string;
  text: string;
  reason: string;
  repair?: TodoRecoveryRepair;
};

export type TodoSnapshot = {
  tasks: Task[];
  projects: Project[];
  conditions: WaitingCondition[];
  recoveries: TodoRecovery[];
  medicines: Medicine[];
  doses: Dose[];
  intakes: Intake[];
  nights: Night[];
  recordings: Recording[];
  shopping: ShoppingItem[];
  prompts: Prompt[];
};

export type ProjectEditFields = {
  title?: string;
  icon?: string;
  description?: string | null;
};

export type TodoTasks = {
  collection: Collection<Task, string>;
  add: (
    text: string,
    showUpDate?: string | null,
    projectId?: string | null,
    recurrence?: Recurrence | null,
    blockers?: TaskBlocker[],
  ) => Transaction;
  addBlocker: (id: string, blocker: TaskBlocker) => Transaction;
  removeBlocker: (id: string, blocker: TaskBlocker) => Transaction;
  complete: (id: string, completedOn?: PlainDate) => Transaction;
  completeForever: (id: string) => Transaction;
  undoOccurrence: (taskBefore: Task, completedOn: PlainDate) => Transaction;
  setRecurrence: (id: string, recurrence: Recurrence | null) => Transaction;
  reopen: (task: Task) => Transaction;
  edit: (id: string, text: string, schedule?: Schedule) => Transaction;
  reschedule: (id: string, showUpDate: string | null) => Transaction;
  reorder: (id: string, sortKey: string) => Transaction;
  moveToProject: (id: string, projectId: string | null) => Transaction;
};

export type TodoProjects = {
  collection: Collection<Project, string>;
  add: (title: string, icon?: string) => Transaction;
  setState: (id: string, state: ProjectState) => Transaction;
  reopen: (project: Project) => Transaction;
  edit: (id: string, fields: ProjectEditFields) => Transaction;
  remove: (id: string) => Transaction;
};

export type WaitForTarget = { conditionId: string } | { text: string };

export type TodoWaits = {
  collection: Collection<WaitingCondition, string>;
  // The collection holds open conditions only, so resolving and reopening go
  // through the model: a collection update of a resolved row would throw.
  resolve: (id: string) => Promise<void>;
  reopen: (id: string) => Promise<void>;
  remove: (id: string) => Transaction;
  // Makes the Tasks wait for the condition, creating it from text, or creates
  // newTask in projectId waiting for it. undoWaitFor takes back exactly that.
  waitFor: (target: WaitForTarget, taskIds: string[], newTask?: { text: string; projectId: string }) => Promise<WaitForResult>;
  undoWaitFor: (result: WaitForResult) => Promise<void>;
};

export type TodoMedicines = {
  add: (input: MedicineInput, creationId?: string, pillsLeft?: number) => Promise<Medicine>;
  edit: (id: string, input: MedicineInput, pillsLeft?: number) => Promise<void>;
  setPaused: (id: string, paused: boolean) => Promise<void>;
  remove: (id: string) => Promise<void>;
  take: (dose: Dose) => Promise<void>;
  skip: (dose: Dose) => Promise<void>;
  undo: (id: string) => Promise<void>;
  takeAsNeeded: (id: string, amount: number) => Promise<Intake>;
  removeIntake: (id: string) => Promise<void>;
  applyReceipts: (receipts: MedicineReceipt[], deviceId: string) => Promise<void>;
  setSupply: (id: string, supply: { pillsLeft: number; leadDays: number }) => Promise<void>;
  clearSupply: (id: string) => Promise<void>;
  restock: (id: string, amount: number, taskId?: string) => Promise<MedicineRestock>;
  undoRestock: (id: string, restock: MedicineRestock, taskId?: string) => Promise<void>;
  archive: (id: string) => Promise<void>;
  unarchive: (id: string) => Promise<void>;
};

export type TodoNightRoutine = {
  addStep: (text: string) => Promise<NightStep>;
  renameStep: (id: string, text: string) => Promise<void>;
  removeStep: (id: string) => Promise<void>;
  moveStep: (id: string, toIndex: number) => Promise<void>;
  complete: (id: string) => Promise<void>;
  uncomplete: (id: string) => Promise<void>;
  setOpensAt: (time: string) => Promise<void>;
  goToBed: () => Promise<string>;
  undoBed: (night: string) => Promise<void>;
};

export type TodoRecordings = {
  add: (recording: NewRecording) => Promise<void>;
  remove: (id: string) => Promise<void>;
  deleted: () => string[];
  onDeleted: (listener: (id: string) => void) => () => void;
};

export type TodoShopping = {
  add: (text: string) => Promise<ShoppingItem>;
  edit: (id: string, text: string) => Promise<void>;
  move: (id: string, toIndex: number) => Promise<void>;
  buy: (id: string) => Promise<void>;
  unbuy: (id: string) => Promise<void>;
};

export type TodoPrompts = {
  markSeen: (id: string) => Promise<void>;
  answer: (id: string, text: string) => Promise<void>;
  comment: (id: string, comment: PromptCommentInput) => Promise<void>;
  removeComment: (id: string, commentId: string) => Promise<void>;
};

export type TaskdoReplica = {
  store: MergeableStore;
  tasks: TodoTasks;
  projects: TodoProjects;
  waits: TodoWaits;
  medicines: TodoMedicines;
  nightRoutine: TodoNightRoutine;
  recordings: TodoRecordings;
  shopping: TodoShopping;
  prompts: TodoPrompts;
  snapshot: () => TodoSnapshot;
  subscribe: (listener: (snapshot: TodoSnapshot) => void) => () => void;
  refresh: () => Promise<void>;
  saveLocal: () => Promise<void>;
  repair: (recovery: TodoRecovery) => Promise<boolean>;
  close: () => Promise<void>;
};

type Clock = {
  now?: () => Date;
  today?: () => PlainDate;
  randomId?: () => string;
};

export type CreateTaskdoReplicaOptions = Clock & {
  store: MergeableStore;
  queryClient: QueryClient;
  queryKeyScope: readonly unknown[];
  save?: () => Promise<unknown>;
  refresh?: () => Promise<void>;
};

function recoveryFor(store: MergeableStore, issue: TodoIssue): TodoRecovery {
  const row = store.getRow(issue.table, issue.id);
  const text = typeof row.text === "string"
    ? row.text
    : issue.table === "projects" && typeof row.title === "string" ? row.title : issue.id;
  if (issue.table === "projects") return { table: "projects", id: issue.id, text, reason: "Invalid Project" };
  if (issue.table === "tasks") {
    const detail = {
      "invalid-task": { reason: "Invalid Task" },
      "invalid-recurrence": { reason: "Invalid recurrence", repair: "clear-task-recurrence" as const },
      "missing-project": { reason: "Missing Project", repair: "make-task-loose" as const },
      "deleted-project": { reason: "Deleted Project", repair: "make-task-loose" as const },
    }[issue.reason];
    return { table: "tasks", id: issue.id, text, ...detail };
  }
  const detail = {
    "invalid-condition": { reason: "Invalid condition" },
    "invalid-waiting": { reason: "Invalid Waiting condition" },
  }[issue.reason];
  return { table: "conditions", id: issue.id, text, ...detail };
}

export function projectTodoData(store: MergeableStore): TodoSnapshot {
  const projection = new TodoModel({ store }).project({ taskOrder: "created" });
  const medicineSnapshot = new MedicineModel(store).snapshot();
  return {
    tasks: projection.tasks,
    projects: projection.projects,
    conditions: projection.conditions,
    recoveries: [...projection.issues.map((issue) => recoveryFor(store, issue)), ...medicineSnapshot.recoveries],
    medicines: medicineSnapshot.medicines,
    doses: medicineSnapshot.doses,
    intakes: medicineSnapshot.intakes,
    nights: readNights(store),
    recordings: new RecordingModel(store).list(),
    shopping: new ShoppingListModel(store).open(),
    prompts: new PromptModel(store).list(),
  };
}

export function repairTodoRecovery(store: MergeableStore, recovery: TodoRecovery): boolean {
  const model = new TodoModel({ store });
  const issue = model.project().issues.find((candidate) => {
    const current = recoveryFor(store, candidate);
    return current.table === recovery.table && current.id === recovery.id &&
      current.reason === recovery.reason && current.repair === recovery.repair;
  });
  return issue ? model.repair(issue) : false;
}

function withoutRowMetadata<T extends object>(row: T): T {
  return Object.fromEntries(Object.entries(row).filter(([key]) => !key.startsWith("$"))) as T;
}

const BLOCKER_ERRORS: Record<string, string> = {
  duplicate: "The task already waits for this",
  self: "A task cannot wait for itself",
  "own-project": "A task cannot wait for its own Project",
  cycle: "That would make a loop",
  "missing-blocker": "What it would wait for is already done or gone",
};

function taskError(conflict: string): never {
  if (BLOCKER_ERRORS[conflict]) throw new Error(BLOCKER_ERRORS[conflict]);
  if (conflict === "missing-project") throw new Error("Project was deleted or is not on this device");
  if (conflict === "invalid-recurrence") throw new Error("Recover the invalid recurrence before completing this Task");
  if (conflict === "missing-task") throw new Error("Task not found");
  throw new Error("Task id already exists");
}

function shoppingValue<T>(result: ShoppingResult<T>): T {
  if (result.ok) return result.value;
  if (result.conflict === "empty-text") throw new Error("Write something to buy");
  if (result.conflict === "missing-item") throw new Error("Shopping item not found");
  throw new Error("Shopping item id already exists");
}

function promptValue<T>(result: PromptResult<T>): T {
  if (result.ok) return result.value;
  if (result.conflict === "empty-answer") throw new Error("Write an answer");
  if (result.conflict === "empty-comment") throw new Error("Write a comment");
  if (result.conflict === "missing-comment") throw new Error("This comment is no longer here");
  if (result.conflict === "already-answered") throw new Error("This prompt already has an answer");
  throw new Error("This prompt is no longer here");
}

function projectError(conflict: string): never {
  if (conflict === "id-conflict") throw new Error("Project id already exists");
  throw new Error("Project was deleted or is not on this device");
}

function conditionError(conflict: string): never {
  const message: Record<string, string> = {
    ...BLOCKER_ERRORS,
    "id-conflict": "Condition id already exists",
    "missing-task": "Task not found",
    "missing-project": "Project was deleted or is not on this device",
    "missing-condition": "Condition not found",
  };
  throw new Error(message[conflict] ?? conflict);
}

export function createTaskdoReplica({
  store,
  queryClient,
  queryKeyScope,
  save = async () => {},
  refresh = async () => {},
  now = () => new Date(),
  today = localToday,
  randomId = safeRandomUUID,
}: CreateTaskdoReplicaOptions): TaskdoReplica {
  const model = new TodoModel({ store, now });
  const medicineModel = new MedicineModel(store, now, randomId);
  const nightModel = new NightRoutineModel(store, now, randomId);
  const recordingModel = new RecordingModel(store);
  const shoppingModel = new ShoppingListModel(store, now);
  const promptModel = new PromptModel(store, now);
  const keys = {
    tasks: ["taskdo", ...queryKeyScope, "tasks"],
    projects: ["taskdo", ...queryKeyScope, "projects"],
    conditions: ["taskdo", ...queryKeyScope, "conditions"],
  };
  const listeners = new Set<(snapshot: TodoSnapshot) => void>();
  let closed = false;
  let snapshot = projectTodoData(store);
  let collections: { utils: { refetch: () => Promise<unknown> }; status: string }[] = [];
  const publish = () => {
    snapshot = projectTodoData(store);
    queryClient.setQueryData(keys.tasks, snapshot.tasks);
    queryClient.setQueryData(keys.projects, snapshot.projects);
    queryClient.setQueryData(keys.conditions, snapshot.conditions);
    // Sync and Medicine writes change rows outside the collections' handlers.
    for (const collection of collections) {
      if (collection.status === "ready") void collection.utils.refetch().catch(() => {});
    }
    for (const listener of listeners) listener(snapshot);
  };
  publish();
  const storeListeners = ["tasks", "projects", "conditions", "medicines", "doses", "intakes", "nights", "recordings", "shoppingItems", "prompts"].map((table) => store.addTableListener(table, publish));
  const write = async (mutate: () => void) => {
    if (closed) throw new Error("Local account is closed");
    store.transaction(mutate);
    await save();
  };
  let settled: Promise<unknown> = Promise.resolve();
  const settleInOrder = (collection: { utils: { refetch: () => Promise<unknown> } }, writes: () => Promise<void>): Promise<void> => {
    const previous = settled;
    const run = writes().then(async () => {
      await previous;
      await collection.utils.refetch();
    });
    settled = run.catch(() => {});
    return run;
  };

  const tasks = createCollection(queryCollectionOptions({
    queryClient,
    queryKey: keys.tasks,
    queryFn: async () => snapshot.tasks,
    getKey: (task: Task) => task.id,
    onInsert: ({ transaction, collection }) => settleInOrder(collection, async () => {
      for (const mutation of transaction.mutations) await write(() => {
        const task = withoutRowMetadata(mutation.modified);
        const result = store.hasRow("tasks", task.id) ? model.restoreTask(task) : model.createTask(task);
        if (!result.ok) taskError(result.conflict);
      });
    }),
    onUpdate: ({ transaction, collection }) => settleInOrder(collection, async () => {
      for (const mutation of transaction.mutations) await write(() => {
        const fields: Partial<Omit<Task, "id" | "createdAt">> = {};
        for (const key of Object.keys(mutation.changes) as (keyof Task)[]) {
          if (key !== "id" && key !== "createdAt" && !key.startsWith("$")) Object.assign(fields, { [key]: mutation.modified[key] });
        }
        const result = model.updateTask(mutation.modified.id, fields);
        if (!result.ok) taskError(result.conflict);
      });
    }),
  }));

  const projects = createCollection(queryCollectionOptions({
    queryClient,
    queryKey: keys.projects,
    queryFn: async () => snapshot.projects,
    getKey: (project: Project) => project.id,
    onInsert: ({ transaction, collection }) => settleInOrder(collection, async () => {
      for (const mutation of transaction.mutations) await write(() => {
        const project = withoutRowMetadata(mutation.modified);
        const result = store.hasRow("projects", project.id)
          ? model.restoreProject(project)
          : model.createProject(project);
        if (!result.ok) projectError(result.conflict);
      });
    }),
    onUpdate: ({ transaction, collection }) => settleInOrder(collection, async () => {
      for (const mutation of transaction.mutations) await write(() => {
        const { id } = mutation.modified;
        const fields: ProjectEditFields = {};
        if ("title" in mutation.changes) fields.title = mutation.modified.title;
        if ("icon" in mutation.changes) fields.icon = mutation.modified.icon;
        if ("description" in mutation.changes) fields.description = mutation.modified.description;
        if (Object.keys(fields).length) {
          const result = model.editProject(id, fields);
          if (!result.ok) projectError(result.conflict);
        }
        if ("state" in mutation.changes) {
          const result = model.setProjectState(id, mutation.modified.state);
          if (!result.ok) projectError(result.conflict);
        }
      });
    }),
    onDelete: ({ transaction, collection }) => settleInOrder(collection, async () => {
      for (const mutation of transaction.mutations) await write(() => {
        if (!model.getProject(mutation.original.id)) projectError("missing-project");
        model.deleteProject(mutation.original.id);
      });
    }),
  }));

  const waits = createCollection(queryCollectionOptions({
    queryClient,
    queryKey: keys.conditions,
    queryFn: async () => snapshot.conditions,
    getKey: (condition: WaitingCondition) => condition.id,
    onInsert: ({ transaction, collection }) => settleInOrder(collection, async () => {
      for (const mutation of transaction.mutations) await write(() => {
        const condition = mutation.modified;
        const result = model.createWaiting(condition.id, condition.text, condition.createdAt);
        if (!result.ok) conditionError(result.conflict);
      });
    }),
    onUpdate: ({ transaction, collection }) => settleInOrder(collection, async () => {
      for (const mutation of transaction.mutations) await write(() => {
        const result = model.setConditionResolvedAt(mutation.modified.id, mutation.modified.resolvedAt);
        if (!result.ok) conditionError(result.conflict);
      });
    }),
    onDelete: ({ transaction, collection }) => settleInOrder(collection, async () => {
      for (const mutation of transaction.mutations) await write(() => { model.deleteCondition(mutation.original.id); });
    }),
  }));

  collections = [tasks, projects, waits];

  const taskActions: TodoTasks = {
    collection: tasks,
    add: (text, showUpDate = null, projectId = null, recurrence = null, blockers = []) => tasks.insert({
      id: randomId(), text, createdAt: now().toISOString(), showUpDate: recurrence?.origin ?? showUpDate,
      parent: projectParent(projectId), recordingId: null, recurrence, recurrenceDate: recurrence?.origin ?? null,
      completedAt: null, sortKey: null, blockers,
    }),
    addBlocker: (id, blocker) => tasks.update(id, (draft) => { draft.blockers = [...draft.blockers, blocker]; }),
    removeBlocker: (id, blocker) => tasks.update(id, (draft) => {
      draft.blockers = draft.blockers.filter((entry) => !sameBlocker(entry, blocker));
    }),
    edit: (id, text, schedule) => tasks.update(id, (draft) => {
      draft.text = text;
      if (schedule?.kind === "once") draft.showUpDate = schedule.date;
      if (schedule?.kind === "recurring") Object.assign(draft, model.planTaskRecurrence(schedule.recurrence));
    }),
    complete: (id, completedOn = today()) => tasks.update(id, (draft) => {
      Object.assign(draft, model.planTaskCompletion(draft, completedOn));
    }),
    completeForever: (id) => tasks.update(id, (draft) => {
      draft.completedAt = model.planTaskCompletion({ ...draft, recurrence: null }, today()).completedAt!;
    }),
    undoOccurrence: (before) => tasks.get(before.id)
      ? tasks.update(before.id, (draft) => { Object.assign(draft, before, { completedAt: null }); })
      : tasks.insert({ ...before, completedAt: null }),
    setRecurrence: (id, recurrence: Recurrence | null) => tasks.update(id, (draft) => {
      Object.assign(draft, model.planTaskRecurrence(recurrence));
    }),
    reopen: (task) => tasks.get(task.id)
      ? tasks.update(task.id, (draft) => { draft.completedAt = null; })
      : tasks.insert({ ...task, completedAt: null }),
    reschedule: (id, date) => tasks.update(id, (draft) => { draft.showUpDate = date; }),
    reorder: (id, sortKey) => tasks.update(id, (draft) => { draft.sortKey = sortKey; }),
    moveToProject: (id, projectId) => tasks.update(id, (draft) => { draft.parent = projectParent(projectId); }),
  };
  const projectActions: TodoProjects = {
    collection: projects,
    add: (title, icon = "📁") => projects.insert({
      id: randomId(), title, icon, description: null, state: "in-play",
      createdAt: now().toISOString(),
    }),
    edit: (id, fields: ProjectEditFields) => projects.update(id, (draft) => { Object.assign(draft, fields); }),
    setState: (id, state) => projects.update(id, (draft) => { draft.state = state; }),
    reopen: (project) => projects.get(project.id)
      ? projects.update(project.id, (draft) => { draft.state = project.state; })
      : projects.insert({ ...project }),
    remove: (id) => projects.delete(id),
  };
  const waitActions: TodoWaits = {
    collection: waits,
    resolve: (id) => write(() => {
      const result = model.resolveWaiting(id);
      if (!result.ok) conditionError(result.conflict);
    }),
    reopen: (id) => write(() => {
      const result = model.setConditionResolvedAt(id, null);
      if (!result.ok) conditionError(result.conflict);
    }),
    remove: (id) => waits.delete(id),
    async waitFor(target, taskIds, newTask) {
      let created!: WaitForResult;
      await write(() => {
        const result = model.waitFor(
          "conditionId" in target ? target : { id: randomId(), text: target.text },
          taskIds,
          newTask && { id: randomId(), text: newTask.text, parent: projectParent(newTask.projectId), createdAt: now().toISOString() },
        );
        if (!result.ok) conditionError(result.conflict);
        created = result.value;
      });
      return created;
    },
    undoWaitFor: (result) => write(() => { model.undoWaitFor(result); }),
  };

  return {
    store,
    tasks: taskActions,
    projects: projectActions,
    waits: waitActions,
    medicines: {
      async add(input, creationId = randomId(), pillsLeft) {
        let result!: Medicine;
        await write(() => {
          if (medicineModel.get(creationId)) {
            medicineModel.edit(creationId, input, pillsLeft);
            result = medicineModel.get(creationId)!;
          } else result = medicineModel.add(creationId, input, pillsLeft);
        });
        return result;
      },
      edit: (id, input, pillsLeft) => write(() => { medicineModel.edit(id, input, pillsLeft); }),
      setPaused: (id, paused) => write(() => { medicineModel.setPaused(id, paused); }),
      remove: (id) => write(() => { medicineModel.remove(id); }),
      take: (dose) => write(() => { medicineModel.take(dose, randomId()); }),
      skip: (dose) => write(() => { medicineModel.skip(dose, randomId()); }),
      undo: (id) => write(() => { medicineModel.undo(id, randomId()); }),
      async takeAsNeeded(id, amount) {
        let result!: Intake;
        await write(() => { result = medicineModel.takeAsNeeded(id, amount, randomId()); });
        return result;
      },
      removeIntake: (id) => write(() => { medicineModel.removeIntake(id); }),
      applyReceipts: (receipts, deviceId) => write(() => { medicineModel.applyReceipts(receipts, deviceId); }),
      setSupply: (id, supply) => write(() => { medicineModel.setSupply(id, supply); }),
      clearSupply: (id) => write(() => { medicineModel.clearSupply(id); }),
      async restock(id, amount, taskId) {
        let result!: MedicineRestock;
        await write(() => { result = medicineModel.restock(id, amount, taskId); });
        return result;
      },
      undoRestock: (id, restock, taskId) => write(() => { medicineModel.undoRestock(id, restock, taskId); }),
      archive: (id) => write(() => { medicineModel.archive(id); }),
      unarchive: (id) => write(() => { medicineModel.unarchive(id); }),
    },
    nightRoutine: {
      async addStep(text) {
        let step!: NightStep;
        await write(() => { step = nightModel.addStep(text); });
        return step;
      },
      renameStep: (id, text) => write(() => { nightModel.renameStep(id, text); }),
      removeStep: (id) => write(() => { nightModel.removeStep(id); }),
      moveStep: (id, toIndex) => write(() => { nightModel.moveStep(id, toIndex); }),
      complete: (id) => write(() => { nightModel.complete(id); }),
      uncomplete: (id) => write(() => { nightModel.uncomplete(id); }),
      setOpensAt: (time) => write(() => { nightModel.setOpensAt(time); }),
      async goToBed() {
        let night!: string;
        await write(() => { night = nightModel.goToBed(); });
        return night;
      },
      undoBed: (night) => write(() => { nightModel.undoBed(night); }),
    },
    recordings: {
      add: (recording) => write(() => { recordingModel.add(recording); }),
      remove: (id) => write(() => { recordingModel.remove(id); }),
      deleted: () => recordingModel.deleted(),
      onDeleted: (listener) => recordingModel.onDeleted(listener),
    },
    shopping: {
      async add(text) {
        let item!: ShoppingItem;
        await write(() => { item = shoppingValue(shoppingModel.add(randomId(), text)); });
        return item;
      },
      edit: (id, text) => write(() => { shoppingValue(shoppingModel.edit(id, text)); }),
      move: (id, toIndex) => write(() => { shoppingValue(shoppingModel.move(id, toIndex)); }),
      buy: (id) => write(() => { shoppingValue(shoppingModel.buy(id)); }),
      unbuy: (id) => write(() => { shoppingValue(shoppingModel.unbuy(id)); }),
    },
    prompts: {
      markSeen: (id) => write(() => { promptValue(promptModel.markSeen(id)); }),
      answer: (id, text) => write(() => { promptValue(promptModel.answer(id, text)); }),
      comment: (id, comment) => write(() => { promptValue(promptModel.comment(id, randomId(), comment)); }),
      removeComment: (id, commentId) => write(() => { promptValue(promptModel.removeComment(id, commentId)); }),
    },
    snapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      listener(snapshot);
      return () => listeners.delete(listener);
    },
    async repair(recovery) {
      let changed = false;
      await write(() => { changed = repairTodoRecovery(store, recovery); });
      return changed;
    },
    refresh,
    saveLocal: () => write(() => {}),
    async close() {
      if (closed) return;
      closed = true;
      for (const listenerId of storeListeners) store.delListener(listenerId);
      listeners.clear();
      await Promise.all([tasks, projects, waits].map((collection) => collection.cleanup({ dependents: true })));
    },
  };
}
