import { projectDisplayStatus } from "../projects/derive";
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
  const status = new Map(
    projects.map((project) => [project.id, projectDisplayStatus(project, conditions, projects)]),
  );
  return tasks
    .filter((task) => task.completedAt == null)
    .filter((task) => task.showUpDate == null || task.showUpDate <= today)
    .filter((task): boolean => {
      const parent = task.parent;
      if (parent == null) return true;
      switch (parent.kind) {
        case "project": {
          const projectStatus = status.get(parent.projectId);
          if (projectStatus == null || projectStatus === "backlog" || projectStatus === "done") return false;
          return task.showUpDate != null || projectStatus === "active";
        }
        case "medicine":
          return true;
        default:
          return unreachableParent(parent);
      }
    })
    .sort(compareByOrder);
}
