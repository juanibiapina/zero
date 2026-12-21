import { describe, expect, it } from "vitest";

import type { Project } from "../projects/types";
import type { Task, TaskBlocker, WaitingCondition } from "../taskdo/types";
import {
  blockerIndex,
  blockerLabel,
  blockerRefusal,
  conditionHolds,
  isBlocked,
  openBlockers,
  projectAttention,
  releasedBy,
  releaseLine,
  taskBlockedCaption,
} from "./blockers";

const TODAY = "2026-12-21";

function task(id: string, over: Partial<Task> & { projectId?: string } = {}): Task {
  return {
    id,
    text: over.text ?? id,
    showUpDate: over.showUpDate ?? null,
    recurrence: over.recurrence ?? null,
    recurrenceDate: over.recurrenceDate ?? null,
    createdAt: over.createdAt ?? "2026-01-01T00:00:00.000Z",
    completedAt: null,
    parent: over.projectId ? { kind: "project", projectId: over.projectId } : over.parent ?? null,
    recordingId: null,
    sortKey: over.sortKey ?? null,
    blockers: over.blockers ?? [],
  };
}

function project(id: string, state: Project["state"] = "in-play", icon = "📁"): Project {
  return { id, title: id, icon, description: null, state, createdAt: "2026-01-01T00:00:00.000Z" };
}

function condition(id: string, text = id): WaitingCondition {
  return { id, text, resolvedAt: null, createdAt: "2026-01-01T00:00:00.000Z" };
}

const afterTask = (taskId: string): TaskBlocker => ({ kind: "task", taskId });
const afterProject = (projectId: string): TaskBlocker => ({ kind: "project", projectId });
const waitingFor = (conditionId: string): TaskBlocker => ({ kind: "waiting", conditionId });

describe("open blockers", () => {
  it("keeps a Task blocked while a blocker Task is open and its Project is not Done", () => {
    const index = blockerIndex({
      tasks: [task("a", { projectId: "p" }), task("b", { blockers: [afterTask("a")] })],
      projects: [project("p")],
      conditions: [],
    });
    expect(isBlocked(index.tasks.get("b")!, index)).toBe(true);
  });

  it("releases a Task whose blocker Task is completed, deleted, or in a Done Project", () => {
    const index = blockerIndex({
      tasks: [
        task("inDone", { projectId: "done" }),
        task("b", { blockers: [afterTask("completed-or-deleted"), afterTask("inDone")] }),
      ],
      projects: [project("done", "done")],
      conditions: [],
    });
    expect(openBlockers(index.tasks.get("b")!, index)).toEqual([]);
  });

  it("keeps a Project blocker open until the Project is Done or deleted", () => {
    const index = blockerIndex({
      tasks: [task("t", { blockers: [afterProject("open"), afterProject("done"), afterProject("gone")] })],
      projects: [project("open", "backlog"), project("done", "done")],
      conditions: [],
    });
    expect(openBlockers(index.tasks.get("t")!, index)).toEqual([afterProject("open")]);
  });

  it("keeps a Waiting condition open until it is resolved or deleted", () => {
    const index = blockerIndex({
      tasks: [task("t", { blockers: [waitingFor("open"), waitingFor("resolved-or-deleted")] })],
      projects: [],
      conditions: [condition("open")],
    });
    expect(openBlockers(index.tasks.get("t")!, index)).toEqual([waitingFor("open")]);
  });
});

