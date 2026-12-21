import type { Task } from "../taskdo/types";
import { blockerIndex, isBlocked, taskInPlay, type BlockerData, type BlockerSource } from "./blockers";
import { compareByOrder } from "./order";

type HomeCandidate = Pick<Task, "showUpDate" | "completedAt" | "parent" | "blockers">;

// Home shows a Task when it is open, its date has arrived or it has none, it is
// loose or its Project is in play, and nothing blocks it. A date never overrides a blocker.
export function showsOnHome(task: HomeCandidate, source: BlockerSource, today: string): boolean {
  if (task.completedAt != null) return false;
  if (task.showUpDate != null && task.showUpDate > today) return false;
  const index = blockerIndex(source);
  return taskInPlay(task, index) && !isBlocked(task, index);
}

export function homeTasks(data: BlockerData, today: string): Task[] {
  const index = blockerIndex(data);
  return data.tasks.filter((task) => showsOnHome(task, index, today)).sort(compareByOrder);
}
