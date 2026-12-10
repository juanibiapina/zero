import type { Project } from "../projects/types";
import { compareByOrder } from "./order";
import type { Task } from "../taskdo/types";
import { unreachableParent } from "./parent";

export function homeTasks(
  tasks: readonly Task[],
  projects: readonly Project[],
  today: string,
): Task[] {
  const projectsById = new Map(projects.map((project) => [project.id, project]));
  return tasks
    .filter((task) => task.completedAt == null)
    .filter((task) => task.showUpDate == null || task.showUpDate <= today)
    .filter((task): boolean => {
      const parent = task.parent;
      if (parent == null) return true;
      switch (parent.kind) {
        case "project":
          return projectsById.get(parent.projectId)?.state === "in-play";
        case "medicine":
          return true;
        default:
          return unreachableParent(parent);
      }
    })
    .sort(compareByOrder);
}