describe("blockerRefusal", () => {
  const index = blockerIndex({
    tasks: [
      task("a", { projectId: "p" }),
      task("b", { projectId: "p", blockers: [afterTask("a")] }),
      task("c", { projectId: "q", blockers: [afterProject("p")] }),
      task("loose"),
    ],
    projects: [project("p"), project("q"), project("done", "done")],
    conditions: [condition("w")],
  });
  const refusal = (taskId: string, blocker: TaskBlocker) => blockerRefusal(index, index.tasks.get(taskId)!, blocker);

  it("accepts a Task, a Project, or a Waiting condition across Projects", () => {
    expect(refusal("loose", afterTask("b"))).toBeNull();
    expect(refusal("loose", afterProject("q"))).toBeNull();
    expect(refusal("c", waitingFor("w"))).toBeNull();
  });

  it("names the duplicate, self, and own-Project cases", () => {
    expect(refusal("b", afterTask("a"))).toBe("duplicate");
    expect(refusal("a", afterTask("a"))).toBe("self");
    expect(refusal("a", afterProject("p"))).toBe("own-project");
  });

  it("refuses a two-Task loop", () => {
    expect(refusal("a", afterTask("b"))).toBe("cycle");
  });

  it("refuses a loop through another Project", () => {
    // c (in q) waits for p, which holds a: a waiting for q or for c closes the loop.
    expect(refusal("a", afterProject("q"))).toBe("cycle");
    expect(refusal("a", afterTask("c"))).toBe("cycle");
  });

  it("refuses targets that are missing or closed", () => {
    expect(refusal("a", afterTask("nope"))).toBe("missing-blocker");
    expect(refusal("a", afterProject("done"))).toBe("missing-blocker");
    expect(refusal("a", waitingFor("nope"))).toBe("missing-blocker");
  });

  it("checks a Task that does not exist yet against its Project", () => {
    const fresh = { id: "new", parent: { kind: "project" as const, projectId: "p" }, blockers: [] };
    expect(blockerRefusal(index, fresh, afterTask("c"))).toBe("cycle");
    expect(blockerRefusal(index, fresh, afterTask("b"))).toBeNull();
  });
});

describe("projectAttention", () => {
  it("is Active with counts when an open Task is unblocked", () => {
    const index = blockerIndex({
      tasks: [task("a", { projectId: "p" }), task("b", { projectId: "p", blockers: [waitingFor("w")] })],
      projects: [project("p")],
      conditions: [condition("w")],
    });
    expect(projectAttention(index.projects.get("p")!, index)).toEqual({ status: "active", doable: 1, blocked: 1 });
  });

  it("is Waiting with only the outside reasons, deduplicated", () => {
    const index = blockerIndex({
      tasks: [
        task("a", { projectId: "p", blockers: [waitingFor("w"), afterProject("q")] }),
        task("b", { projectId: "p", blockers: [afterTask("a"), waitingFor("w")] }),
        task("q1", { projectId: "q" }),
      ],
      projects: [project("p"), project("q")],
      conditions: [condition("w")],
    });
    expect(projectAttention(index.projects.get("p")!, index)).toEqual({
      status: "waiting",
      reasons: [waitingFor("w"), afterProject("q")],
    });
  });

  it("has no next step when in play with no open Tasks, and keeps Backlog and Done", () => {
    const index = blockerIndex({
      tasks: [task("b1", { projectId: "b" })],
      projects: [project("p"), project("b", "backlog"), project("d", "done")],
      conditions: [],
    });
    expect(projectAttention(index.projects.get("p")!, index)).toEqual({ status: "no-next-step" });
    expect(projectAttention(index.projects.get("b")!, index)).toEqual({ status: "backlog" });
    expect(projectAttention(index.projects.get("d")!, index)).toEqual({ status: "done" });
  });
});

describe("labels", () => {
  const index = blockerIndex({
    tasks: [
      task("a", { projectId: "p", text: "Find the doc" }),
      task("x", { projectId: "q", text: "Elsewhere" }),
      task("b", { projectId: "p", blockers: [afterTask("a"), afterTask("x"), waitingFor("w"), afterProject("q")] }),
    ],
    projects: [project("p", "in-play", "⛓️"), project("q", "in-play", "🇧🇷")],
    conditions: [condition("w", "Court sends the papers")],
  });

  it("names each kind, prefixing Tasks elsewhere with their Project's icon", () => {
    expect(blockerLabel(afterTask("a"), index, "p")).toBe("After Find the doc");
    expect(blockerLabel(afterTask("x"), index, "p")).toBe("After 🇧🇷 Elsewhere");
    expect(blockerLabel(waitingFor("w"), index, "p")).toBe("Waiting: Court sends the papers");
    expect(blockerLabel(afterProject("q"), index, "p")).toBe("After 🇧🇷 q");
  });

  it("captions a blocked Task with its first open blocker and a count", () => {
    expect(taskBlockedCaption(index.tasks.get("b")!, index)).toBe("After Find the doc +3");
    expect(taskBlockedCaption(index.tasks.get("a")!, index)).toBeNull();
  });
});

