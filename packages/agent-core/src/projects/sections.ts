// One Project-list policy for pages and selectors.
import { blockerIndex, type BlockerData } from "../tasks/blockers";
import { projectDisplayStatus } from "./derive";
import type { Project, ProjectDisplayStatus } from "./types";

const PROJECT_SECTION_ORDER: readonly ProjectDisplayStatus[] = [
  "active", "waiting", "no-next-step", "backlog",
];

export type ProjectSection = {
  status: ProjectDisplayStatus;
  count: number;
  collapsed: boolean;
  projects: Project[];
};

export function projectStatusSections({
  projects,
  tasks,
  conditions,
  filter = "",
  collapseOverride = {},
  startExpanded = false,
}: BlockerData & {
  filter?: string;
  collapseOverride?: Partial<Record<ProjectDisplayStatus, boolean>>;
  startExpanded?: boolean;
}): ProjectSection[] {
  const index = blockerIndex({ projects, tasks, conditions });
  const grouped = new Map<ProjectDisplayStatus, Project[]>();
  for (const project of projects) {
    const status = projectDisplayStatus(project, index);
    if (status === "done") continue;
    const section = grouped.get(status);
    if (section) section.push(project);
    else grouped.set(status, [project]);
  }

  const needle = filter.trim().toLowerCase();
  const sections: ProjectSection[] = [];
  for (const status of PROJECT_SECTION_ORDER) {
    const all = grouped.get(status);
    if (!all?.length) continue;
    const matches = needle
      ? all.filter((project) => project.title.toLowerCase().includes(needle))
      : [...all];
    if (matches.length === 0) continue;
    matches.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    sections.push({
      status,
      count: matches.length,
      collapsed: !needle && (collapseOverride[status] ?? (!startExpanded && status === "backlog")),
      projects: matches,
    });
  }
  return sections;
}
