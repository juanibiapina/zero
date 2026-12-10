import { unresolvedProjectAfters } from "../projects/afters";
import { unresolvedConditions } from "../projects/derive";
import type { Project } from "../projects/types";
import { compareByOrder } from "./order";
import type { ProjectAttention, Task } from "../taskdo/types";
import { unreachableParent } from "./parent";

export function homeTasks(
  tasks: readonly Task[],
  projects: readonly Project[],
  conditions: readonly ProjectAttention[],
  today: string,
): Task[] {
  const inPlay = new Set(
    projects.filter((project) => project.state === "in-play").map((project) => project.id),
  );
  const blocked = new Set(
    projects
      .filter(
        (project) =>
          unresolvedConditions(project, conditions).length > 0 ||
          unresolvedProjectAfters(project.id, conditions, projects).length > 0,
      )
      .map((project) => project.id),
  );
  return tasks
    .filter((task) => task.completedAt == null)
    .filter((task) => task.showUpDate == null || task.showUpDate <= today)
    .filter((task): boolean => {
      const parent = task.parent;
      if (parent == null) return true;
      switch (parent.kind) {
        case "project":
          if (!inPlay.has(parent.projectId)) return false;
          return task.showUpDate != null || !blocked.has(parent.projectId);
        case "medicine":
          return true;
        default:
          return unreachableParent(parent);
      }
    })
    .sort(compareByOrder);
}
