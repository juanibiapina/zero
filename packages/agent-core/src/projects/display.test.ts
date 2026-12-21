import { describe, expect, it } from "vitest";
import { projectParent } from "../tasks/parent";

import type { Project } from "./types";
import type { Task } from "../taskdo/types";
import { DEFAULT_ICON, taskIcon } from "./display";

const project = (over: Partial<Project> & { id: string }): Project => ({
  title: "Project",
  icon: "🎓",
  description: null,
  state: "in-play",
  createdAt: "2023-01-01T00:00:00.000Z",
  ...over,
});

const task = (over: Partial<Task> & { id: string }): Task => ({
  text: "task",
  showUpDate: null,
  recurrence: null,
  recurrenceDate: null,
  createdAt: "2023-01-01T00:00:00.000Z",
  completedAt: null,
  parent: null,
  recordingId: null,
  sortKey: null,
  blockers: [],
  ...over,
});

describe("taskIcon", () => {
  it("returns null for a loose task", () => {
    expect(taskIcon(task({ id: "1" }), [])).toBeNull();
  });

  it("returns the project's icon for a project task", () => {
    const p = project({ id: "p", icon: "🎓" });
    expect(taskIcon(task({ id: "1", parent: projectParent("p") }), [p])).toBe("🎓");
  });

  it("falls back to DEFAULT_ICON when the project is not in the list", () => {
    expect(taskIcon(task({ id: "1", parent: projectParent("gone") }), [])).toBe(
      DEFAULT_ICON,
    );
  });

  it("shows a pill for a Medicine Task", () => {
    expect(taskIcon(task({ id: "1", parent: { kind: "medicine", medicineId: "m", role: "restock" } }), [])).toBe("💊");
  });
});
