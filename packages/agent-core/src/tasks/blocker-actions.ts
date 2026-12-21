// The feedback every surface gives when blockers change: one toast that says
// where released Tasks went, with Undo where the change can be taken back.
import { messageOf } from "../errors";
import type { WaitForResult } from "../taskdo/model";
import type { TaskdoReplica, WaitForTarget } from "../taskdo/replica";
import type { Task, TaskBlocker } from "../taskdo/types";
import { toast } from "../toast/controller";
import { undoableAction, undoableWrite } from "../toast/undoable";
import { sameBlocker } from "../taskdo/task-blockers-cell";
import { blockerLabel, releasedBy, releaseLine, shorten, type BlockerChange } from "./blockers";
import { showsOnHome } from "./home";
import { markReleased } from "./release-flash";

type Feedback = { replica: TaskdoReplica; today: string; onError: (message: string) => void };

// The Tasks a change releases and the toast line naming where they went,
// computed before the change is written.
export function releaseFor(replica: TaskdoReplica, change: BlockerChange, today: string) {
  const snapshot = replica.snapshot();
  const released = releasedBy(snapshot, change, today);
  return { ids: released.map((task) => task.id), line: releaseLine(released, snapshot, today) };
}

function projectIdOf(task: Pick<Task, "parent">): string | null {
  return task.parent?.kind === "project" ? task.parent.projectId : null;
}

export function addBlockerWithFeedback({ replica, today, onError, task, blocker }: Feedback & { task: Task; blocker: TaskBlocker }): void {
  const snapshot = replica.snapshot();
  const wasOnHome = showsOnHome(task, snapshot, today);
  const tx = replica.tasks.addBlocker(task.id, blocker);
  tx.when("settled").catch((e) => onError(messageOf(e)));
  toast(wasOnHome ? "Off Home until it resolves" : "Blocker added", {
    id: "undo",
    description: blockerLabel(blocker, snapshot, projectIdOf(task)),
  });
}

// "Wait for “…”" in the blocker sheet: a new condition the Task waits for.
export async function waitForNewWithFeedback({ replica, today, onError, task, text }: Feedback & { task: Task; text: string }): Promise<void> {
  const wasOnHome = showsOnHome(task, replica.snapshot(), today);
  try {
    await replica.waits.waitFor({ text }, [task.id]);
    toast(wasOnHome ? "Off Home until it resolves" : "Blocker added", { id: "undo", description: `Waiting: ${text}` });
  } catch (e) {
    onError(messageOf(e));
  }
}

export function removeBlockerWithUndo({ replica, today, onError, task, blocker }: Feedback & { task: Task; blocker: TaskBlocker }): void {
  const snapshot = replica.snapshot();
  const rest = { ...task, blockers: task.blockers.filter((entry) => !sameBlocker(entry, blocker)) };
  const release = releaseFor(replica, { kind: "blocker-removed", taskId: task.id, blocker }, today);
  undoableAction({
    message: showsOnHome(rest, snapshot, today) ? "On Home now" : "Blocker removed",
    description: shorten(task.text, 44),
    act: () => {
      const tx = replica.tasks.removeBlocker(task.id, blocker);
      markReleased(release.ids);
      return tx;
    },
    undo: () => replica.tasks.addBlocker(task.id, blocker),
    onError,
  });
}

export function resolveWithUndo({ replica, today, onError, conditionId }: Feedback & { conditionId: string }): Promise<void> {
  const condition = replica.snapshot().conditions.find((candidate) => candidate.id === conditionId);
  const release = releaseFor(replica, { kind: "condition-resolved", id: conditionId }, today);
  return undoableWrite({
    message: `Resolved: ${shorten(condition?.text ?? "condition", 36)}`,
    description: release.line ?? undefined,
    act: async () => {
      await replica.waits.resolve(conditionId);
      markReleased(release.ids);
    },
    undo: () => replica.waits.reopen(conditionId),
    onError,
  });
}

// The completion "Waiting…" sheet's Save.
export function waitForWithUndo({ replica, onError, target, taskIds, newTask }: Omit<Feedback, "today"> & {
  target: WaitForTarget;
  taskIds: string[];
  newTask?: { text: string; projectId: string };
}): Promise<void> {
  const text = "text" in target
    ? target.text
    : replica.snapshot().conditions.find((condition) => condition.id === target.conditionId)?.text ?? "";
  return undoableWrite<WaitForResult>({
    message: `Waiting: ${shorten(text, 40)}`,
    description: (result) => {
      const held = result.blockedTaskIds.length + (result.createdTaskId ? 1 : 0);
      return `${held} ${held === 1 ? "task" : "tasks"} off Home until it resolves`;
    },
    act: () => replica.waits.waitFor(target, taskIds, newTask),
    undo: (result) => replica.waits.undoWaitFor(result),
    onError,
  });
}
