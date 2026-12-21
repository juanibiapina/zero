import { validateRecurrence } from "@zeroapps/recurrence";
import type { MergeableStore } from "tinybase";
import { z } from "zod";

import { MedicineModel } from "../medicines/model";
import { blockerIndex, conditionHolds, isBlocked, projectAttention } from "../tasks/blockers";
import {
  PromptModel, isPromptHandled, promptChangedAfterHandling, promptStatus, type Prompt, type PromptResult,
} from "../prompts/model";
import { RecordingModel, recordingDetail, recordingSummary } from "../recordings/model";
import { ShoppingListModel, type ShoppingResult } from "../shopping/model";
import { TodoModel, type TodoModelResult } from "../taskdo/model";
import { homeTasks } from "../tasks/home";
import type { Project, Task, TaskParent } from "../taskdo/types";

export type OperationKind = "read" | "write" | "destructive";

export type OperationContext = {
  store: MergeableStore;
  now: () => Date;
  today: string;
  newId: () => string;
};

export type OperationOutcome =
  | { ok: true; changed: boolean; value: unknown }
  | { ok: false; error: string };

export type TodoOperation<Input extends z.ZodObject = z.ZodObject> = {
  name: string;
  title: string;
  description: string;
  kind: OperationKind;
  input: Input;
  run(ctx: OperationContext, input: z.infer<Input>): OperationOutcome | Promise<OperationOutcome>;
};

const PlainDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "expected YYYY-MM-DD");
const Id = z.string().min(1);
const Weekday = z.enum(["MO", "TU", "WE", "TH", "FR", "SA", "SU"]);
const Ordinal = z.union([z.number().int(), z.literal("last")]);
const MonthSelector = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("day"), day: z.union([z.number().int().min(1).max(31), z.literal("last")]) }),
  z.object({ kind: z.literal("weekday"), ordinal: Ordinal, weekday: Weekday }),
  z.object({ kind: z.literal("workday"), ordinal: Ordinal }),
]);
const Month = z.number().int().min(1).max(12);
const YearSelector = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("date"), month: Month, day: z.number().int().min(1).max(31) }),
  z.object({ kind: z.literal("weekday"), month: Month, ordinal: Ordinal, weekday: Weekday }),
  z.object({ kind: z.literal("workday"), month: Month, ordinal: Ordinal }),
]);
const Interval = z.number().int().min(1);
const RecurrenceInput = z.object({
  version: z.literal(1),
  origin: PlainDate.describe("First scheduled date of the series"),
  anchor: z.enum(["scheduled", "completed"])
    .describe("scheduled: next date follows the schedule; completed: next date counts from the completion day"),
  weekStartsOn: z.enum(["MO", "SU"]),
  until: PlainDate.optional().describe("Inclusive last date of the series"),
  pattern: z.discriminatedUnion("unit", [
    z.object({ unit: z.literal("day"), interval: Interval }),
    z.object({ unit: z.literal("workday"), interval: Interval }),
    z.object({ unit: z.literal("week"), interval: Interval, weekdays: z.array(Weekday).min(1) }),
    z.object({ unit: z.literal("month"), interval: Interval, on: z.array(MonthSelector).min(1) }),
    z.object({ unit: z.literal("year"), interval: Interval, on: z.array(YearSelector).min(1) }),
  ]),
}).refine((value) => validateRecurrence(value).ok, "invalid recurrence");
const RecordingRef = Id.describe("id of the Recording the Task came from, from recordings_list");
const TaskText = z.string().trim().min(1).describe(
  "The action in about 5 words, starting with a verb, like \"Pay the court bill\". The user reads it in a list on the phone. " +
  "Put details such as ids, addresses, and amounts in the Project description, not in the Task.",
);
const ProjectParent = z.object({ kind: z.literal("project"), projectId: Id });
const ParentInput = z.discriminatedUnion("kind", [ProjectParent])
  .describe("A Task's parent. Agents can set only a Project parent.");
