import { describe, expect, it } from "vitest";
import type { Task, WaitingCondition } from "../taskdo/types";
import { projectStatusContext } from "./status-context";
import type { Project, ProjectState } from "./types";

const project = (id: string, state: ProjectState = "in-play", icon = "📁"): Project => ({
  id, title: id, icon, description: null, state, createdAt: "2023-01-01",
});
const task = (id: string, projectId: string, blockers: Task["blockers"] = []): Task => ({
  id, text: id, showUpDate: null, recurrence: null, recurrenceDate: null, createdAt: "2023-01-01",
  completedAt: null, parent: { kind: "project", projectId }, recordingId: null, sortKey: null, blockers,
});
const gas: WaitingCondition = { id: "gas", text: "Gas bill arrives", resolvedAt: null, createdAt: "2023-01-01" };

describe("projectStatusContext", () => {
  const data = {
    projects: [project("lab"), project("own"), project("div", "in-play", "⛓️"), project("mar"), project("empty"), project("later", "backlog")],
    tasks: [
      task("free", "lab"), task("gas-task", "lab", [{ kind: "waiting", conditionId: "gas" }]),
      task("pay", "own", [{ kind: "waiting", conditionId: "gas" }]),
      task("next", "own", [{ kind: "task", taskId: "pay" }]),
      task("d1", "div"),
      task("m1", "mar", [{ kind: "project", projectId: "div" }]),
      task("l1", "later"), task("l2", "later"),
    ],
    conditions: [gas],
  };
  const context = (id: string) => projectStatusContext(data.projects.find((p) => p.id === id)!, data);

  it("counts what is doable and blocked in an Active Project", () => {
    expect(context("lab")).toMatchObject({ label: "Active · 1 to do", rowLabel: "1 to do · 1 blocked" });
  });

  it("names only the outside reasons of a Waiting Project", () => {
    expect(context("own")).toEqual({
      status: "waiting", label: "Waiting · Gas bill arrives", rowLabel: "Gas bill arrives", reasonKind: "waiting",
    });
    expect(context("mar")).toMatchObject({ label: "Waiting · After ⛓️ div", reasonKind: "after" });
  });

  it("asks for the next step and counts Backlog Tasks", () => {
    expect(context("empty")).toMatchObject({ label: "No next step", rowLabel: "Add the next step" });
    expect(context("later")).toMatchObject({ label: "Backlog", rowLabel: "2 tasks" });
  });
});
