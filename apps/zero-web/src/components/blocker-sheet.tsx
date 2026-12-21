import { useMemo, useState } from "react";
import {
  addBlockerWithFeedback,
  blockerSheet,
  removeBlockerWithUndo,
  resolveWithUndo,
  waitForNewWithFeedback,
  type BlockerData,
  type BlockerOption,
  type Task,
  type TaskBlocker,
  type TaskdoReplica,
} from "@zero/agent-core";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

export const WAITING_GLYPH = "⏳";
// Text presentation, so browsers do not draw it as an emoji.
export const AFTER_GLYPH = "↪\uFE0E";

const glyphOf = (blocker: TaskBlocker) => (blocker.kind === "waiting" ? WAITING_GLYPH : AFTER_GLYPH);

// "Waits for": what a Task waits for, and one search field to add a Task, a
// Project, an open Waiting condition, or a new one written in prose.
export function BlockerSheet({ open, task, data, replica, today, onClose, onError }: {
  open: boolean;
  task: Task | null;
  data: BlockerData;
  replica: TaskdoReplica;
  today: string;
  onClose: () => void;
  onError: (message: string) => void;
}) {
  return <Sheet open={open && task != null} onClose={onClose} title="Waits for">
    {task ? <BlockerPicker key={task.id} task={task} data={data} replica={replica} today={today} onError={onError} /> : null}
  </Sheet>;
}

function BlockerPicker({ task, data, replica, today, onError }: {
  task: Task;
  data: BlockerData;
  replica: TaskdoReplica;
  today: string;
  onError: (message: string) => void;
}) {
  const [query, setQuery] = useState("");
  const sheet = useMemo(() => blockerSheet(data, task, query), [data, task, query]);
  const feedback = { replica, today, onError };
  const add = (blocker: TaskBlocker) => {
    setQuery("");
    addBlockerWithFeedback({ ...feedback, task, blocker });
  };
  const create = () => {
    if (!sheet.create) return;
    const text = sheet.create.text;
    setQuery("");
    void waitForNewWithFeedback({ ...feedback, task, text });
  };

  return <div className="flex flex-col gap-2">
    <p className="text-sm text-muted-foreground">{task.text}</p>
    {sheet.current.length ? <ul aria-label="Waits for now" className="divide-y rounded-xl bg-muted">
      {sheet.current.map(({ blocker, label }) => <li key={label} className="flex items-center gap-2 py-1 pl-3 pr-1 text-sm">
        <span aria-hidden>{glyphOf(blocker)}</span>
        <span className="min-w-0 flex-1">{label}</span>
        {blocker.kind === "waiting" ? <Button type="button" variant="ghost" size="sm" aria-label={`Resolve ${label}`}
          onClick={() => void resolveWithUndo({ ...feedback, conditionId: blocker.conditionId })}>Resolve</Button> : null}
        <Button type="button" variant="ghost" size="sm" aria-label={`Remove ${label}`}
          onClick={() => removeBlockerWithUndo({ ...feedback, task, blocker })}>Remove</Button>
      </li>)}
    </ul> : null}
    {sheet.above ? <OptionButton glyph={AFTER_GLYPH} title="After the task above" caption={sheet.above.text} primary
      onClick={() => add({ kind: "task", taskId: sheet.above!.taskId })} /> : null}
    <Input value={query} onChange={(event) => setQuery(event.target.value)} autoFocus autoComplete="off"
      placeholder="Something to happen, or a task" aria-label="What it waits for" className="h-11"
      onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); create(); } }} />
    <div className="flex flex-col">
      {sheet.create ? <OptionButton glyph={WAITING_GLYPH} title={`Wait for “${sheet.create.text}”`}
        caption="Resolve it by hand when it happens" primary onClick={create} /> : null}
      {sheet.heading ? <p className="px-3 pt-3 pb-1 text-xs font-semibold text-muted-foreground">{sheet.heading}</p> : null}
      {sheet.options.map((option) => <BlockerOptionButton key={`${option.kind}:${option.title}`} option={option} onPick={add} />)}
      {sheet.hint ? <p className="px-3 py-3 text-sm text-muted-foreground">{sheet.hint}</p> : null}
    </div>
  </div>;
}

function BlockerOptionButton({ option, onPick }: { option: BlockerOption; onPick: (blocker: TaskBlocker) => void }) {
  return <OptionButton glyph={option.kind === "waiting" ? WAITING_GLYPH : AFTER_GLYPH} title={option.title}
    caption={option.refusal ?? option.caption} disabled={option.refusal != null} onClick={() => onPick(option.blocker)} />;
}

function OptionButton({ glyph, title, caption, primary = false, disabled = false, onClick }: {
  glyph: string;
  title: string;
  caption?: string | null;
  primary?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return <button type="button" disabled={disabled} onClick={onClick}
    className="flex min-h-12 w-full items-center gap-3 rounded-md px-3 py-2 text-left hover:bg-muted/60 disabled:cursor-default disabled:opacity-45 disabled:hover:bg-transparent">
    <span aria-hidden className="w-5 text-center">{glyph}</span>
    <span className="min-w-0 flex-1">
      <span className={cn("block text-sm", primary && "font-semibold")}>{title}</span>
      {caption ? <span className="block truncate text-xs text-muted-foreground">{caption}</span> : null}
    </span>
  </button>;
}
