import type {
  ManualWaitingCondition,
  ProjectAttention,
} from "../taskdo/types";
import {
  isManualWaitingCondition,
  unresolvedProjectAfters,
} from "./afters";
import type { Project, ProjectDisplayStatus } from "./types";

export function unresolvedConditions(
  project: Project,
  conditions: readonly ProjectAttention[],
): ManualWaitingCondition[] {
  return conditions.filter(
    (condition): condition is ManualWaitingCondition =>
      isManualWaitingCondition(condition) &&
      condition.projectId === project.id &&
      condition.resolvedAt == null,
  );
}

export function projectDisplayStatus(
  project: Project,
  conditions: readonly ProjectAttention[],
  projects: readonly Project[],
): ProjectDisplayStatus {
  if (project.state === "backlog" || project.state === "done") return project.state;
  if (unresolvedConditions(project, conditions).length > 0) return "waiting";
  if (unresolvedProjectAfters(project.id, conditions, projects).length > 0) return "after";
  return "active";
}