const BlockerInput = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("task"), taskId: Id }),
  z.object({ kind: z.literal("project"), projectId: Id }),
  z.object({ kind: z.literal("waiting"), conditionId: Id.describe("id of a Waiting condition, from conditions_list") }),
]).describe("What a Task waits for: another Task, a Project, or a Waiting condition");
const BLOCKERS =
  "A Task's blockers say what it waits for: { kind: task, taskId } (open until that Task is completed or its Project is done), " +
  "{ kind: project, projectId } (open until that Project is done), or { kind: waiting, conditionId } (open until the user resolves the " +
  "Waiting condition). A Task is blocked while any blocker is open; a blocker whose target is gone no longer blocks. Blockers work across " +
  "Projects and never form a loop.";
const ParentFilter = z.discriminatedUnion("kind", [
  ProjectParent,
  z.object({ kind: z.literal("medicine"), medicineId: Id }),
]);

function define<Input extends z.ZodObject>(operation: TodoOperation<Input>): TodoOperation {
  return operation;
}

function fromModel<T>(result: TodoModelResult<T, string>): OperationOutcome {
  return result.ok
    ? { ok: true, changed: result.changed, value: result.value }
    : { ok: false, error: result.conflict };
}

function hasParent(task: Task, filter: z.infer<typeof ParentFilter>): boolean {
  const parent: TaskParent | null = task.parent;
  if (parent?.kind !== filter.kind) return false;
  return parent.kind === "project"
    ? filter.kind === "project" && parent.projectId === filter.projectId
    : filter.kind === "medicine" && parent.medicineId === filter.medicineId;
}

const read = (value: unknown): OperationOutcome => ({ ok: true, changed: false, value });
const shopping = (ctx: OperationContext) => new ShoppingListModel(ctx.store, ctx.now);
const fromShopping = <T>(result: ShoppingResult<T>): OperationOutcome => result.ok
  ? { ok: true, changed: result.changed, value: result.value }
  : { ok: false, error: result.conflict };
const SHOPPING =
  "Shopping items are things the user needs to buy, on their own Shopping list. They are not Tasks: they never appear in tasks_list, " +
  "on Home, or in Projects. Buying an item removes it from the list.";
const RECORDINGS =
  "A Recording is a voice note the user spoke into their phone; its audio stays on the phone. recordedOn and recordedAt are the day and time " +
  "where it was recorded, in its timeZone. transcript is pending until the server has transcribed it, no-speech for a silent note, or a short title " +
  "(a few words naming the action or topic, in the language spoken) with the text: what the user said, with filler words removed and " +
  "spoken corrections applied. A transcript stored before titles existed has an empty title. Turn notes into Tasks or Shopping items with the other tools; " +
  "pass recordingId to tasks_create so the user can jump between the Task and its Recording. tasks lists the Tasks that refer to the Recording, " +
  "open and completed. " +
  "handledAt is when an agent marked the Recording handled with recordings_mark_handled, or null; the user does not see it.";
const recordings = (ctx: OperationContext) => new RecordingModel(ctx.store);
const linkedTasks = (ctx: OperationContext, recordingId: string) =>
  todo(ctx).tasksForRecording(recordingId).map(({ id, text, completedAt }) => ({ id, text, completedAt }));
const PROMPTS =
  "A Prompt is a question you put to the user in the Zero app (not an MCP prompt template). The user sees it only when they open it " +
  "in the app; nothing notifies them. They answer with text: one of your suggestions, or their own words, which are always allowed. " +
  "A Prompt without an answer means no decision was made, never consent. Before answering, the user can comment on any passage; " +
  "comments lists them oldest first, each with quote (the passage they commented on, as the app shows it) and text. " +
  "Read the comments together with the answer: the answer may refer to them.";
const HANDLED =
  "handledAt is when an agent marked the Prompt handled with prompts_mark_handled, or null; the user does not see it. " +
  "The mark holds for the answer it was set on: if the answer changes after that, handledAt is null again and changedAfterHandling " +
  "gives the earlier handledAt and handledAnswer, the answer that was handled (null if it was marked before any answer). " +
  "changedAfterHandling is null otherwise.";
