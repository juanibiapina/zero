import { projectDisplayStatus } from "../projects/derive";
import type { Project, ProjectDisplayStatus } from "../projects/types";
import { compareByOrder } from "./order";
import type { ProjectAttention, Task } from "../taskdo/types";
import { unreachableParent } from "./parent";

type HomeCandidate = Pick<Task, "showUpDate" | "completedAt" | "parent">;

function onHome(
  task: HomeCandidate,
  statusOf: (projectId: string) => ProjectDisplayStatus | undefined,
  today: string,
): boolean {
  if (task.completedAt != null) return false;
  if (task.showUpDate != null && task.showUpDate > today) return false;
  const parent = task.parent;
  if (parent == null) return true;
  switch (parent.kind) {
    case "project":
      switch (statusOf(parent.projectId)) {
        case "active": return true;
        case "waiting":
        case "after": return task.showUpDate != null;
        default: return false;
      }
    case "medicine":
      return true;
    default:
      return unreachableParent(parent);
  }
}

export function showsOnHome(
  task: HomeCandidate,
  projects: readonly Project[],
  conditions: readonly ProjectAttention[],
  today: string,
): boolean {
  return onHome(task, (projectId) => {
    const project = projects.find((candidate) => candidate.id === projectId);
    return project && projectDisplayStatus(project, conditions, projects);
  }, today);
}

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
    .filter((task) => onHome(task, (projectId) => status.get(projectId), today))
    .sort(compareByOrder);
}
