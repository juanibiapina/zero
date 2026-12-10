import { unresolvedProjectAfters } from "../projects/afters";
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
  const projectsById = new Map(projects.map((project) => [project.id, project]));
  const following = new Set(
    projects
      .filter((project) => unresolvedProjectAfters(project.id, conditions, projects).length > 0)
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
          if (projectsById.get(parent.projectId)?.state !== "in-play") return false;
          return task.showUpDate != null || !following.has(parent.projectId);
        case "medicine":
          return true;
        default:
          return unreachableParent(parent);
      }
    })
    .sort(compareByOrder);
}