const prompts = (ctx: OperationContext) => new PromptModel(ctx.store, ctx.now);
const promptView = (prompt: Prompt) => {
  const { id, title, text, suggestions, createdAt, answer, comments } = prompt;
  const changed = promptChangedAfterHandling(prompt);
  return {
    id, title, text, suggestions, createdAt, status: promptStatus(prompt), answer,
    handledAt: isPromptHandled(prompt) ? prompt.handled!.at : null,
    changedAfterHandling: changed ? { handledAt: changed.at, handledAnswer: changed.answer?.text ?? null } : null,
    comments,
  };
};
const fromPrompt = (result: PromptResult<Prompt>): OperationOutcome => result.ok
  ? { ok: true, changed: result.changed, value: promptView(result.value) }
  : { ok: false, error: result.conflict };
const MAX_WAIT_SECONDS = 50;

function waitForAnswer(ctx: OperationContext, id: string, timeoutSeconds: number): Promise<OperationOutcome> {
  const model = prompts(ctx);
  const current = (): OperationOutcome => {
    const prompt = model.get(id);
    return prompt ? read(promptView(prompt)) : { ok: false, error: "missing-prompt" };
  };
  const settled = () => {
    const prompt = model.get(id);
    return !prompt || prompt.answer !== null;
  };
  if (settled()) return Promise.resolve(current());
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      stop();
      resolve(current());
    };
    const stop = model.onChange(id, () => { if (settled()) finish(); });
    const timer = setTimeout(finish, timeoutSeconds * 1000);
  });
}
const todo = (ctx: OperationContext) => new TodoModel({ store: ctx.store, now: ctx.now });
const medicines = (ctx: OperationContext) => new MedicineModel(ctx.store, ctx.now);

function withAttention(projects: Project[], model: TodoModel) {
  const index = blockerIndex(model.project());
  return projects.map((project) => ({ ...project, attention: projectAttention(project, index).status }));
}

