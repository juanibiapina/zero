import { useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { isNull, type Transaction } from "@tanstack/db";
import { useLiveQuery } from "@tanstack/react-db";
import { projectTasks, shorten, showsOnHome, TaskDraft, toast, type ProjectSelection, type TaskdoReplica } from "@zero/agent-core";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { EmojiGrid, IconStrip } from "@/components/icon-picker";
import { AFTER_GLYPH } from "@/components/blocker-sheet";
import { TaskFields } from "@/components/task-fields";
import { reportTodoError } from "@/lib/todo-feedback";
import { useLocalDay } from "@/lib/local-day";
import { useTodoData } from "@/lib/todo-data";
import { useNewProjectIcon } from "@/lib/new-project-icon";
import { useProjectSuggestion } from "@/lib/project-suggestion";

export type TodoAddKind = "task" | "project" | "shopping";
const LABELS: Record<TodoAddKind, string> = { task: "Task", project: "Project", shopping: "Shopping" };

export function TodoComposer({ replica, home = false, projectId: contextProjectId = null, initialKind = "task", kinds: kindsOverride, onCreated, onDraftChange, onChained }: {
  replica: TaskdoReplica;
  home?: boolean;
  projectId?: string | null;
  initialKind?: TodoAddKind;
  kinds?: TodoAddKind[];
  onCreated?: () => void;
  onDraftChange?: (hasDraft: boolean) => void;
  // "Then" added a Task and kept the composer open for the next one.
  onChained?: () => void;
}) {
  const { authenticatedFeatures = true, saveLocal } = useTodoData();
  const navigate = useNavigate();
  const today = useLocalDay();
  const [kind, setKind] = useState(initialKind);
  const [draft, setDraft] = useState(() => TaskDraft.create());
  const text = draft.text;
  const [pending, setPending] = useState(false);
  const [pickingIcon, setPickingIcon] = useState(false);
  const [retryAddition, setRetryAddition] = useState<(() => Promise<void>) | null>(null);
  // "Then": in a Project, each added Task waits for the one added before it, or
  // for the Project's last open Task. The composer stays open and lists them.
  const [then, setThen] = useState(false);
  const [added, setAdded] = useState<{ id: string; text: string; chained: boolean }[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const saveErrorToast = useRef<string | null>(null);
  const { data: projects = [] } = useLiveQuery((q) => q.from({ p: replica.projects.collection }));
  const { data: tasks = [] } = useLiveQuery((q) => q.from({ t: replica.tasks.collection }).where(({ t }) => isNull(t.completedAt)));
  const { data: conditions = [] } = useLiveQuery((q) => q.from({ w: replica.waits.collection }));
  const draftView = useMemo(() => draft.view(today), [draft, today]);
  const recurrence = draftView.recurrence;
  const effectiveDate = draftView.date;
  const effectiveText = kind === "task" ? draftView.title : text.trim();
  const contextSelection: ProjectSelection = contextProjectId ? { projectId: contextProjectId, source: "context" } : { projectId: null, source: "none" };
  const projectChoice = useProjectSuggestion({
    initial: contextSelection,
    title: kind === "task" ? draftView.title : "",
    projects,
    tasks,
    enabled: authenticatedFeatures && kind === "task" && contextProjectId == null,
  });
  const projectIcon = useNewProjectIcon({ title: kind === "project" ? text : "", enabled: authenticatedFeatures && kind === "project" });
  const projectId = projectChoice.selection.projectId;
  const data = useMemo(() => ({ tasks, projects, conditions }), [tasks, projects, conditions]);
  const kinds: TodoAddKind[] = kindsOverride ?? (contextProjectId ? ["task", "project"] : ["task", "project", "shopping"]);
  const placeholder = kind === "project" ? "Name an outcome" : kind === "shopping" ? "Add to shopping list" : "Add a task";
  const thenPrevious = added.at(-1) ?? (contextProjectId ? projectTasks(contextProjectId, data).at(-1) ?? null : null);
  const reset = () => {
    setDraft(TaskDraft.create()); projectChoice.reset(contextSelection); projectIcon.reset(); onDraftChange?.(false);
  };

  const finish = () => {
    if (saveErrorToast.current) toast.dismiss(saveErrorToast.current);
    saveErrorToast.current = null;
    reset(); setRetryAddition(null); onCreated?.(); input.current?.focus();
  };
  const persist = async (tx: Transaction, onSaved = () => {}) => {
    try { await tx.when("settled"); }
    catch (error) {
      const id = String(tx.mutations[0]?.key);
      const snapshot = replica.snapshot();
      if ([...snapshot.tasks, ...snapshot.projects, ...snapshot.conditions].some((row) => row.id === id)) {
        onDraftChange?.(true);
        setRetryAddition(() => async () => {
          if (!saveLocal) throw new Error("Local save retry is unavailable.");
          await saveLocal(); onSaved(); finish();
        });
      }
      throw error;
    }
    onSaved();
  };
  const add = async () => {
    if (pending) return;
    const title = (kind === "task" ? effectiveText : text).trim();
    if (!retryAddition && !title) return;
    setPending(true);
    try {
      if (retryAddition) { await retryAddition(); return; }
      if (kind === "shopping") {
        await replica.shopping.add(title);
        if (!kinds.every((value) => value === "shopping")) {
          toast("Added to shopping list", { description: title, action: { label: "View", onPress: () => void navigate("/shopping") } });
        }
      } else if (kind === "project") {
        const tx = replica.projects.add(title, projectIcon.choice.icon);
        const id = String(tx.mutations[0]?.key);
        await persist(tx, () => {
          if (initialKind === "project" && !contextProjectId) void navigate(`/projects/${id}`);
          else toast("Project created", { description: title, action: { label: "View", onPress: () => void navigate(`/projects/${id}`) } });
        });
      } else {
        const chained = then && contextProjectId != null && projectId === contextProjectId;
        const blockers = chained && thenPrevious ? [{ kind: "task" as const, taskId: thenPrevious.id }] : [];
        const tx = replica.tasks.add(title, effectiveDate, projectId, recurrence, blockers);
        if (chained) {
          const id = String(tx.mutations[0]?.key);
          await persist(tx);
          setAdded((current) => [...current, { id, text: title, chained: blockers.length > 0 }]);
          onChained?.();
          reset();
          input.current?.focus();
          return;
        }
        await persist(tx, () => {
          const landsOnHome = showsOnHome({ showUpDate: effectiveDate, completedAt: null, parent: projectId ? { kind: "project", projectId } : null, blockers }, data, today);
          if (projectId && projectId !== contextProjectId && !(home && landsOnHome)) {
            const project = projects.find((item) => item.id === projectId);
            const future = effectiveDate != null && effectiveDate > today;
            toast("Filed to project", { description: future ? "Upcoming" : project ? `${project.icon} ${project.title}` : undefined,
              action: { label: "View", onPress: () => void navigate(future ? "/upcoming" : `/projects/${projectId}`) } });
          }
        });
      }
      finish();
    } catch (error) {
      if (saveErrorToast.current) toast.dismiss(saveErrorToast.current);
      saveErrorToast.current = reportTodoError(error);
    } finally { setPending(false); }
  };

  return <form className="flex flex-col gap-3" onSubmit={(event) => { event.preventDefault(); void add(); }}>
    <fieldset disabled={pending || retryAddition !== null} className="flex flex-col gap-3">
      <legend className="sr-only">What to add</legend>
      {kinds.length > 1 ? <div role="radiogroup" aria-label="What to add" className="flex flex-wrap gap-2">
        {kinds.map((value) => <label key={value} className="flex min-h-10 cursor-pointer items-center gap-1.5 rounded-md px-2 text-sm focus-within:ring-2 focus-within:ring-ring">
          <input type="radio" name="add-kind" checked={kind === value} onChange={() => setKind(value)} />{LABELS[value]}
        </label>)}
      </div> : null}
        <TaskFields compact draft={draftView}
          inputProps={{ ref: input, autoFocus: true, placeholder, "aria-label": placeholder }}
          onChangeText={(next) => { setDraft((current) => current.change(next)); onDraftChange?.(next.trim() !== ""); }}
          onDismissRange={(range) => setDraft((current) => current.dismiss(range))}
          trailing={<Button type="submit" disabled={pending || (kind === "task" ? draftView.commit.kind !== "ready" : !effectiveText.trim())}>{pending ? "Saving…" : "Add"}</Button>}
          dateField={kind === "task" ? { onPick: (next) => setDraft((current) => current.pickCreationDate(next, today)) } : undefined}
          projectField={kind === "task" ? { projects, tasks, conditions, projectId, loading: projectChoice.loading, onClear: () => projectChoice.pick(null), onPick: projectChoice.pick } : undefined}
          leading={kind === "project" ? <Popover open={pickingIcon} onOpenChange={setPickingIcon}>
            <PopoverTrigger asChild>
              <button type="button" aria-label={`Change icon, ${projectIcon.choice.icon}`}
                className="flex size-9 shrink-0 items-center justify-center rounded-md text-xl hover:bg-accent">{projectIcon.choice.icon}</button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-fit p-0" onCloseAutoFocus={(event) => { event.preventDefault(); input.current?.focus(); }}>
              {projectIcon.choice.icons.length > 0 ? <div className="border-b px-2 py-1"><IconStrip icons={projectIcon.choice.icons} chosen={projectIcon.choice.icon} onPick={(emoji) => { projectIcon.pick(emoji); setPickingIcon(false); }} /></div> : null}
              <EmojiGrid onPick={(emoji) => { projectIcon.pick(emoji); setPickingIcon(false); }} />
            </PopoverContent>
          </Popover> : undefined}
        />
        {kind === "project" && authenticatedFeatures ? <IconStrip icons={projectIcon.choice.icons} chosen={projectIcon.choice.icon} onPick={projectIcon.pick} /> : null}
        {kind === "task" && contextProjectId ? <div className="flex flex-col gap-1">
          <button type="button" role="switch" aria-checked={then} aria-label="Then: each new task waits for the one before"
            onClick={() => { setThen((current) => !current); input.current?.focus(); }}
            className={then
              ? "flex min-h-10 items-center gap-2 self-start rounded-md bg-muted px-3 text-sm font-medium"
              : "flex min-h-10 items-center gap-2 self-start rounded-md border px-3 text-sm text-muted-foreground"}>
            <span aria-hidden className={then ? "relative h-4 w-7 rounded-full bg-primary" : "relative h-4 w-7 rounded-full bg-muted-foreground/40"}>
              <span className={then ? "absolute top-0.5 right-0.5 size-3 rounded-full bg-background" : "absolute top-0.5 left-0.5 size-3 rounded-full bg-background"} />
            </span>
            {then && thenPrevious ? `Then · after “${shorten(thenPrevious.text, 26)}”` : "Then"}
          </button>
          {added.length ? <ul aria-label="Added" className="flex flex-col gap-0.5 text-sm text-muted-foreground">
            {added.map((item) => <li key={item.id}><span aria-hidden>{item.chained ? AFTER_GLYPH : "✓"}</span> {item.text}</li>)}
          </ul> : null}
        </div> : null}
    </fieldset>
    {retryAddition ? <div className="flex flex-col gap-2"><p role="alert" className="text-sm text-destructive">Your addition is still in memory. Save it again before continuing.</p><Button type="submit" disabled={pending}>{pending ? "Saving…" : "Try saving again"}</Button></div> : null}
  </form>;
}

export function useTodoAdd({ replica, projectId, initialKind = "project" }: { replica: TaskdoReplica; projectId?: string; initialKind?: TodoAddKind }) {
  const [kind, setKind] = useState<TodoAddKind | null>(null);
  const [hasDraft, setHasDraft] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  // Once "Then" has added Tasks, closing finishes the session instead of cancelling it.
  const [chained, setChained] = useState(false);
  const close = () => { if (hasDraft) setConfirmDiscard(true); else setKind(null); };
  const discard = () => { setKind(null); setHasDraft(false); setConfirmDiscard(false); };
  return {
    open: (value: TodoAddKind = initialKind) => { setChained(false); setKind(value); },
    composer: <>
      <Sheet open={kind != null} onClose={close} title={kind ? `Add ${LABELS[kind].toLowerCase()}` : "Add"}>
        {kind ? <TodoComposer key={`${projectId}-${kind}`} replica={replica} projectId={projectId} initialKind={kind} onDraftChange={setHasDraft} onCreated={discard} onChained={() => setChained(true)} /> : null}
        <div className="mt-4 flex justify-end"><Button variant="ghost" onClick={close}>{chained ? "Done" : "Cancel"}</Button></div>
      </Sheet>
      <Sheet open={confirmDiscard} onClose={() => setConfirmDiscard(false)} title="Discard draft?">
        <p>Your draft will be cleared.</p>
        <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={() => setConfirmDiscard(false)}>Keep editing</Button><Button variant="destructive" onClick={discard}>Discard</Button></div>
      </Sheet>
    </>,
  };
}
