import { useState } from "react";
import {
  blockerLabel,
  isBlocked,
  openBlockers,
  waitAfterChoices,
  waitForWithUndo,
  type BlockerData,
  type Project,
  type Task,
  type TaskdoReplica,
} from "@zero/agent-core";
import { WAITING_GLYPH } from "@/components/blocker-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";

export type WaitAfter = { project: Project; completed: Task };

// The completion toast's "Waiting…": what the Project waits for now, and which
// of its open Tasks that holds. With no open Tasks it asks for the next one.
export function WaitAfterSheet({ target, data, replica, onClose, onError }: {
  target: WaitAfter | null;
  data: BlockerData;
  replica: TaskdoReplica;
  onClose: () => void;
  onError: (message: string) => void;
}) {
  return <Sheet open={target != null} onClose={onClose}
    title={target ? `What does ${target.project.icon} ${target.project.title} wait for now?` : "Waiting"}>
    {target ? <WaitAfterForm key={target.completed.id} target={target} data={data} replica={replica} onClose={onClose} onError={onError} /> : null}
  </Sheet>;
}

function WaitAfterForm({ target, data, replica, onClose, onError }: {
  target: WaitAfter;
  data: BlockerData;
  replica: TaskdoReplica;
  onClose: () => void;
  onError: (message: string) => void;
}) {
  const { project, completed } = target;
  // The choices are fixed when the sheet opens, so the list does not jump while the user picks.
  const [choices] = useState(() => waitAfterChoices(data, completed));
  const [text, setText] = useState("");
  const [existing, setExisting] = useState<{ id: string; text: string } | null>(null);
  const [selected, setSelected] = useState(() => new Set(choices.preselected));
  const [nextTask, setNextTask] = useState("");
  const hasTasks = choices.tasks.length > 0;
  const ready = (text.trim() !== "" || existing != null) && (hasTasks ? selected.size > 0 : nextTask.trim() !== "");
  const toggle = (id: string) => setSelected((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
  const save = () => {
    if (!ready) return;
    onClose();
    void waitForWithUndo({
      replica,
      onError,
      target: existing ? { conditionId: existing.id } : { text: text.trim() },
      taskIds: hasTasks ? choices.tasks.filter((task) => selected.has(task.id)).map((task) => task.id) : [],
      newTask: hasTasks ? undefined : { text: nextTask.trim(), projectId: project.id },
    });
  };

  return <form className="flex flex-col gap-3" onSubmit={(event) => { event.preventDefault(); save(); }}>
    <div className="flex items-center gap-2">
      <span aria-hidden>{WAITING_GLYPH}</span>
      <Input value={existing?.text ?? text} readOnly={existing != null} autoFocus autoComplete="off"
        placeholder="Waiting for…" aria-label="Waiting for" className="h-11" onChange={(event) => setText(event.target.value)} />
      {existing ? <Button type="button" variant="ghost" size="sm" onClick={() => { setExisting(null); setText(""); }}>Change</Button> : null}
    </div>
    {existing == null && text.trim() === "" && choices.reusable.length ? <div className="flex flex-col">
      <p className="px-1 pb-1 text-xs font-semibold text-muted-foreground">Or one you already wait for</p>
      {choices.reusable.map((condition) => <button key={condition.id} type="button" aria-label={`Reuse ${condition.text}`}
        className="flex min-h-11 items-center gap-3 rounded-md px-2 text-left text-sm hover:bg-muted/60"
        onClick={() => setExisting({ id: condition.id, text: condition.text })}>
        <span aria-hidden>{WAITING_GLYPH}</span>{condition.text}
      </button>)}
    </div> : null}
    {hasTasks ? <fieldset className="flex flex-col">
      <legend className="px-1 pb-1 text-xs font-semibold text-muted-foreground">Which tasks wait for it?</legend>
      {choices.tasks.map((task) => {
        const reason = isBlocked(task, data) ? blockerLabel(openBlockers(task, data)[0], data, project.id) : null;
        return <label key={task.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 hover:bg-muted/60">
          <input type="checkbox" checked={selected.has(task.id)} onChange={() => toggle(task.id)} className="size-4" />
          <span className="min-w-0 flex-1 text-sm">{task.text}
            {reason ? <span className="block truncate text-xs text-muted-foreground">{reason}</span> : null}</span>
        </label>;
      })}
    </fieldset> : <div className="flex flex-col gap-2">
      <p className="text-xs font-semibold text-muted-foreground">This Project has no open tasks</p>
      <p className="text-sm text-muted-foreground">Add the task that this wait holds back, so the Project knows its next step.</p>
      <Input value={nextTask} onChange={(event) => setNextTask(event.target.value)} placeholder="Next task" aria-label="Next task" className="h-11" />
    </div>}
    <div className="flex justify-end gap-2">
      <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
      <Button type="submit" disabled={!ready}>Save</Button>
    </div>
  </form>;
}