export const todoOperations: readonly TodoOperation[] = [
  define({
    name: "tasks_list",
    title: "List Tasks",
    description:
      "List Tasks not completed, in the user's manual order, including Tasks scheduled for a later day. " +
      "A Task is the only to-do item; it is loose or belongs to a Project. " +
      "showUpDate is the day it reaches Home, or null for no date. Home shows an open Task when its showUpDate has arrived or it has none, " +
      "it is loose or its Project is in-play, and no blocker is open. A date never brings a blocked Task to Home. " +
      `${BLOCKERS} blocked is true while a blocker is open. Report only Tasks on Home as due or current. ` +
      "Pass view home to get exactly the Tasks the user sees on Home today. " +
      "Recurring Tasks carry recurrence and recurrenceDate (the current occurrence). " +
      "parent is null for a loose Task, { kind: project, projectId } for a Project Task, or { kind: medicine, medicineId, role } " +
      "for a Medicine Task; role restock means Zero added it because the supply ran low. " +
      "recordingId is the Recording the Task came from, or null. " +
      "Completing it here does not add pills; the user records the amount in the app.",
    kind: "read",
    input: z.object({
      view: z.enum(["all", "home"]).optional()
        .describe("all (default): every Task not completed; home: exactly the Tasks the user sees on Home today"),
      parent: ParentFilter.optional().describe("Only Tasks with this parent"),
    }),
    run: (ctx, input) => {
      const projection = todo(ctx).project({ taskOrder: "manual" });
      const index = blockerIndex(projection);
      const { parent, view } = input;
      const tasks = view === "home" ? homeTasks(projection, ctx.today) : projection.tasks;
      return read({
        today: ctx.today,
        tasks: (parent ? tasks.filter((task) => hasParent(task, parent)) : tasks)
          .map((task) => ({ ...task, blocked: isBlocked(task, index) })),
      });
    },
  }),
  define({
    name: "tasks_create",
    title: "Create a Task",
    description:
      "Create a Task. Omit id to have one generated; pass your own UUID to make retries safe. " +
      "With a recurrence, the Task first shows up on recurrence.origin. " +
      "Pass recordingId when the Task comes from a Recording; fails with missing-recording if it does not exist. " +
      "Pass blockers to create it already waiting; fails with missing-blocker, own-project, or cycle like tasks_add_blocker.",
    kind: "write",
    input: z.object({
      id: Id.optional(),
      text: TaskText,
      showUpDate: PlainDate.nullable().optional().describe("Day the Task reaches Home; omit for no date"),
      parent: ParentInput.nullable().optional(),
      recordingId: RecordingRef.nullable().optional(),
      recurrence: RecurrenceInput.nullable().optional(),
      blockers: z.array(BlockerInput).optional(),
    }),
    run: (ctx, input) => fromModel(todo(ctx).createTask({
      blockers: input.blockers,
      id: input.id ?? ctx.newId(),
      text: input.text,
      showUpDate: input.showUpDate ?? null,
      parent: input.parent ?? null,
      recordingId: input.recordingId ?? null,
      recurrence: (input.recurrence) ?? null,
    })),
  }),
  define({
    name: "tasks_update",
    title: "Update a Task",
    description:
      "Change a Task's text, showUpDate, parent Project, or Recording. Pass null to clear showUpDate, to make the Task loose, " +
      "or to unlink its Recording. Moving it into a Project fails with cycle when the Task's blockers lead back to that Project.",
    kind: "write",
    input: z.object({
      id: Id,
      text: TaskText.optional(),
      showUpDate: PlainDate.nullable().optional(),
      parent: ParentInput.nullable().optional(),
      recordingId: RecordingRef.nullable().optional(),
    }),
    run: (ctx, { id, ...fields }) => {
      if (Object.values(fields).every((value) => value === undefined)) return { ok: false, error: "nothing to update" };
      return fromModel(todo(ctx).patchTask(id, fields));
    },
  }),
  define({
    name: "tasks_complete",
    title: "Complete a Task",
    description:
      "Complete a Task. A recurring Task advances to its next occurrence instead, and is completed only when its series ends. " +
      "completedOn defaults to the user's today.",
    kind: "write",
    input: z.object({ id: Id, completedOn: PlainDate.optional() }),
    run: (ctx, input) => {
      const model = todo(ctx);
      const task = model.getTask(input.id);
      if (task?.recurrence && task.recurrenceDate && !task.completedAt) {
        return fromModel(model.completeOccurrence(input.id, task.recurrenceDate, input.completedOn ?? ctx.today));
      }
      return fromModel(model.completeTask(input.id));
    },
  }),
  define({
    name: "tasks_reopen",
    title: "Reopen a Task",
    description: "Reopen a completed Task.",
    kind: "write",
    input: z.object({ id: Id }),
    run: (ctx, input) => fromModel(todo(ctx).reopenTask(input.id)),
  }),
  define({
    name: "tasks_set_recurrence",
    title: "Set a Task's recurrence",
    description:
      "Make a Task recurring, change its schedule, or pass null to make it a one-off. " +
      "Setting a recurrence moves the Task's showUpDate to recurrence.origin.",
    kind: "write",
    input: z.object({ id: Id, recurrence: RecurrenceInput.nullable() }),
    run: (ctx, input) => fromModel(todo(ctx).setTaskRecurrence(input.id, input.recurrence)),
  }),
  define({
    name: "tasks_add_blocker",
    title: "Make a Task wait for something",
    description:
      `${BLOCKERS} Adds one blocker to a Task. Adding one it already has changes nothing. Fails with missing-task, missing-blocker ` +
      "(the target is gone, completed, done, or resolved), self, own-project (a Task cannot wait for its own Project), or cycle. " +
      "To wait for something that is not a Task or Project, create a Waiting condition with waiting_create first.",
    kind: "write",
    input: z.object({ id: Id, blocker: BlockerInput }),
    run: (ctx, input) => fromModel(todo(ctx).addTaskBlocker(input.id, input.blocker)),
  }),
  define({
    name: "tasks_remove_blocker",
    title: "Stop a Task waiting for something",
    description: `${BLOCKERS} Removes one blocker from a Task; removing one it does not have changes nothing. Fails with missing-task.`,
    kind: "write",
    input: z.object({ id: Id, blocker: BlockerInput }),
    run: (ctx, input) => fromModel(todo(ctx).removeTaskBlocker(input.id, input.blocker)),
  }),
  define({
    name: "projects_list",
    title: "List Projects",
    description:
      "List Projects. A Project is an outcome holding Tasks. state is the user's lifecycle choice (in-play, backlog, done). " +
      "attention is calculated from its open Tasks: active (in play with at least one Task that is not blocked), waiting (in play and every " +
      "open Task is blocked), no-next-step (in play with no open Tasks), backlog, done. Task dates do not change attention.",
    kind: "read",
    input: z.object({ includeDone: z.boolean().optional().describe("Also list done Projects") }),
    run: (ctx, input) => {
      const model = todo(ctx);
      const all = model.project().projects;
      const projects = input.includeDone ? all : all.filter((project) => project.state !== "done");
      return read({ today: ctx.today, projects: withAttention(projects, model) });
    },
  }),
  define({
    name: "projects_create",
    title: "Create a Project",
    description: "Create a Project. icon is one emoji (defaults to 📁). state defaults to in-play.",
    kind: "write",
    input: z.object({
      id: Id.optional(),
      title: z.string().trim().min(1),
      icon: z.string().min(1).optional(),
      description: z.string().nullable().optional(),
      state: z.enum(["in-play", "backlog", "done"]).optional(),
    }),
    run: (ctx, { id, ...fields }) => fromModel(todo(ctx).createProject({ id: id ?? ctx.newId(), ...fields })),
  }),
  define({
    name: "projects_edit",
    title: "Edit a Project",
    description: "Change a Project's title, icon, or description. Pass description null to clear it.",
    kind: "write",
    input: z.object({
      id: Id,
      title: z.string().trim().min(1).optional(),
      icon: z.string().min(1).optional(),
      description: z.string().nullable().optional(),
    }),
    run: (ctx, { id, ...fields }) => {
      if (Object.keys(fields).length === 0) return { ok: false, error: "nothing to update" };
      return fromModel(todo(ctx).editProject(id, fields));
    },
  }),
  define({
    name: "projects_set_state",
    title: "Set a Project's lifecycle state",
    description:
      "Move a Project to in-play, backlog, or done. Marking it done releases Tasks that wait for it or for its Tasks; reopening blocks them again.",
    kind: "write",
    input: z.object({ id: Id, state: z.enum(["in-play", "backlog", "done"]) }),
    run: (ctx, input) => fromModel(todo(ctx).setProjectState(input.id, input.state)),
  }),
  define({
    name: "projects_delete",
    title: "Delete a Project",
    description:
      "Delete a Project permanently, together with all its Tasks, and return how many Tasks were removed. Tasks elsewhere that waited " +
      "for it or for its Tasks are released. Waiting conditions belong to no Project and stay. Prefer projects_set_state done for finished work.",
    kind: "destructive",
    input: z.object({ id: Id }),
    run: (ctx, input) => fromModel(todo(ctx).deleteProject(input.id)),
  }),
  define({
    name: "conditions_list",
    title: "List Waiting conditions",
    description:
      "List open Waiting conditions. A Waiting condition is prose the user resolves by hand; it holds the Tasks that list it as a blocker " +
      "and can hold Tasks in several Projects. taskIds are the open Tasks it holds.",
    kind: "read",
    input: z.object({}),
    run: (ctx) => {
      const index = blockerIndex(todo(ctx).project());
      return read({
        conditions: index.data.conditions.map(({ id, text, createdAt }) => ({
          id, text, createdAt, taskIds: conditionHolds(id, index).map((task) => task.id),
        })),
      });
    },
  }),
  define({
    name: "waiting_create",
    title: "Add a Waiting condition",
    description: "Create a Waiting condition: what Tasks wait for, in prose. Attach it to Tasks with tasks_add_blocker.",
    kind: "write",
    input: z.object({ id: Id.optional(), text: z.string().trim().min(1) }),
    run: (ctx, input) => fromModel(todo(ctx).createWaiting(input.id ?? ctx.newId(), input.text)),
  }),
  define({
    name: "waiting_resolve",
    title: "Resolve a Waiting condition",
    description: "Mark a Waiting condition resolved, which releases the Tasks it held.",
    kind: "write",
    input: z.object({ id: Id }),
    run: (ctx, input) => fromModel(todo(ctx).resolveWaiting(input.id)),
  }),
  define({
    name: "conditions_delete",
    title: "Delete a Waiting condition",
    description: "Delete a Waiting condition by id, which releases the Tasks it held.",
    kind: "destructive",
    input: z.object({ id: Id }),
    run: (ctx, input) => fromModel(todo(ctx).deleteCondition(input.id)),
  }),
  define({
    name: "medicines_list",
    title: "List Medicines with recent Doses and intakes",
    description:
      "List Medicines (routines with timed doses on chosen weekdays, ISO 1 = Monday) and their Doses since a date. A Dose is one dated occurrence; " +
      "takenAt is null until the user confirms it on their phone; skippedAt is set when the user chose to skip that dose. Each dose time takes amount pills. supply is null until the user counts their pills; " +
      "otherwise pillsLeft, leadDays (Zero adds a restock Task when the pills left cover only this many days), and refill (the last restock amount). " +
      "untilEmpty true means the course runs until the counted pills run out: endsOn is the day of the last dose they cover, recalculated by Zero, and no restock Task is added; " +
      "endsBefore, when set, is the first dose time on endsOn that the pills no longer cover. archivedAt is set when the user archived a Medicine to hide it from their list. " +
      "asNeeded true means the Medicine has no schedule, doses or reminders: the user records each time they take it as an intake (takenAt, amount pills), and each intake subtracts its pills from supply.",
    kind: "read",
    input: z.object({ dosesSince: PlainDate.optional().describe("Earliest Dose or intake date; defaults to 7 days ago") }),
    run: (ctx, input) => {
      const since = input.dosesSince ?? shiftDay(ctx.today, -7);
      const snapshot = medicines(ctx).snapshot();
      return read({
        today: ctx.today,
        medicines: snapshot.medicines,
        doses: snapshot.doses.filter((dose) => dose.on >= since),
        intakes: snapshot.intakes.filter((intake) => intake.takenAt >= since),
      });
    },
  }),
  define({
    name: "shopping_list",
    title: "List the Shopping list",
    description: `${SHOPPING} Lists the items not yet bought, in the user's order (first = top).`,
    kind: "read",
    input: z.object({}),
    run: (ctx) => read({ items: shopping(ctx).open() }),
  }),
  define({
    name: "shopping_add",
    title: "Add a Shopping item",
    description: `${SHOPPING} Adds an item at the bottom of the list. Omit id to have one generated; pass your own UUID to make retries safe.`,
    kind: "write",
    input: z.object({ id: Id.optional(), text: z.string().trim().min(1) }),
    run: (ctx, input) => fromShopping(shopping(ctx).add(input.id ?? ctx.newId(), input.text)),
  }),
  define({
    name: "shopping_update",
    title: "Change a Shopping item's text",
    description: `${SHOPPING} Changes an item's text.`,
    kind: "write",
    input: z.object({ id: Id, text: z.string().trim().min(1) }),
    run: (ctx, input) => fromShopping(shopping(ctx).edit(input.id, input.text)),
  }),
  define({
    name: "shopping_move",
    title: "Move a Shopping item",
    description:
      `${SHOPPING} Moves an item that is not bought to a position in the list: toIndex 0 is the top, and an index past the end moves it to the bottom. ` +
      "Positions count the items shopping_list returns.",
    kind: "write",
    input: z.object({ id: Id, toIndex: z.number().int().min(0) }),
    run: (ctx, input) => fromShopping(shopping(ctx).move(input.id, input.toIndex)),
  }),
  define({
    name: "shopping_buy",
    title: "Mark a Shopping item bought",
    description: `${SHOPPING} Marks an item bought, which removes it from the list.`,
    kind: "write",
    input: z.object({ id: Id }),
    run: (ctx, input) => fromShopping(shopping(ctx).buy(input.id)),
  }),
  define({
    name: "shopping_unbuy",
    title: "Put a bought Shopping item back on the list",
    description: `${SHOPPING} Undoes a buy: the item returns to the list in its previous place.`,
    kind: "write",
    input: z.object({ id: Id }),
    run: (ctx, input) => fromShopping(shopping(ctx).unbuy(input.id)),
  }),
  define({
    name: "recordings_list",
    title: "List Recordings with their transcripts",
    description: `${RECORDINGS} Lists Recordings newest first.`,
    kind: "read",
    input: z.object({
      since: PlainDate.optional().describe("Earliest recordedOn day; defaults to 7 days ago"),
      handled: z.boolean().optional().describe("true lists only handled Recordings, false only those not handled yet; omit for both"),
    }),
    run: (ctx, input) => {
      const since = input.since ?? shiftDay(ctx.today, -7);
      return read({
        recordings: recordings(ctx).list().map(recordingSummary)
          .filter((recording) => recording.recordedOn >= since)
          .filter((recording) => input.handled === undefined || (recording.handledAt !== null) === input.handled)
          .map((recording) => ({ ...recording, tasks: linkedTasks(ctx, recording.id) })),
      });
    },
  }),
  define({
    name: "recordings_get",
    title: "Read a Recording's full transcript",
    description:
      `${RECORDINGS} Reads one Recording. Its transcript also carries verbatim, the words exactly as transcribed before cleanup, ` +
      "which equals text when the cleanup was discarded.",
    kind: "read",
    input: z.object({ id: Id }),
    run: (ctx, input) => {
      const recording = recordings(ctx).get(input.id);
      return recording
        ? read({ ...recordingDetail(recording), tasks: linkedTasks(ctx, recording.id) })
        : { ok: false, error: "missing-recording" };
    },
  }),
  define({
    name: "recordings_mark_handled",
    title: "Mark a Recording handled",
    description:
      `${RECORDINGS} Marks a Recording handled, for an agent that works through new Recordings and must not repeat one; ` +
      "list the rest with recordings_list handled false. Pass handled false to mark it not handled again. " +
      "Marking a handled Recording again keeps its first handledAt.",
    kind: "write",
    input: z.object({ id: Id, handled: z.boolean().optional().describe("Defaults to true") }),
    run: (ctx, input) => {
      const model = recordings(ctx);
      const result = model.setHandled(input.id, input.handled === false ? null : ctx.now().toISOString());
      const recording = model.get(input.id);
      return result === "missing" || !recording
        ? { ok: false, error: "missing-recording" }
        : { ok: true, changed: result === "set", value: recordingSummary(recording) };
    },
  }),
  define({
    name: "prompts_create",
    title: "Ask the user a question",
    description:
      `${PROMPTS} Creates a Prompt and returns at once with status unread; read the answer later with prompts_wait or prompts_get. ` +
      "suggestions are up to 6 answers the user can tap; omit them for an open question. " +
      "Omit id to have one generated; pass your own UUID to make retries safe.",
    kind: "write",
    input: z.object({
      id: Id.optional(),
      title: z.string().trim().min(1).describe("One line naming the question"),
      text: z.string().trim().min(1).describe(
        "The question, with the context the user needs to answer it, in GitHub-flavored Markdown, which the app renders.",
      ),
      suggestions: z.array(z.string().trim().min(1)).max(6).optional(),
    }),
    run: (ctx, input) => fromPrompt(prompts(ctx).create(input.id ?? ctx.newId(), {
      title: input.title,
      text: input.text,
      suggestions: input.suggestions ?? [],
    })),
  }),
  define({
    name: "prompts_wait",
    title: "Wait for the user's answer to a Prompt",
    description:
      `${PROMPTS} Waits until the user answers, then returns the Prompt with its answer. After timeoutSeconds it returns the Prompt ` +
      "still unanswered; call it again to keep waiting. Fails with missing-prompt if the Prompt was deleted.",
    kind: "read",
    input: z.object({
      id: Id,
      timeoutSeconds: z.number().int().min(1).max(MAX_WAIT_SECONDS).optional().describe("Defaults to 45"),
    }),
    run: (ctx, input) => waitForAnswer(ctx, input.id, input.timeoutSeconds ?? 45),
  }),
  define({
    name: "prompts_get",
    title: "Read a Prompt and its answer",
    description: `${PROMPTS} status is unread, read (opened, not answered), or answered; answer is null until the user answers. ${HANDLED}`,
    kind: "read",
    input: z.object({ id: Id }),
    run: (ctx, input) => {
      const prompt = prompts(ctx).get(input.id);
      return prompt ? read(promptView(prompt)) : { ok: false, error: "missing-prompt" };
    },
  }),
  define({
    name: "prompts_list",
    title: "List Prompts",
    description: `${PROMPTS} Lists Prompts newest first. status open means not answered yet. ${HANDLED}`,
    kind: "read",
    input: z.object({
      status: z.enum(["open", "answered"]).optional(),
      handled: z.boolean().optional().describe("true lists only handled Prompts, false only those not handled; omit for both"),
    }),
    run: (ctx, input) => {
      const listed = prompts(ctx).list()
        .filter((prompt) => !input.status || (prompt.answer !== null) === (input.status === "answered"))
        .filter((prompt) => input.handled === undefined || isPromptHandled(prompt) === input.handled);
      return read({ prompts: listed.map(promptView) });
    },
  }),
  define({
    name: "prompts_mark_handled",
    title: "Mark a Prompt handled",
    description:
      `${PROMPTS} Marks a Prompt handled, for an agent that works through answered Prompts and must not act on one twice; ` +
      "list the rest with prompts_list status answered, handled false. Pass handled false to mark it not handled again. " +
      `Marking a handled Prompt again keeps its first handledAt. ${HANDLED}`,
    kind: "write",
    input: z.object({ id: Id, handled: z.boolean().optional().describe("Defaults to true") }),
    run: (ctx, input) => fromPrompt(prompts(ctx).setHandled(input.id, input.handled !== false)),
  }),
  define({
    name: "prompts_delete",
    title: "Delete a Prompt",
    description: `${PROMPTS} Deletes a Prompt from every device, answered or not: to withdraw a question, or to clean up after reading the answer.`,
    kind: "destructive",
    input: z.object({ id: Id }),
    run: (ctx, input) => {
      const result = prompts(ctx).delete(input.id);
      return result.ok ? { ok: true, changed: result.changed, value: null } : { ok: false, error: result.conflict };
    },
  }),
  define({
    name: "recoveries_list",
    title: "List rows that need repair",
    description:
      "List synchronized rows the app cannot accept as-is (invalid data, missing or deleted parents). " +
      "They are hidden from the other lists; the user repairs them from Home.",
    kind: "read",
    input: z.object({}),
    run: (ctx) => read({
      todo: todo(ctx).project().issues,
      medicines: medicines(ctx).snapshot().recoveries,
    }),
  }),
];

function shiftDay(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const byName = new Map(todoOperations.map((operation) => [operation.name, operation]));

export function findTodoOperation(name: string): TodoOperation | undefined {
  return byName.get(name);
}

export async function runTodoOperation(ctx: OperationContext, name: string, input: unknown): Promise<OperationOutcome> {
  const operation = byName.get(name);
  if (!operation) return { ok: false, error: `unknown operation: ${name}` };
  const parsed = operation.input.safeParse(input ?? {});
  if (!parsed.success) return { ok: false, error: z.prettifyError(parsed.error) };
  return operation.run(ctx, parsed.data);
}

export type { Task, Project };
