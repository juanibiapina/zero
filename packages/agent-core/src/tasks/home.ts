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
  const onHome = new Set(
    projects
      .filter((project) => {
        const status = projectDisplayStatus(project, tasks, today, conditions, projects);
        return status === "active" || status === "next" || status === "waiting";
      })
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
          return onHome.has(parent.projectId);
        case "medicine":
          return true;
        default:
          return unreachableParent(parent);
      }
    })
    .sort(compareByOrder);
}
