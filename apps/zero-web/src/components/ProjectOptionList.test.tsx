import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { type Project, type Task, type WaitingCondition } from "@zero/agent-core";
import { ProjectOptionList } from "./ProjectOptionList";

const project = (id: string, state: Project["state"] = "in-play"): Project => ({
  id, title: id, state, icon: "📁", description: null, createdAt: "2026-01-01",
});
const task = (id: string, projectId: string, blockers: Task["blockers"] = []): Task => ({
  id, text: id, showUpDate: null, recurrence: null, recurrenceDate: null, createdAt: "2026-01-01",
  completedAt: null, parent: { kind: "project", projectId }, recordingId: null, sortKey: null, blockers,
});
const projects = [
  project("active"), project("waiting"), project("empty"),
  ...Array.from({ length: 6 }, (_, i) => project(`backlog ${i}`, "backlog")),
  project("done", "done"),
];
const conditions: WaitingCondition[] = [{ id: "wait", text: "Reply", createdAt: "2026-01-01", resolvedAt: null }];
const tasks = [task("a", "active"), task("w", "waiting", [{ kind: "waiting", conditionId: "wait" }])];
const props = { projects, tasks, conditions, onPick: vi.fn() };

describe("ProjectOptionList", () => {
  it("orders status sections and keeps Backlog reachable", () => {
    const onPick = vi.fn();
    render(<ProjectOptionList {...props} onPick={onPick} showNoProject selectedProjectId={null} />);
    const headers = screen.getAllByRole("button", { name: /^(Active|Waiting|No next step|Backlog), / });
    expect(headers.map((header) => header.getAttribute("aria-label"))).toEqual([
      "Active, 1", "Waiting, 1", "No next step, 1", "Backlog, 6",
    ]);
    expect(screen.getByRole("button", { name: "Backlog, 6" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.queryByRole("button", { name: "done" })).toBeNull();
    expect(screen.getByRole("button", { name: "No project" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "backlog 0" }));
    expect(onPick).toHaveBeenCalledWith("backlog 0");
  });

  it("reveals folded Backlog matches without losing the fold", () => {
    render(<ProjectOptionList {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Backlog, 6" }));
    expect(screen.getByRole("button", { name: "Backlog, 6" })).toHaveAttribute("aria-expanded", "false");
    fireEvent.change(screen.getByRole("textbox", { name: "Filter projects" }), { target: { value: "BACKLOG 5" } });
    expect(screen.getByRole("button", { name: "Backlog, 1" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "backlog 5" })).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "Filter projects" }), { target: { value: "missing" } });
    expect(screen.getByText("No matching projects")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "Filter projects" }), { target: { value: "" } });
    expect(screen.getByRole("button", { name: "Backlog, 6" })).toHaveAttribute("aria-expanded", "false");
  });

  it("restores a manual fold after search", () => {
    render(<ProjectOptionList {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Backlog, 6" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Filter projects" }), { target: { value: "backlog 5" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Filter projects" }), { target: { value: "" } });
    expect(screen.getByRole("button", { name: "Backlog, 6" })).toHaveAttribute("aria-expanded", "false");
  });

});
