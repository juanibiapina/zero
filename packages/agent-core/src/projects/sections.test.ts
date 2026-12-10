import { describe, expect, it } from "vitest";
import type { WaitingCondition } from "../taskdo/types";
import { projectStatusSections } from "./sections";
import type { Project, ProjectState } from "./types";

const project = (id: string, state: ProjectState = "in-play", createdAt = "2023-01-01"): Project => ({
  id, title: id, icon: "📁", description: null, state, createdAt,
});
const wait = (projectId: string, createdAt: string): WaitingCondition => ({
  id: `${projectId}-wait`, projectId, kind: "free-text", text: "Reply",
  refId: null, targetStatus: null, createdAt, resolvedAt: null,
});
const after = (projectId: string, refId: string, createdAt = "2023-01-01"): WaitingCondition => ({
  id: `${projectId}-after`, projectId, kind: "project-status", text: null,
  refId, targetStatus: "done", createdAt, resolvedAt: null,
});
const sections = (projects: Project[], conditions: WaitingCondition[] = []) =>
  projectStatusSections({ projects, conditions });

describe("projectStatusSections", () => {
  it("omits empty sections and Done projects", () => {
    expect(sections([])).toEqual([]);
    expect(sections([project("active"), project("done", "done")]).map((s) => s.status)).toEqual(["active"]);
  });

  it("orders Active, Waiting, After, Backlog", () => {
    const projects = [project("backlog", "backlog"), project("after"), project("target"),
      project("waiting"), project("done", "done")];
    const grouped = sections(projects, [wait("waiting", "2026-09-01"), after("after", "target")]);
    expect(grouped.map((section) => section.status)).toEqual(["active", "waiting", "after", "backlog"]);
    expect(grouped.flatMap((section) => section.projects.map((p) => p.id))).not.toContain("done");
    expect(grouped.find((section) => section.status === "after")?.collapsed).toBe(true);
  });

  it("sorts Waiting by its oldest condition, After by relationship age, and others oldest-first", () => {
    const projects = [project("new"), project("old"),
      project("after-new"), project("target"), project("after-old")];
    const grouped = sections(projects, [
      wait("new", "2026-09-20"), wait("old", "2026-09-01"),
      after("after-new", "target", "2026-09-20"), after("after-old", "target", "2026-09-01"),
    ]);
    expect(grouped.find((s) => s.status === "waiting")?.projects.map((p) => p.id)).toEqual(["old", "new"]);
    expect(grouped.find((s) => s.status === "after")?.projects.map((p) => p.id)).toEqual(["after-old", "after-new"]);
    expect(sections([project("late", "in-play", "2023-02-01"), project("early")])[0].projects.map((p) => p.id))
      .toEqual(["early", "late"]);
  });

  it("folds After and Backlog by default until the user toggles a section", () => {
    const projects = [project("backlog", "backlog"), project("active"), project("after"), project("target")];
    const fold = (override = {}) => projectStatusSections({
      projects, conditions: [after("after", "target")], collapseOverride: override,
    }).map((section) => [section.status, section.collapsed]);
    expect(fold()).toEqual([["active", false], ["after", true], ["backlog", true]]);
    expect(fold({ backlog: false, active: true })).toEqual([["active", true], ["after", true], ["backlog", false]]);
  });

  it("starts every section expanded on request and still honours a manual fold", () => {
    const projects = [project("backlog", "backlog"), project("active"), project("after"), project("target")];
    const fold = (override = {}) => projectStatusSections({
      projects, conditions: [after("after", "target")], collapseOverride: override,
      startExpanded: true,
    }).map((section) => [section.status, section.collapsed]);
    expect(fold()).toEqual([["active", false], ["after", false], ["backlog", false]]);
    expect(fold({ backlog: true })).toEqual([["active", false], ["after", false], ["backlog", true]]);
  });

  it("reveals folded matches during search without changing the manual fold", () => {
    const projects = Array.from({ length: 6 }, (_, i) => project(`backlog ${i}`, "backlog"));
    const options = { projects, conditions: [], collapseOverride: { backlog: true } };
    const filtered = projectStatusSections({ ...options, filter: " BACKLOG 5 " });
    expect(filtered.map((s) => [s.status, s.count, s.collapsed, s.projects[0].id]))
      .toEqual([["backlog", 1, false, "backlog 5"]]);
    expect(projectStatusSections(options)[0].collapsed).toBe(true);
    expect(projectStatusSections({ ...options, filter: "missing" })).toEqual([]);
  });

  it("limits After targets but derives their status against every Project", () => {
    const projects = [project("source"), project("target"), project("after"),
      project("backlog", "backlog"), project("done", "done")];
    const conditions = [after("source", "target"), after("after", "source")];
    const choice = projectStatusSections({ projects, conditions, afterSourceProjectId: "source" });
    expect(choice.flatMap((s) => s.projects.map((p) => p.id))).toEqual(["backlog"]);
    // A different source can choose the After Project. Its status depends on
    // the source relationship, which points outside the eligible target set.
    const other = projectStatusSections({ projects, conditions, afterSourceProjectId: "backlog" });
    expect(other.find((s) => s.status === "after")?.projects.map((p) => p.id)).toEqual(["source", "after"]);
  });
});