describe("releasedBy", () => {
  const data = {
    tasks: [
      task("a", { projectId: "p" }),
      task("b", { projectId: "p", blockers: [afterTask("a")] }),
      task("c", { blockers: [afterTask("a"), waitingFor("w")] }),
      task("d", { blockers: [waitingFor("w")] }),
      task("e", { blockers: [afterProject("p")] }),
    ],
    projects: [project("p")],
    conditions: [condition("w")],
  };
  const index = blockerIndex(data);
  const ids = (tasks: Task[]) => tasks.map((t) => t.id);

  it("releases a Task only when its last open blocker goes", () => {
    expect(ids(releasedBy(index, { kind: "task-completed", id: "a" }, TODAY))).toEqual(["b"]);
    expect(ids(releasedBy(index, { kind: "condition-resolved", id: "w" }, TODAY))).toEqual(["d"]);
  });

  it("releases Tasks waiting for a Project or for its Tasks when it is Done", () => {
    expect(ids(releasedBy(index, { kind: "project-done", id: "p" }, TODAY))).toEqual(["e"]);
  });

  it("releases a Task when its blocker is removed", () => {
    expect(ids(releasedBy(index, { kind: "blocker-removed", taskId: "d", blocker: waitingFor("w") }, TODAY))).toEqual(["d"]);
  });

  it("releases nothing when a recurring occurrence advances", () => {
    const recurring = blockerIndex({
      ...data,
      tasks: data.tasks.map((t) => t.id === "a"
        ? {
          ...t,
          recurrenceDate: TODAY,
          recurrence: {
            version: 1 as const, origin: TODAY, anchor: "scheduled" as const, weekStartsOn: "MO" as const,
            pattern: { unit: "day" as const, interval: 1 },
          },
        }
        : t),
    });
    expect(releasedBy(recurring, { kind: "task-completed", id: "a" }, TODAY)).toEqual([]);
  });
});

describe("releaseLine", () => {
  const index = blockerIndex({
    tasks: [
      task("one", { text: "Send the documents" }),
      task("two"),
      task("later", { showUpDate: "2026-12-28" }),
    ],
    projects: [],
    conditions: [],
  });
  const pick = (...ids: string[]) => ids.map((id) => index.tasks.get(id)!);

  it("names a single released Task", () => {
    expect(releaseLine(pick("one"), index, TODAY)).toBe("“Send the documents” is now on Home");
  });

  it("counts Tasks that are all back on Home", () => {
    expect(releaseLine(pick("one", "two"), index, TODAY)).toBe("2 tasks are back on Home");
  });

  it("splits Home from later", () => {
    expect(releaseLine(pick("one", "two", "later"), index, TODAY)).toMatch(/^2 back on Home · 1 shows on /);
    expect(releaseLine([], index, TODAY)).toBeNull();
  });
});

describe("conditionHolds", () => {
  it("lists the open Tasks outside Done Projects that wait for the condition", () => {
    const index = blockerIndex({
      tasks: [
        task("a", { projectId: "p", blockers: [waitingFor("w")] }),
        task("b", { projectId: "done", blockers: [waitingFor("w")] }),
        task("c", { blockers: [waitingFor("w")] }),
        task("d"),
      ],
      projects: [project("p"), project("done", "done")],
      conditions: [condition("w")],
    });
    expect(conditionHolds("w", index).map((t) => t.id)).toEqual(["a", "c"]);
  });
});
