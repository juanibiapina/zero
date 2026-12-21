import { describe, expect, it } from "vitest";

import { homeTasks, showsOnHome } from "./home";
import { projectParent } from "./parent";
import type { Task, WaitingCondition } from "../taskdo/types";
import type { Project } from "../projects/types";
// The default task's showUpDate; TODAY is a day after it so it is "shown up".
const TODAY = "2026-01-02";

function task(over: Partial<Task> & Pick<Task, "id"> & { projectId?: string | null }): Task {
  return {
    id: over.id,
    text: over.text ?? over.id,
    showUpDate: over.showUpDate === undefined ? "2026-01-01" : over.showUpDate,
    recurrence: over.recurrence ?? null,
    recurrenceDate: over.recurrenceDate ?? null,
    createdAt: over.createdAt ?? "2026-01-01T00:00:00.000Z",
    completedAt: over.completedAt ?? null,
    parent: over.parent ?? projectParent(over.projectId),
    recordingId: over.recordingId ?? null,
    sortKey: over.sortKey ?? null,
    blockers: over.blockers ?? [],
  };
}

function project(id: string, state: Project["state"] = "in-play"): Project {
  return {
    id,
    title: id,
    icon: "📁",
    description: null,
    state,
    createdAt: "2026-01-01T00:00:00.000Z",
  };
}

function condition(id: string): WaitingCondition {
  return { id, text: "a reply", resolvedAt: null, createdAt: "2026-01-01T00:00:00.000Z" };
}

const home = (tasks: Task[], projects: Project[] = [], conditions: WaitingCondition[] = []) =>
  homeTasks({ tasks, projects, conditions }, TODAY).map((t) => t.id);

describe("homeTasks", () => {
  it("orders unkeyed tasks oldest-first (createdAt tiebreak)", () => {
    expect(home([
      task({ id: "b", createdAt: "2026-01-02T00:00:00.000Z" }),
      task({ id: "a", createdAt: "2026-01-01T00:00:00.000Z" }),
      task({ id: "c", createdAt: "2026-01-03T00:00:00.000Z" }),
    ])).toEqual(["a", "b", "c"]);
  });

  it("orders by the manual sort key when present (nulls last)", () => {
    expect(home([
      task({ id: "unkeyed" }),
      task({ id: "second", sortKey: "a1" }),
      task({ id: "first", sortKey: "a0" }),
    ])).toEqual(["first", "second", "unkeyed"]);
  });

  it("excludes completed tasks", () => {
    expect(home([
      task({ id: "open" }),
      task({ id: "done", completedAt: "2026-01-02T00:00:00.000Z" }),
    ])).toEqual(["open"]);
  });

  it("always shows loose tasks (null showUpDate too)", () => {
    expect(home([task({ id: "loose", projectId: null, showUpDate: null })])).toEqual(["loose"]);
  });

  it("hides a future-dated task and rolls an overdue one into Home", () => {
    expect(home([
      task({ id: "future", showUpDate: "2099-01-01" }),
      task({ id: "overdue", showUpDate: "2000-01-01" }),
    ])).toEqual(["overdue"]);
  });

  it("shows dated-and-arrived and undated Tasks of an in-play Project", () => {
    expect(home([
      task({ id: "dated", projectId: "p", showUpDate: "2026-01-01" }),
      task({ id: "undated", projectId: "p", showUpDate: null }),
      task({ id: "future", projectId: "p", showUpDate: "2099-01-01" }),
    ], [project("p")])).toEqual(["dated", "undated"]);
  });

  it("hides dated and undated project tasks under a backlog or done project", () => {
    expect(home([
      task({ id: "b", projectId: "backlog", showUpDate: "2026-01-01" }),
      task({ id: "b-undated", projectId: "backlog", showUpDate: null }),
      task({ id: "d", projectId: "done", showUpDate: "2026-01-01" }),
      task({ id: "loose", projectId: null }),
    ], [project("backlog", "backlog"), project("done", "done")])).toEqual(["loose"]);
  });

  it("hides a blocked Task even when it is dated today", () => {
    expect(home([
      task({ id: "free", projectId: "p" }),
      task({ id: "waiting", projectId: "p", showUpDate: TODAY, blockers: [{ kind: "waiting", conditionId: "w" }] }),
      task({ id: "after", showUpDate: null, blockers: [{ kind: "task", taskId: "free" }] }),
    ], [project("p")], [condition("w")])).toEqual(["free"]);
  });

  it("shows a Task again once its blocker is resolved", () => {
    expect(home([
      task({ id: "t", blockers: [{ kind: "waiting", conditionId: "resolved" }, { kind: "project", projectId: "done" }] }),
    ], [project("done", "done")])).toEqual(["t"]);
  });

  it("hides a task whose project is missing (deleted/not loaded)", () => {
    expect(home([task({ id: "t", projectId: "gone" })])).toEqual([]);
  });

  it("shows a Medicine Task like a loose Task", () => {
    const medicine = { kind: "medicine" as const, medicineId: "m", role: "restock" as const };
    expect(home([
      task({ id: "now", parent: medicine, showUpDate: null }),
      task({ id: "later", parent: medicine, showUpDate: "2099-01-01" }),
    ])).toEqual(["now"]);
  });
});

describe("showsOnHome", () => {
  it("answers for a Task that is not in the data yet", () => {
    const data = { tasks: [task({ id: "first", projectId: "p" })], projects: [project("p")], conditions: [] };
    const draft = { showUpDate: null, completedAt: null, parent: projectParent("p"), blockers: [] };
    expect(showsOnHome(draft, data, TODAY)).toBe(true);
    expect(showsOnHome({ ...draft, blockers: [{ kind: "task", taskId: "first" }] }, data, TODAY)).toBe(false);
  });
});
