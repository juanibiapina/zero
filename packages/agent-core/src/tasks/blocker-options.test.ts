import { describe, expect, it } from "vitest";

import type { Project } from "../projects/types";
import type { Task, WaitingCondition } from "../taskdo/types";
import { blockerSheet, waitAfterChoices } from "./blocker-options";

function task(id: string, projectId: string | null, over: Partial<Task> = {}): Task {
  return {
    id, text: over.text ?? id, showUpDate: null, recurrence: null, recurrenceDate: null,
    createdAt: "2026-01-01T00:00:00.000Z", completedAt: null,
    parent: projectId ? { kind: "project", projectId } : null,
    recordingId: null, sortKey: over.sortKey ?? null, blockers: over.blockers ?? [],
  };
}
const project = (id: string, icon: string, state: Project["state"] = "in-play"): Project =>
  ({ id, title: id, icon, description: null, state, createdAt: "2026-01-01T00:00:00.000Z" });
const condition = (id: string, text: string): WaitingCondition =>
  ({ id, text, resolvedAt: null, createdAt: "2026-01-01T00:00:00.000Z" });

const data = {
  projects: [project("div", "⛓️"), project("ins", "🛡️"), project("own", "🏡"), project("old", "📦", "done")],
  conditions: [condition("gb", "Grundbuch entered"), condition("gas", "Gas bill arrives")],
  tasks: [
    task("d1", "div", { sortKey: "a0", text: "Find divorce doc" }),
    task("d2", "div", { sortKey: "a1", text: "Send documents", blockers: [{ kind: "task", taskId: "d1" }] }),
    task("d3", "div", { sortKey: "a2", text: "Register decision", blockers: [{ kind: "waiting", conditionId: "gb" }] }),
    task("n1", "ins", { text: "Send Debeka the Grundbuch", blockers: [{ kind: "waiting", conditionId: "gb" }] }),
    task("o1", "own", { text: "Pay the court bill", blockers: [{ kind: "task", taskId: "d3" }] }),
  ],
};
const find = (id: string) => data.tasks.find((t) => t.id === id)!;

describe("blockerSheet", () => {
  it("lists the open blockers with their labels", () => {
    expect(blockerSheet(data, find("d2"), "").current).toEqual([
      { blocker: { kind: "task", taskId: "d1" }, label: "After Find divorce doc" },
    ]);
  });

  it("offers the task above only when it would be allowed", () => {
    expect(blockerSheet(data, find("d3"), "").above).toEqual({ taskId: "d2", text: "Send documents" });
    expect(blockerSheet(data, find("d2"), "").above).toBeNull();
    expect(blockerSheet(data, find("d1"), "").above).toBeNull();
  });

  it("shows conditions and sibling Tasks of the Project when nothing is typed", () => {
    const sheet = blockerSheet(data, find("d1"), "");
    expect(sheet.heading).toBe("In this Project");
    expect(sheet.options.map((option) => [option.title, option.caption, option.refusal])).toEqual([
      ["Grundbuch entered", "Holds ⛓️ 🛡️", null],
      ["Send documents", null, "Would make a loop"],
      ["Register decision", null, null],
    ]);
  });

  it("puts a new condition first, then matching conditions, Projects and Tasks", () => {
    const sheet = blockerSheet(data, find("o1"), "  grundbuch ");
    expect(sheet.create).toEqual({ text: "grundbuch" });
    expect(sheet.options.map((option) => [option.blocker.kind, option.title, option.caption])).toEqual([
      ["waiting", "Grundbuch entered", "Holds ⛓️ 🛡️"],
      ["task", "Send Debeka the Grundbuch", "🛡️ ins"],
    ]);
    const projects = blockerSheet(data, find("o1"), "d").options.filter((option) => option.blocker.kind === "project");
    expect(projects.map((option) => [option.title, option.caption])).toEqual([["⛓️ div", "Until the Project is done"]]);
  });

  it("caps the matches at seven", () => {
    const many = { ...data, tasks: [...data.tasks, ...Array.from({ length: 10 }, (_, i) => task(`x${i}`, null, { text: `x ${i}` }))] };
    expect(blockerSheet(many, find("d1"), "x").options).toHaveLength(7);
  });
});

describe("waitAfterChoices", () => {
  it("preselects the next open Task after the completed one", () => {
    const choices = waitAfterChoices(data, find("d1"));
    expect(choices.tasks.map((t) => t.id)).toEqual(["d2", "d3"]);
    expect(choices.preselected).toEqual(["d2"]);
    expect(choices.reusable.map((c) => c.id)).toEqual(["gb", "gas"]);
  });

  it("falls back to the first open Task, or none", () => {
    expect(waitAfterChoices(data, find("d3")).preselected).toEqual(["d1"]);
    expect(waitAfterChoices(data, find("n1"))).toMatchObject({ tasks: [], preselected: [] });
  });
});
