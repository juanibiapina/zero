import { taskCompletionMessage } from "@zero/agent-core";
import { markReleased, releaseFor, restockWithUndo, taskCompletion, undoableAction, type BlockerData, type Project, type Task, type TaskdoReplica } from "@zero/agent-core";
import { useState } from "react";
import { useNavigate } from "react-router";
import { PillCountSheet } from "@/components/pill-count-sheet";
import { WaitAfterSheet, type WaitAfter } from "@/components/wait-after-sheet";

export function useTaskCompletionFeedback({ replica, projects, data, today, onError }: {
  replica: TaskdoReplica;
  projects: Project[];
  data: BlockerData;
  today: string;
  onError: (message: string) => void;
}) {
  const navigate = useNavigate();
  const [waitAfter, setWaitAfter] = useState<WaitAfter | null>(null);
  const [restocking, setRestocking] = useState<{ taskId: string; medicineId: string } | null>(null);
  const complete = (task: Task) => {
    const completion = taskCompletion(task);
    if (completion.kind === "restock") {
      setRestocking({ taskId: task.id, medicineId: completion.medicineId });
      return;
    }
    const project = projects.find((candidate) => candidate.id === completion.projectId);
    // Computed before the write, so the toast can say where released Tasks went.
    const release = releaseFor(replica, { kind: "task-completed", id: task.id }, today);
    undoableAction({
      message: () => taskCompletionMessage(replica.tasks.collection.get(task.id), today),
      description: release.line ?? (project ? `${project.icon} ${project.title}` : undefined),
      descriptionAction: project && !release.line ? { accessibilityLabel: `Open project ${project.title}`, onPress: () => void navigate(`/projects/${project.id}`) } : undefined,
      secondaryAction: project ? { label: "Waiting…", accessibilityLabel: `What ${project.title} waits for now`, onPress: () => setWaitAfter({ project, completed: task }) } : undefined,
      act: () => {
        const tx = replica.tasks.complete(task.id, today);
        markReleased(release.ids);
        return tx;
      },
      undo: () => task.recurrence ? replica.tasks.undoOccurrence(task, today) : replica.tasks.reopen(task),
      onError,
    });
  };
  const medicine = restocking ? replica.snapshot().medicines.find((item) => item.id === restocking.medicineId) : undefined;
  const restockSheet = restocking ? <PillCountSheet title="How many pills did you get?" initial={medicine?.supply?.refill ?? null}
    onClose={() => setRestocking(null)}
    onSave={(amount) => {
      setRestocking(null);
      void restockWithUndo({ replica, medicineId: restocking.medicineId, amount, taskId: restocking.taskId, onError });
    }} /> : null;
  return {
    complete,
    composer: <>
      <WaitAfterSheet target={waitAfter} data={data} replica={replica} onClose={() => setWaitAfter(null)} onError={onError} />
      {restockSheet}
    </>,
  };
}
