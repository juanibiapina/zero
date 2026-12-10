import { describe, expect, it } from "vitest";

import {
  projectDisplayStatus,
  unresolvedConditions,
  waitingSince,
} from "./derive";
import type { Project, ProjectState } from "./types";
import type {
  ManualWaitingCondition,
  ProjectAfter,
} from "../taskdo/types";

function waiting(
  over: Partial<ManualWaitingCondition> = {},
): ManualWaitingCondition {
  return {
    id: over.id ?? "wait",
    projectId: over.projectId ?? "p",
    kind: "free-text",
    text: over.text ?? "a reply",
    refId: null,
    targetStatus: null,
    resolvedAt: over.resolvedAt ?? null,
    createdAt: over.createdAt ?? "2026-01-01T00:00:00.000Z",
  };
}

function after(over: Partial<ProjectAfter> = {}): ProjectAfter {
  return {
    id: over.id ?? "after",
    projectId: over.projectId ?? "p",
    kind: "project-status",
    text: null,
    refId: over.refId ?? "target",
    targetStatus: "done",
    resolvedAt: over.resolvedAt ?? null,
    createdAt: over.createdAt ?? "2026-01-01T00:00:00.000Z",
  };
}

function project(
  state: ProjectState = "in-play",
  id = "p",
): Project {
  return {
    id,
    title: id,
    icon: "📁",
    description: null,
    state,
    createdAt: "2026-01-01T00:00:00.000Z",
  };
}

describe("projectDisplayStatus", () => {
  const target = project("in-play", "target");

  it("returns persisted Backlog and Done before calculated attention", () => {
    const conditions = [waiting(), after()];
    expect(projectDisplayStatus(project("backlog"), conditions, [target])).toBe("backlog");
    expect(projectDisplayStatus(project("done"), conditions, [target])).toBe("done");
  });

  it("calculates Active for an In-play Project with nothing blocking it", () => {
    expect(projectDisplayStatus(project(), [], [])).toBe("active");
  });

  it("calculates Waiting while a condition is open, ahead of After", () => {
    expect(projectDisplayStatus(project(), [waiting()], [])).toBe("waiting");
    expect(projectDisplayStatus(project(), [waiting(), after()], [target])).toBe("waiting");
  });

  it("calculates After while a Project it follows is not Done", () => {
    expect(projectDisplayStatus(project(), [after()], [target])).toBe("after");
  });

  it("returns to Active once every blocker resolves", () => {
    expect(projectDisplayStatus(project(), [waiting({ resolvedAt: "2026-06-01T00:00:00.000Z" })], [])).toBe("active");
    expect(projectDisplayStatus(project(), [after({ resolvedAt: "2026-06-01T00:00:00.000Z" })], [target])).toBe("active");
    expect(projectDisplayStatus(project(), [after()], [project("done", "target")])).toBe("active");
  });
});

describe("waiting helpers", () => {
  it("returns only this Project's unresolved manual conditions", () => {
    const mine = waiting({ id: "mine" });
    const resolved = waiting({ id: "resolved", resolvedAt: "2026-01-02" });
    const other = waiting({ id: "other", projectId: "other" });
    expect(
      unresolvedConditions(project(), [mine, resolved, other, after()]).map(
        (condition) => condition.id,
      ),
    ).toEqual(["mine"]);
  });

  it("uses the oldest unresolved manual condition as Waiting since", () => {
    expect(
      waitingSince(project(), [
        waiting({ id: "new", createdAt: "2026-03-01T00:00:00.000Z" }),
        waiting({ id: "old", createdAt: "2026-01-01T00:00:00.000Z" }),
        after({ createdAt: "2025-01-01T00:00:00.000Z" }),
      ]),
    ).toBe("2026-01-01T00:00:00.000Z");
  });
});
