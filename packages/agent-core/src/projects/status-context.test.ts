import { describe, expect, it } from "vitest";

import { projectStatusContext } from "./status-context";
import type { Project } from "./types";
import type { WaitingCondition } from "../taskdo/types";

const project = (id: string, title = id, icon = "📁"): Project => ({
  id,
  title,
  icon,
  description: null,
  state: "in-play",
  createdAt: "2026-01-01T00:00:00.000Z",
});

const after = (): WaitingCondition => ({
  id: "after",
  projectId: "source",
  kind: "project-status",
  text: null,
  refId: "target",
  targetStatus: "done",
  resolvedAt: null,
  createdAt: "2026-02-01T00:00:00.000Z",
});

describe("projectStatusContext", () => {
  it("identifies the target and ordering for an After Project", () => {
    const source = project("source");
    expect(
      projectStatusContext(
        source,
        [after()],
        [source, project("target", "Sell old house", "🏠")],
      ),
    ).toEqual({
      label: "🏠 Sell old house",
      rowLabel: "after 🏠 Sell old house",
      sortKey: "2026-02-01T00:00:00.000Z",
    });
  });

  const wait = (createdAt: string): WaitingCondition => ({
    ...after(),
    kind: "free-text",
    text: "the letter arrives",
    refId: null,
    targetStatus: null,
    createdAt,
  });
  const NOW = new Date("2026-06-01T00:00:00.000Z");

  it("labels a Waiting Project with how long it has waited, sorted by its oldest condition", () => {
    const source = project("source");
    expect(projectStatusContext(source, [wait("2026-02-01T00:00:00.000Z")], [source], NOW)).toEqual({
      label: "for 4 months",
      rowLabel: "for 4 months",
      sortKey: "2026-02-01T00:00:00.000Z",
    });
  });

  it("dates a Waiting Project from its oldest open condition", () => {
    const source = project("source");
    const conditions = [
      { ...wait("2026-03-01T00:00:00.000Z"), id: "newer" },
      { ...wait("2026-01-01T00:00:00.000Z"), id: "resolved", resolvedAt: "2026-01-02T00:00:00.000Z" },
      { ...wait("2025-01-01T00:00:00.000Z"), id: "other", projectId: "other" },
      { ...wait("2026-02-01T00:00:00.000Z"), id: "older" },
    ];
    expect(projectStatusContext(source, conditions, [source], NOW)?.sortKey).toBe("2026-02-01T00:00:00.000Z");
  });

  it("leaves a sub-minute wait as an unprefixed 'just now'", () => {
    const source = project("source");
    expect(projectStatusContext(source, [wait("2026-05-31T23:59:30.000Z")], [source], NOW)?.label).toBe("just now");
  });

  it("gives an Active Project no context", () => {
    expect(projectStatusContext(project("source"), [], [], NOW)).toBeNull();
  });
});
