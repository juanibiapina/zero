import { describe, expect, it } from "vitest";
import type { Task, WaitingCondition } from "../taskdo/types";
import { projectStatusSections } from "./sections";
import type { Project, ProjectState } from "./types";

const project = (id: string, state: ProjectState = "in-play", createdAt = "2023-01-01"): Project => ({
  id, title: id, icon: "📁", description: null, state, createdAt,
});
const task = (id: string, projectId: string, blockers: Task["blockers"] = []): Task => ({
  id, text: id, showUpDate: null, recurrence: null, recurrenceDate: null, createdAt: "2023-01-01",
  completedAt: null, parent: { kind: "project", projectId }, recordingId: null, sortKey: null, blockers,
});
const waiting: WaitingCondition = { id: "w", text: "Reply", resolvedAt: null, createdAt: "2023-01-01" };
const projects = [
  project("backlog", "backlog"), project("empty"), project("waiting"),
  project("active", "in-play", "2023-02-01"), project("early"), project("done", "done"),
];
const tasks = [
  task("a", "active"), task("e", "early"),
  task("w", "waiting", [{ kind: "waiting", conditionId: "w" }]),
];
const sections = (options = {}) => projectStatusSections({ projects, tasks, conditions: [waiting], ...options });

describe("projectStatusSections", () => {
  it("groups Active, Waiting, No next step, Backlog, oldest first, without Done", () => {
    expect(sections().map((s) => [s.status, s.projects.map((p) => p.id)])).toEqual([
      ["active", ["early", "active"]],
      ["waiting", ["waiting"]],
      ["no-next-step", ["empty"]],
      ["backlog", ["backlog"]],
    ]);
  });

  it("folds Backlog by default until the user toggles a section", () => {
    const fold = (options = {}) => sections(options).map((s) => [s.status, s.collapsed]);
    expect(fold()).toEqual([["active", false], ["waiting", false], ["no-next-step", false], ["backlog", true]]);
    expect(fold({ collapseOverride: { backlog: false, active: true } }))
      .toEqual([["active", true], ["waiting", false], ["no-next-step", false], ["backlog", false]]);
    expect(fold({ startExpanded: true }).at(-1)).toEqual(["backlog", false]);
  });

  it("reveals folded matches during search without changing the manual fold", () => {
    const filtered = sections({ filter: " BACKLOG ", collapseOverride: { backlog: true } });
    expect(filtered.map((s) => [s.status, s.count, s.collapsed])).toEqual([["backlog", 1, false]]);
    expect(sections({ filter: "missing" })).toEqual([]);
  });
});
