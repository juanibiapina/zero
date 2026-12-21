import type { Recurrence } from "@zeroapps/recurrence";
import { createMergeableStore } from "tinybase";
import { describe, expect, it } from "vitest";
import { projectParent } from "../tasks/parent";

import { TodoModel } from "./model";

const NOW = "2026-09-26T10:00:00.000Z";
const daily: Recurrence = {
  version: 1,
  origin: "2026-10-01",
  anchor: "scheduled",
  weekStartsOn: "MO",
  pattern: { unit: "day", interval: 1 },
};

function setup() {
  const store = createMergeableStore();
  let now = NOW;
  const model = new TodoModel({ store, now: () => new Date(now) });
  return { model, store, setNow: (value: string) => { now = value; } };
}

function addProjects(model: TodoModel, ...ids: string[]) {
  for (const id of ids) model.createProject({ id, title: id });
}

describe("canonical TinyBase todo model", () => {
  it("normalizes absent recurrence cells to the complete Task shape", () => {
    const { model, store } = setup();
    store.setRow("tasks", "task", { text: "Task", createdAt: NOW });

    expect(model.getTask("task")).toMatchObject({
      id: "task",
      recurrence: null,
      recurrenceDate: null,
    });
    expect(model.project().tasks).toMatchObject([{
      id: "task",
      recurrence: null,
      recurrenceDate: null,
    }]);
  });

  it("creates Tasks idempotently with stable rows, timestamps, and trailing order keys", () => {
    const { model, store, setNow } = setup();
    store.setRow("tasks", "bad", { text: "bad", createdAt: "2026-01-01T00:00:00.000Z", sortKey: "\u0000bad" });
    setNow("2026-09-27T00:00:00.000Z");

    const created = model.createTask({ id: "task", text: "first" });
    const retried = model.createTask({ id: "task", text: "replacement", showUpDate: "2027-01-01" });

    expect(created).toMatchObject({ ok: true, changed: true, value: { text: "first", createdAt: "2026-09-27T00:00:00.000Z" } });
    expect(retried).toEqual({ ...created, changed: false });
    expect(model.project().tasks.map((task) => task.id)).toEqual(["bad", "task"]);
  });

  it("rejects missing Projects and classifies late offline children without hiding them", () => {
    const { model, store } = setup();
    expect(model.createTask({ id: "missing", text: "x", parent: projectParent("p") })).toEqual({ ok: false, conflict: "missing-project" });
    model.createProject({ id: "p", title: "P" });
    model.deleteProject("p");
    store.setRow("tasks", "late", { text: "Keep", createdAt: NOW, parent: JSON.stringify({ kind: "project", projectId: "p" }) });

    expect(model.project().tasks).toMatchObject([{ id: "late", parent: null }]);
    expect(model.project().issues).toContainEqual({ table: "tasks", id: "late", projectId: "p", reason: "deleted-project" });
  });

  it("edits, schedules, assigns, completes, and reopens Tasks", () => {
    const { model, setNow } = setup();
    model.createProject({ id: "p", title: "P" });
    model.createTask({ id: "task", text: "draft" });
    expect(model.patchTask("task", { text: "final", showUpDate: "2027-01-01", parent: projectParent("p"), sortKey: "a5" }))
      .toMatchObject({ ok: true, value: { text: "final", showUpDate: "2027-01-01", parent: { kind: "project", projectId: "p" }, sortKey: "a5" } });
    expect(model.patchTask("task", { parent: projectParent("missing") })).toEqual({ ok: false, conflict: "missing-project" });
    setNow("2026-09-26T11:00:00.000Z");
    expect(model.completeTask("task")).toMatchObject({ ok: true, changed: true, value: { completedAt: "2026-09-26T11:00:00.000Z" } });
    expect(model.completeTask("task")).toMatchObject({ ok: true, changed: false });
    expect(model.reopenTask("task")).toMatchObject({ ok: true, changed: true, value: { completedAt: null } });
  });

  it("advances recurring Tasks once, supports Undo, and rejects invalid recurrence", () => {
    const { model, store } = setup();
    model.createTask({ id: "daily", text: "daily", recurrence: daily });
    expect(model.completeOccurrence("daily", daily.origin, daily.origin)).toMatchObject({
      ok: true, changed: true, value: { recurrenceDate: "2026-10-02", showUpDate: "2026-10-02" },
    });
    expect(model.completeOccurrence("daily", daily.origin, daily.origin)).toMatchObject({ ok: true, changed: false });
    expect(model.undoOccurrence("daily", "2026-10-02", daily.origin, null)).toMatchObject({
      ok: true, value: { recurrenceDate: daily.origin, showUpDate: null, completedAt: null },
    });
    store.setRow("tasks", "broken", { text: "broken", createdAt: NOW, recurrence: "bad", recurrenceDate: daily.origin });
    expect(model.completeOccurrence("broken", daily.origin, daily.origin)).toEqual({ ok: false, conflict: "invalid-recurrence" });
  });

  it("deletes a Project with its Tasks and leaves Waiting conditions", () => {
    const { model } = setup();
    addProjects(model, "a");
    model.createTask({ id: "task", text: "task", parent: projectParent("a") });
    model.createWaiting("wait", "reply");
    expect(model.editProject("a", { title: "A", description: "Outcome" })).toMatchObject({ ok: true, value: { title: "A", description: "Outcome" } });
    expect(model.deleteProject("a")).toEqual({ ok: true, changed: true, value: { tasks: 1 } });
    expect(model.project()).toMatchObject({ tasks: [], conditions: [{ id: "wait" }] });
  });

  it("round-trips blockers and reads an unreadable cell as none", () => {
    const { model, store } = setup();
    model.createWaiting("w", "Reply");
    model.createTask({ id: "a", text: "A" });
    model.createTask({ id: "b", text: "B", blockers: [{ kind: "task", taskId: "a" }, { kind: "waiting", conditionId: "w" }] });
    expect(model.getTask("b")?.blockers).toEqual([{ kind: "task", taskId: "a" }, { kind: "waiting", conditionId: "w" }]);
    store.setCell("tasks", "b", "blockers", "{broken");
    expect(model.getTask("b")?.blockers).toEqual([]);
    store.setCell("tasks", "b", "blockers", JSON.stringify([{ kind: "future", id: "x" }, { kind: "task", taskId: "a" }]));
    expect(model.getTask("b")?.blockers).toEqual([{ kind: "task", taskId: "a" }]);
  });

  it("adds and removes blockers idempotently and refuses loops", () => {
    const { model } = setup();
    addProjects(model, "p", "q");
    model.createTask({ id: "a", text: "A", parent: projectParent("p") });
    model.createTask({ id: "b", text: "B", parent: projectParent("q") });
    expect(model.addTaskBlocker("b", { kind: "project", projectId: "p" })).toMatchObject({ ok: true, changed: true });
    expect(model.addTaskBlocker("b", { kind: "project", projectId: "p" })).toMatchObject({ ok: true, changed: false });
    expect(model.addTaskBlocker("a", { kind: "task", taskId: "b" })).toEqual({ ok: false, conflict: "cycle" });
    expect(model.addTaskBlocker("a", { kind: "project", projectId: "p" })).toEqual({ ok: false, conflict: "own-project" });
    expect(model.addTaskBlocker("a", { kind: "waiting", conditionId: "nope" })).toEqual({ ok: false, conflict: "missing-blocker" });
    expect(model.createTask({ id: "c", text: "C", parent: projectParent("p"), blockers: [{ kind: "task", taskId: "b" }] }))
      .toEqual({ ok: false, conflict: "cycle" });
    expect(model.removeTaskBlocker("b", { kind: "project", projectId: "p" })).toMatchObject({ ok: true, changed: true, value: { blockers: [] } });
    expect(model.removeTaskBlocker("b", { kind: "project", projectId: "p" })).toMatchObject({ ok: true, changed: false });
  });

  it("puts back a blocker whose target closed meanwhile, as Undo of a removal does", () => {
    const { model } = setup();
    model.createTask({ id: "a", text: "A" });
    model.createTask({ id: "b", text: "B", blockers: [{ kind: "task", taskId: "a" }] });
    model.removeTaskBlocker("b", { kind: "task", taskId: "a" });
    model.completeTask("a");
    expect(model.updateTask("b", { blockers: [{ kind: "task", taskId: "a" }] })).toMatchObject({ ok: true });
    expect(model.getTask("b")?.blockers).toEqual([{ kind: "task", taskId: "a" }]);
    expect(model.addTaskBlocker("b", { kind: "task", taskId: "gone" })).toEqual({ ok: false, conflict: "missing-blocker" });
  });

  it("refuses moving a Task into a Project its blockers lead back to", () => {
    const { model } = setup();
    addProjects(model, "p", "q");
    model.createTask({ id: "a", text: "A", parent: projectParent("p") });
    model.createTask({ id: "b", text: "B", blockers: [{ kind: "task", taskId: "a" }] });
    model.createTask({ id: "c", text: "C", blockers: [{ kind: "project", projectId: "q" }] });
    // b waiting for a sibling is a chain; c waiting for its new Project is a loop.
    expect(model.patchTask("b", { parent: projectParent("p") })).toMatchObject({ ok: true });
    expect(model.patchTask("c", { parent: projectParent("q") })).toEqual({ ok: false, conflict: "cycle" });
    expect(model.updateTask("c", { parent: projectParent("q") })).toEqual({ ok: false, conflict: "cycle" });
  });

  it("re-blocks a Task when the completion or resolve that released it is undone", () => {
    const { model } = setup();
    model.createWaiting("w", "Reply");
    model.createTask({ id: "a", text: "A" });
    model.createTask({ id: "b", text: "B", blockers: [{ kind: "task", taskId: "a" }, { kind: "waiting", conditionId: "w" }] });
    model.completeTask("a");
    model.resolveWaiting("w");
    expect(model.project().conditions).toEqual([]);
    model.reopenTask("a");
    model.setConditionResolvedAt("w", null);
    const { tasks, conditions } = model.project();
    expect(conditions.map((c) => c.id)).toEqual(["w"]);
    expect(tasks.map((t) => t.id)).toEqual(["a", "b"]);
  });

  it("waits for a new or existing condition and undoes exactly what it wrote", () => {
    const { model } = setup();
    addProjects(model, "p");
    model.createWaiting("old", "Old reply");
    model.createTask({ id: "a", text: "A", parent: projectParent("p"), blockers: [{ kind: "waiting", conditionId: "old" }] });
    model.createTask({ id: "b", text: "B", parent: projectParent("p") });

    const reused = model.waitFor({ conditionId: "old" }, ["a", "b"]);
    expect(reused).toMatchObject({ ok: true, value: { conditionId: "old", createdCondition: false, blockedTaskIds: ["b"] } });
    if (reused.ok) model.undoWaitFor(reused.value);
    expect(model.getTask("a")?.blockers).toEqual([{ kind: "waiting", conditionId: "old" }]);
    expect(model.getTask("b")?.blockers).toEqual([]);

    const fresh = model.waitFor({ id: "new", text: "Courier delivers" }, [], { id: "next", text: "Next", parent: projectParent("p") });
    expect(fresh).toMatchObject({ ok: true, value: { conditionId: "new", createdCondition: true, createdTaskId: "next" } });
    expect(model.getTask("next")?.blockers).toEqual([{ kind: "waiting", conditionId: "new" }]);
    if (fresh.ok) model.undoWaitFor(fresh.value);
    expect(model.getTask("next")).toBeNull();
    expect(model.project().conditions.map((c) => c.id)).toEqual(["old"]);
    expect(model.waitFor({ conditionId: "gone" }, ["a"])).toEqual({ ok: false, conflict: "missing-blocker" });
  });

  it("reads legacy Project conditions as standalone and ignores Afters", () => {
    const { model, store } = setup();
    const rows = {
      "00-invalid": { kind: "free-text", text: "" },
      "01-empty": { kind: "free-text", text: " ", createdAt: "1" },
      "02-legacy": { projectId: "deleted", kind: "free-text", text: "Reply", createdAt: "2" },
      "03-after": { projectId: "a", kind: "project-status", refId: "b", targetStatus: "done", createdAt: "3" },
    };
    for (const [id, row] of Object.entries(rows)) store.setRow("conditions", id, row);
    expect(model.project().conditions).toEqual([{ id: "02-legacy", text: "Reply", resolvedAt: null, createdAt: "2" }]);
    expect(model.project().issues).toEqual([
      { table: "conditions", id: "00-invalid", reason: "invalid-condition" },
      { table: "conditions", id: "01-empty", reason: "invalid-waiting" },
    ]);
  });

  it("keeps raw row representation stable", () => {
    const { model, store } = setup();
    model.createProject({ id: "p", title: "P", description: null });
    model.createTask({ id: "task", text: "Task", recurrence: daily, parent: projectParent("p") });
    expect(store.getRow("projects", "p")).toEqual({ title: "P", icon: "📁", state: "in-play", createdAt: NOW });
    expect(store.getRow("tasks", "task")).toMatchObject({
      text: "Task", createdAt: NOW, parent: JSON.stringify({ kind: "project", projectId: "p" }), recurrence: JSON.stringify(daily),
      recurrenceDate: daily.origin, showUpDate: daily.origin,
    });
  });

  it("keeps create idempotent while explicit restore revives terminal rows", () => {
    const { model } = setup();
    model.createTask({ id: "task", text: "Task" });
    model.completeTask("task");
    expect(model.createTask({ id: "task", text: "Replacement" })).toMatchObject({
      ok: true, changed: false, value: { text: "Task", completedAt: NOW },
    });
    expect(model.restoreTask({ ...model.getTask("task")!, completedAt: null })).toMatchObject({
      ok: true, changed: true, value: { text: "Task", completedAt: null },
    });

    model.createProject({ id: "project", title: "Project" });
    model.setProjectState("project", "done");
    expect(model.restoreProject({ ...model.getProject("project")!, state: "in-play" })).toMatchObject({
      ok: true, changed: true, value: { state: "in-play" },
    });
  });

  it("projects open Tasks, open Waiting conditions, and every Project", () => {
    const { model } = setup();
    addProjects(model, "a", "b");
    model.createTask({ id: "open", text: "Open" });
    model.createTask({ id: "done", text: "Done" });
    model.completeTask("done");
    model.createWaiting("open-wait", "Open");
    model.createWaiting("done-wait", "Done");
    model.resolveWaiting("done-wait");
    model.setProjectState("b", "done");
    model.setProjectState("a", "done");

    expect(model.project()).toMatchObject({
      tasks: [{ id: "open" }],
      projects: [{ id: "a", state: "done" }, { id: "b", state: "done" }],
      conditions: [{ id: "open-wait" }],
    });
  });

  it("finishes inclusive recurrence and repairs invalid recurrence without dropping the Task", () => {
    const { model, store } = setup();
    model.createTask({ id: "finite", text: "Finite", recurrence: { ...daily, until: daily.origin } });
    expect(model.completeOccurrence("finite", daily.origin, daily.origin)).toMatchObject({
      ok: true, value: { completedAt: NOW },
    });
    store.setRow("tasks", "broken", { text: "Keep", createdAt: NOW, recurrence: "{broken", recurrenceDate: daily.origin });
    const issue = model.project().issues.find((candidate) => candidate.table === "tasks" && candidate.id === "broken")!;
    expect(model.repair(issue)).toBe(true);
    expect(store.getRow("tasks", "broken")).toEqual({ text: "Keep", createdAt: NOW });
  });

  it("classifies malformed entities independently while retaining valid rows", () => {
    const { model, store } = setup();
    store.setRow("projects", "bad-project", { title: "Bad" });
    store.setRow("tasks", "bad-task", { parent: JSON.stringify({ kind: "project", projectId: "bad-project" }), recurrence: "{}" });
    store.setRow("tasks", "valid", { text: "Valid", createdAt: NOW });

    expect(model.project().tasks.map((task) => task.id)).toEqual(["valid"]);
    expect(model.project().issues).toEqual([
      { table: "projects", id: "bad-project", reason: "invalid-project" },
      { table: "tasks", id: "bad-task", projectId: "bad-project", reason: "invalid-task" },
      { table: "tasks", id: "bad-task", projectId: "bad-project", reason: "invalid-recurrence" },
      { table: "tasks", id: "bad-task", projectId: "bad-project", reason: "missing-project" },
    ]);
  });

  it("makes a Medicine Task an ordinary Project Task when it moves into a Project", () => {
    const { model, store } = setup();
    addProjects(model, "p");
    store.setRow("medicines", "m", { details: "{}", createdAt: NOW });
    model.createTask({ id: "t", text: "Buy pills", parent: { kind: "medicine", medicineId: "m", role: "restock" } });
    expect(model.getTask("t")?.parent).toEqual({ kind: "medicine", medicineId: "m", role: "restock" });
    model.patchTask("t", { parent: projectParent("p") });
    expect(model.getTask("t")?.parent).toEqual({ kind: "project", projectId: "p" });
  });

  it("reads an unreadable parent as a loose Task", () => {
    const { model, store } = setup();
    store.setRow("tasks", "t", { text: "Task", createdAt: NOW, parent: "{not json" });
    expect(model.getTask("t")?.parent).toBeNull();
  });
});
