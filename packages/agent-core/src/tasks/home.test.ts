import { describe, expect, it } from "vitest";

import { homeTasks } from "./home";
import { projectParent } from "./parent";
import type { ProjectAfter, Task } from "../taskdo/types";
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

function after(projectId: string, refId: string): ProjectAfter {
  return {
    id: `${projectId}-after-${refId}`,
    projectId,
    kind: "project-status",
    text: null,
    refId,
    targetStatus: "done",
    resolvedAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
  };
}

describe("homeTasks", () => {
  it("orders unkeyed tasks oldest-first (createdAt tiebreak)", () => {
    const out = homeTasks(
      [
        task({ id: "b", createdAt: "2026-01-02T00:00:00.000Z" }),
        task({ id: "a", createdAt: "2026-01-01T00:00:00.000Z" }),
        task({ id: "c", createdAt: "2026-01-03T00:00:00.000Z" }),
      ],
      [],
      [],
      TODAY,
    );
    expect(out.map((t) => t.id)).toEqual(["a", "b", "c"]);
  });

  it("orders by the manual sort key when present (nulls last)", () => {
    const out = homeTasks(
      [
        task({ id: "unkeyed" }),
        task({ id: "second", sortKey: "a1" }),
        task({ id: "first", sortKey: "a0" }),
      ],
      [],
      [],
      TODAY,
    );
    expect(out.map((t) => t.id)).toEqual(["first", "second", "unkeyed"]);
  });

  it("excludes completed tasks", () => {
    const out = homeTasks(
      [
        task({ id: "open" }),
        task({ id: "done", completedAt: "2026-01-02T00:00:00.000Z" }),
      ],
      [],
      [],
      TODAY,
    );
    expect(out.map((t) => t.id)).toEqual(["open"]);
  });

  it("always shows loose tasks (null showUpDate too)", () => {
    const out = homeTasks(
      [task({ id: "loose", projectId: null, showUpDate: null })],
      [],
      [],
      TODAY,
    );
    expect(out.map((t) => t.id)).toEqual(["loose"]);
  });

  it("hides a future-dated task (it belongs to Upcoming)", () => {
    const out = homeTasks(
      [
        task({ id: "future", showUpDate: "2099-01-01" }),
        task({ id: "shown", showUpDate: "2026-01-01" }),
      ],
      [],
      [],
      TODAY,
    );
    expect(out.map((t) => t.id)).toEqual(["shown"]);
  });

  it("rolls an overdue task into Home (showUpDate before today)", () => {
    const out = homeTasks(
      [task({ id: "overdue", showUpDate: "2000-01-01" })],
      [],
      [],
      TODAY,
    );
    expect(out.map((t) => t.id)).toEqual(["overdue"]);
  });

  it("hides a future-dated project task (it belongs to Upcoming)", () => {
    // A project task needs an arrived date; a future date parks it in Upcoming.
    const out = homeTasks(
      [task({ id: "t", projectId: "p", showUpDate: "2099-01-01" })],
      [project("p")],
      [],
      TODAY,
    );
    expect(out).toEqual([]);
  });

  it("shows a project task whose arrived date makes its project active", () => {
    const out = homeTasks(
      [task({ id: "t", projectId: "p", showUpDate: "2026-01-01" })],
      [project("p")],
      [],
      TODAY,
    );
    expect(out.map((t) => t.id)).toEqual(["t"]);
  });

  it("shows an undated project task like an undated loose task", () => {
    const out = homeTasks(
      [task({ id: "t", projectId: "p", showUpDate: null })],
      [project("p")],
      [],
      TODAY,
    );
    expect(out.map((t) => t.id)).toEqual(["t"]);
  });

  it("hides dated and undated project tasks under a backlog or done project", () => {
    const projects = [
      project("backlog", "backlog"),
      project("done", "done"),
    ];
    const out = homeTasks(
      [
        task({ id: "b", projectId: "backlog", showUpDate: "2026-01-01" }),
        task({ id: "b-undated", projectId: "backlog", showUpDate: null }),
        task({ id: "d", projectId: "done", showUpDate: "2026-01-01" }),
        task({ id: "loose", projectId: null }),
      ],
      projects,
      [],
      TODAY,
    );
    expect(out.map((t) => t.id)).toEqual(["loose"]);
  });

  it("hides undated tasks of an After project and shows them once a dated task makes it Active", () => {
    const projects = [project("after"), project("active"), project("released"), project("first"), project("finished", "done")];
    const conditions = [after("after", "first"), after("active", "first"), after("released", "finished")];
    const out = homeTasks(
      [
        task({ id: "after-undated", projectId: "after", showUpDate: null }),
        task({ id: "active-undated", projectId: "active", showUpDate: null }),
        task({ id: "active-dated", projectId: "active", showUpDate: "2026-01-01" }),
        task({ id: "released-undated", projectId: "released", showUpDate: null }),
      ],
      projects,
      conditions,
      TODAY,
    );
    expect(out.map((t) => t.id).sort()).toEqual(["active-dated", "active-undated", "released-undated"]);
  });

  it("hides a task whose project is missing (deleted/not loaded)", () => {
    const out = homeTasks([task({ id: "t", projectId: "gone" })], [], [], TODAY);
    expect(out).toEqual([]);
  });

  it("shows a Medicine Task like a loose Task", () => {
    const medicine = { kind: "medicine" as const, medicineId: "m", role: "restock" as const };
    const out = homeTasks(
      [
        task({ id: "now", parent: medicine, showUpDate: null }),
        task({ id: "later", parent: medicine, showUpDate: "2099-01-01" }),
      ],
      [],
      [],
      TODAY,
    );
    expect(out.map((t) => t.id)).toEqual(["now"]);
  });
});
