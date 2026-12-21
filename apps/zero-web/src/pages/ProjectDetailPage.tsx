import { taskProjectId, taskRecurrenceLabel } from "@zero/agent-core";
import { TaskRecurrence } from "@/components/task-recurrence";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router";
import { useLiveQuery } from "@tanstack/react-db";
import { isNull } from "@tanstack/db";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { ErrorText } from "@/components/ConnectionStatus";
import { WAITING_GLYPH } from "@/components/blocker-sheet";
import { useTaskEditor } from "@/components/task-editor";
import { reportTodoError } from "@/lib/todo-feedback";
import { useTodoAdd, type TodoAddKind } from "@/components/todo-composer";
import { useReleaseFlash } from "@/lib/release-flash";
import { useLocalDay } from "@/lib/local-day";
import { EmojiGrid } from "@/components/icon-picker";
import { ProjectDescription } from "@/components/project-description";
import {
  blockerIndex,
  isBasisStale,
  compareByOrder,
  conditionHolds,
  isBlocked,
  markReleased,
  messageOf,
  orderKeyBetween,
  projectStatusContext,
  releaseFor,
  resolveWithUndo,
  scheduleLabel,
  shorten,
  taskBlockedCaption,
  undoableAction,
  type BlockerData,
  type ProjectEditFields,
  type Project,
  type ProjectState,
  type Task,
  type TaskdoReplica,
  type TodoTasks,
} from "@zero/agent-core";
import {
  requestIconSuggestions,
  useIconSuggestions,
} from "@/lib/icon-suggestions";
import { useTodoData } from "@/lib/todo-data";
import { cn } from "@/lib/utils";

// A project opens its OWN screen (route /projects/:id), not a bottom sheet: it
// is a place you work, not a transient sheet. Identity, status, description,
// the Waiting conditions that hold its Tasks, and Tasks are sibling regions in
// that order. Blocked Tasks stay in manual order, dimmed. See docs/entities/project.md.
export function ProjectDetailPage() {
  const { replica } = useTodoData();
  return (
    <div className="min-h-screen bg-background">
      <main className="container mx-auto px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
        <div className="mx-auto w-full max-w-2xl">
          {replica ? (
            <ProjectDetailReady replica={replica} />
          ) : (
            <div className="min-h-24" />
          )}
        </div>
      </main>
    </div>
  );
}

function ProjectDetailReady({ replica }: { replica: TaskdoReplica }) {
  const { projects: api, tasks: tasksApi, waits: waitsApi } = replica;
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  const { data: projects, isLoading } = useLiveQuery((q) =>
    q.from({ p: api.collection }).orderBy(({ p }) => p.createdAt, "asc"),
  );
  const { data: openTasks } = useLiveQuery((q) =>
    q.from({ t: tasksApi.collection }).where(({ t }) => isNull(t.completedAt)),
  );
  const { data: conditions } = useLiveQuery((q) =>
    q.from({ w: waitsApi.collection }),
  );

  const list = useMemo(() => projects ?? [], [projects]);
  const tasks = useMemo(() => openTasks ?? [], [openTasks]);
  const conds = useMemo(() => conditions ?? [], [conditions]);
  const data = useMemo<BlockerData>(() => ({ tasks, projects: list, conditions: conds }), [tasks, list, conds]);
  const project = list.find((p) => p.id === id) ?? null;
  const today = useLocalDay();

  const commitEdit = useCallback(
    (pid: string, fields: ProjectEditFields) => {
      setError(null);
      const tx = api.edit(pid, fields);
      tx.when("settled").catch((e) => setError(messageOf(e)));
    },
    [api],
  );

  const commitState = useCallback(
    (pid: string, state: ProjectState) => {
      setError(null);
      const tx = api.setState(pid, state);
      void tx.when("settled")
        .catch((e) => setError(messageOf(e)));
    },
    [api],
  );

  const completeProject = useCallback(
    (item: Project) => {
      const release = releaseFor(replica, { kind: "project-done", id: item.id }, today);
      undoableAction({
        message: "Project completed",
        description: release.line ?? `${item.icon} ${item.title}`,
        act: () => {
          const tx = api.setState(item.id, "done");
          markReleased(release.ids);
          return tx;
        },
        undo: () => {
          const tx = api.reopen(item);
          return tx;
        },
        onError: setError,
      });
    },
    [api, replica, today],
  );

  // Delete happens immediately (it is already behind the overflow menu — a
  // deliberate act), then we return to the list. The write lives on the shared
  // replica, so it persists even as this screen unmounts. The canonical model
  // deletes the project's tasks in the same local write.
  const commitDelete = useCallback(
    (pid: string) => {
      setError(null);
      const tx = api.remove(pid);
      tx.when("settled")
        .catch((e) => { setError(messageOf(e)); reportTodoError(e); });
      void navigate("/projects");
    },
    [api, navigate],
  );

  const detail = useTaskEditor({ replica, projects: list, tasks, conditions: conds, currentProjectId: id, onError: setError });
  const add = useTodoAdd({ replica, projectId: id, initialKind: "task" });

  // The project isn't in the loaded set: a bad or deleted id. Once the
  // collection has loaded (not just an empty pre-hydration snapshot), redirect
  // back to the list.
  if (!project) {
    if (isLoading) return <div className="min-h-24" />;
    return <Navigate to="/projects" replace />;
  }

  const status = projectStatusContext(project, data);

  return (
    <div className="space-y-6">
      <Button
        variant="ghost"
        size="sm"
        className="-ml-2 text-muted-foreground"
        onClick={() => void navigate("/projects")}
      >
        ← Projects
      </Button>

      {error && <ErrorText>{error}</ErrorText>}

      <ProjectHeader
        key={`header-${project.id}`}
        project={project}
        statusLabel={status.label}
        onEdit={commitEdit}
        description={
          <ProjectDescription
            key={`description-${project.id}`}
            value={project.description}
            onCommit={(description) => commitEdit(project.id, { description })}
          />
        }
        onState={(state) => {
          if (state === "done") {
            completeProject(project);
            void navigate("/projects");
          } else {
            commitState(project.id, state);
          }
        }}
        onDelete={() => commitDelete(project.id)}
      />

      <ProjectAddMenu project={project} onOpen={add.open} />

      <ProjectWaitingOn
        project={project}
        data={data}
        onResolve={(conditionId) => void resolveWithUndo({ replica, today, onError: setError, conditionId })}
      />

      <div className="pt-4">
        <ProjectTasks
          api={tasksApi}
          data={data}
          projectId={project.id}
          onComplete={detail.complete}
          onOpen={detail.open}
          onAdd={() => add.open("task")}
          onError={setError}
        />
      </div>
      {detail.editor}
      {add.composer}
    </div>
  );
}

// The AI icon suggestions, shown above the manual picker inside the
// icon popover. The row only mounts when the popover opens, so its mount effect
// fetches on open; an earlier answer for this device shows instantly.
// A failed or empty result degrades to the manual picker below with no blocking.
function SuggestedIconRow({
  project,
  onPick,
}: {
  project: Project;
  onPick: (emoji: string) => void;
}) {
  const basis = useMemo(
    () => ({ title: project.title, description: project.description }),
    [project.title, project.description],
  );
  const cached = useIconSuggestions(project.id);

  // Fetch-on-open: no-ops when an entry already exists.
  useEffect(() => {
    void requestIconSuggestions(project.id, basis);
  }, [project.id, basis]);

  const refresh = () => {
    void requestIconSuggestions(project.id, basis, { force: true });
  };

  const status = cached?.status;
  const icons = cached?.icons ?? [];
  const stale = !!cached && status === "ready" && isBasisStale(cached.basis, basis);
  const loading = !cached || status === "loading";

  const RefreshButton = (
    <button
      type="button"
      aria-label="Refresh suggested icons"
      onClick={refresh}
      className={cn(
        "shrink-0 rounded-md px-1.5 py-1 text-sm transition-colors hover:bg-accent",
        stale ? "text-foreground" : "text-muted-foreground",
      )}
    >
      ↻
    </button>
  );

  return (
    <div role="group" aria-label="Suggested icons" className="flex min-h-9 items-center gap-1 border-b px-2 py-1.5">
      {loading ? (
        <span className="text-sm text-muted-foreground">
          Loading suggested icons…
        </span>
      ) : icons.length > 0 ? (
        <>
          <div className="flex flex-wrap items-center gap-0.5">
            {icons.map((emoji) => (
              <button
                key={emoji}
                type="button"
                aria-label={`Use suggested icon ${emoji}`}
                onClick={() => onPick(emoji)}
                className="flex size-8 items-center justify-center rounded-md text-lg hover:bg-accent"
              >
                {emoji}
              </button>
            ))}
          </div>
          <div className="ml-auto">{RefreshButton}</div>
        </>
      ) : (
        <>
          <span className="text-sm text-muted-foreground">
            Couldn&apos;t load suggestions
          </span>
          <div className="ml-auto">{RefreshButton}</div>
        </>
      )}
    </div>
  );
}

// The identity header: a de-emphasized icon (tap to reveal the picker), the
// title as an editable heading (commit on blur / Enter), the derived-status
// pill, and an overflow menu holding the occasional status moves + delete.
function ProjectHeader({
  project,
  statusLabel,
  onEdit,
  description,
  onState,
  onDelete,
}: {
  project: Project;
  statusLabel: string;
  onEdit: (id: string, fields: ProjectEditFields) => void;
  description: React.ReactNode;
  onState: (state: ProjectState) => void;
  onDelete: () => void;
}) {
  // Seeded from the project once; keyed by project id at the call site, so a
  // different project remounts this with fresh state instead of a reseed effect.
  const [title, setTitle] = useState(project.title);
  const [pickingIcon, setPickingIcon] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const { authenticatedFeatures = true } = useTodoData();

  const commitTitle = () => {
    const trimmed = title.trim();
    if (trimmed === "" || trimmed === project.title) {
      setTitle(project.title);
      return;
    }
    onEdit(project.id, { title: trimmed });
  };

  // Apply an icon (from a suggestion chip or the manual picker) and close the
  // popover. A no-op edit is skipped so an unchanged pick does not churn.
  const applyIcon = (emoji: string) => {
    if (emoji !== project.icon) onEdit(project.id, { icon: emoji });
    setPickingIcon(false);
  };

  return (
    <>
    <div className="space-y-3">
      <div className="flex items-start gap-3">
        <Popover open={pickingIcon} onOpenChange={setPickingIcon}>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label="Change icon"
              className="shrink-0 rounded-lg px-1 text-3xl leading-none transition-colors hover:bg-accent"
            >
              {project.icon}
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-fit p-0">
            {/* AI suggestions sit above the full manual picker: an
                additive shortcut, never a replacement. */}
            {authenticatedFeatures ? <SuggestedIconRow project={project} onPick={applyIcon} /> : null}
            <EmojiGrid onPick={applyIcon} />
          </PopoverContent>
        </Popover>
        <input
          value={title}
          aria-label="Project title"
          onChange={(e) => setTitle(e.target.value)}
          onBlur={commitTitle}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.currentTarget.blur();
            }
          }}
          className="min-w-0 flex-1 border-0 bg-transparent p-0 text-2xl font-bold tracking-tight outline-none focus-visible:ring-0"
        />
        <div className="flex shrink-0 items-center gap-2 pt-1">
          <OverflowMenu>
            {project.state === "backlog" ? (
              <MenuItem onSelect={() => onState("in-play")}>Move out of backlog</MenuItem>
            ) : (
              <MenuItem onSelect={() => onState("backlog")}>
                Move to backlog
              </MenuItem>
            )}
            <MenuItem onSelect={() => onState("done")}>Mark done</MenuItem>
            <MenuItem destructive onSelect={() => setDeleting(true)}>
              Delete project
            </MenuItem>
          </OverflowMenu>
        </div>
      </div>
      <div><Button variant="outline" className="max-w-full" aria-label={`Project status: ${statusLabel}`} onClick={() => { commitTitle(); setStatusOpen(true); }}>
        <span className="truncate">{statusLabel}</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="m9 5 7 7-7 7" /></svg>
      </Button></div>
      {description}
    </div>
    <Sheet open={statusOpen} onClose={() => setStatusOpen(false)} title="Project status">
      <div className="flex flex-col gap-4">
        <p className="font-medium">{statusLabel}</p>
        <Button variant="outline" onClick={() => { setStatusOpen(false); onState(project.state === "backlog" ? "in-play" : "backlog"); }}>{project.state === "backlog" ? "Move out of backlog" : "Move to backlog"}</Button>
        <Button onClick={() => { setStatusOpen(false); onState("done"); }}>Mark done</Button>
      </div>
    </Sheet>
    <Sheet
      open={deleting}
      onClose={() => setDeleting(false)}
      title={`Delete “${project.title}”?`}
    >
      <div className="flex flex-col gap-6">
        <p className="text-sm text-muted-foreground">
          This permanently deletes the Project and all its Tasks, including
          completed Tasks. This cannot be undone.
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setDeleting(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              setDeleting(false);
              onDelete();
            }}
          >
            Delete
          </Button>
        </div>
      </div>
    </Sheet>
    </>
  );
}

// A small overflow ("⋯") disclosure: a toggle button revealing a menu, closed by
// Escape or an outside click. Built inline (the app ships no menu primitive) and
// kept minimal: a handful of rarely-used commands, off the main work path.
function OverflowMenu({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <div className="relative">
      <button
        type="button"
        aria-label="Project actions"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="rounded-md px-2 py-1 text-lg leading-none text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
      >
        ⋯
      </button>
      {open && (
        <>
          <button
            type="button"
            aria-hidden
            tabIndex={-1}
            className="fixed inset-0 z-40 cursor-default"
            onClick={() => setOpen(false)}
          />
          <div
            role="menu"
            className="absolute right-0 z-50 mt-1 min-w-44 overflow-hidden rounded-lg border bg-popover p-1 shadow-md"
            onClick={() => setOpen(false)}
          >
            {children}
          </div>
        </>
      )}
    </div>
  );
}

function MenuItem({
  children,
  onSelect,
  destructive,
}: {
  children: React.ReactNode;
  onSelect: () => void;
  destructive?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onSelect}
      className={cn(
        "block w-full rounded-md px-3 py-2 text-left text-sm transition-colors hover:bg-accent",
        destructive && "text-destructive hover:bg-destructive/10",
      )}
    >
      {children}
    </button>
  );
}

function ProjectTasks({
  api,
  data,
  projectId,
  onComplete,
  onOpen,
  onAdd,
  onError,
}: {
  api: TodoTasks;
  data: BlockerData;
  projectId: string;
  onComplete: (task: Task) => void;
  onOpen: (task: Task) => void;
  onAdd: () => void;
  onError: (message: string) => void;
}) {
  const { data: tasks } = useLiveQuery((q) =>
    q.from({ t: api.collection }).where(({ t }) => isNull(t.completedAt)),
  );
  const list = (tasks ?? [])
    .filter((t: Task) => taskProjectId(t) === projectId)
    .sort(compareByOrder);
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = list.findIndex((task) => task.id === active.id);
    const newIndex = list.findIndex((task) => task.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;
    const moved = arrayMove(list, oldIndex, newIndex);
    const position = moved.findIndex((task) => task.id === active.id);
    const prev = moved[position - 1]?.sortKey ?? null;
    const next = moved[position + 1]?.sortKey ?? null;
    const tx = api.reorder(String(active.id), orderKeyBetween(prev, next));
    tx.when("settled").catch((error) => onError(messageOf(error)));
  };

  if (list.length === 0) {
    return <section aria-label="Tasks" className="flex flex-col items-start gap-3 py-6">
      <p className="text-sm text-muted-foreground">No next step yet.</p>
      <Button variant="secondary" onClick={onAdd}>Add a task</Button>
    </section>;
  }

  return (
    <section className="flex flex-col gap-2" aria-labelledby="project-tasks-heading">
      <div className="flex min-h-12 items-center justify-between gap-3">
        <h2
          id="project-tasks-heading"
          className="text-sm font-semibold text-muted-foreground"
        >
          Tasks
        </h2>
        <Button variant="ghost" size="sm" aria-label="Add task" onClick={onAdd}>+</Button>
      </div>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={onDragEnd}
      >
        <SortableContext
          items={list.map((task) => task.id)}
          strategy={verticalListSortingStrategy}
        >
          <ul className="flex flex-col gap-2">
            {list.map((task) => (
              <ProjectTaskRow
                key={task.id}
                task={task}
                blockedCaption={isBlocked(task, data) ? taskBlockedCaption(task, data) : null}
                onComplete={() => onComplete(task)}
                onOpen={() => onOpen(task)}
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
    </section>
  );
}

function ProjectTaskRow({
  task,
  blockedCaption,
  onComplete,
  onOpen,
}: {
  task: Task;
  // Why the Task waits, or null when nothing blocks it.
  blockedCaption: string | null;
  onComplete: () => void;
  onOpen: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: task.id });
  const today = useLocalDay();
  const flashing = useReleaseFlash(task.id);
  const scheduled = task.showUpDate == null ? null : scheduleLabel(task.showUpDate, today);
  const dragStyle = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 1 : undefined,
    boxShadow: isDragging ? "0 8px 24px rgba(0,0,0,0.15)" : undefined,
  };

  return (
    <li
      ref={setNodeRef}
      style={dragStyle}
      className={cn("flex items-center gap-3 rounded-lg border bg-card px-3 py-2.5", flashing && "release-flash")}
    >
      <button
        type="button"
        aria-label={`Reorder "${task.text}"`}
        className="shrink-0 cursor-grab touch-none rounded-md px-1 text-muted-foreground/40 transition-colors hover:text-muted-foreground focus-visible:text-muted-foreground active:cursor-grabbing"
        {...attributes}
        {...listeners}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 16 16"
          fill="currentColor"
          aria-hidden="true"
        >
          <circle cx="5" cy="4" r="1.4" />
          <circle cx="11" cy="4" r="1.4" />
          <circle cx="5" cy="8" r="1.4" />
          <circle cx="11" cy="8" r="1.4" />
          <circle cx="5" cy="12" r="1.4" />
          <circle cx="11" cy="12" r="1.4" />
        </svg>
      </button>
      <button
        type="button"
        aria-label={`Complete "${task.text}"`}
        className={cn(
          "size-5 shrink-0 rounded-full border-2 transition-colors hover:border-primary hover:bg-primary/10",
          blockedCaption ? "border-dashed border-muted-foreground/40" : "border-muted-foreground/50",
        )}
        onClick={onComplete}
      />
      <button type="button" className="min-w-0 flex-1 break-words text-left text-sm"
        aria-label={blockedCaption
          ? `Edit "${task.text}", blocked, ${blockedCaption}`
          : [`Edit "${task.text}"`, scheduled && `scheduled ${scheduled}`, taskRecurrenceLabel(task)].filter(Boolean).join(", ")}
        onClick={onOpen}>
        <span className={blockedCaption ? "text-muted-foreground" : undefined}>{task.text}</span>
        {blockedCaption
          ? <span className="block truncate text-xs text-muted-foreground">{blockedCaption}</span>
          : scheduled ? <span className="block text-xs text-muted-foreground">Scheduled · {scheduled}</span> : null}
        <TaskRecurrence task={task} />
      </button>
    </li>
  );
}

function ProjectAddMenu({ project, onOpen }: { project: Project; onOpen: (kind: TodoAddKind) => void }) {
  const [menuOpen, setMenuOpen] = useState(false);
  return <div className="flex justify-end"><Popover open={menuOpen} onOpenChange={setMenuOpen}>
    <PopoverTrigger asChild><Button aria-label={`Add to ${project.title}`}>+ Add</Button></PopoverTrigger>
    <PopoverContent align="end" className="flex w-56 flex-col gap-1 p-1">
      <p className="px-3 py-2 text-sm font-semibold">Add to {project.title}</p>
      {([["task", "Task"], ["project", "Project"]] as const).map(([kind, label]) => <Button key={kind} variant="ghost" onClick={() => { setMenuOpen(false); onOpen(kind); }}>{label}</Button>)}
    </PopoverContent>
  </Popover></div>;
}

// The open Waiting conditions that hold this Project's Tasks, each with
// Resolve and the Tasks elsewhere it also holds.
function ProjectWaitingOn({
  project,
  data,
  onResolve,
}: {
  project: Project;
  data: BlockerData;
  onResolve: (conditionId: string) => void;
}) {
  const index = blockerIndex(data);
  const projectOf = (task: Task) => (task.parent?.kind === "project" ? task.parent.projectId : null);
  const waits = data.conditions.flatMap((condition) => {
    const held = conditionHolds(condition.id, index);
    if (!held.some((task) => projectOf(task) === project.id)) return [];
    const also = held.filter((task) => projectOf(task) !== project.id).map((task) => {
      const icon = index.projects.get(projectOf(task) ?? "")?.icon;
      return `${icon ? `${icon} ` : ""}${shorten(task.text, 28)}`;
    });
    return [{ condition, also: also.length ? `Also holds ${also.join(", ")}` : null }];
  });
  if (!waits.length) return null;
  return (
    <section className="flex flex-col gap-2" aria-labelledby="waiting-heading">
      <h2 id="waiting-heading" className="text-sm font-semibold text-muted-foreground">Waiting on</h2>
      <ul className="divide-y rounded-xl bg-muted">
        {waits.map(({ condition, also }) => (
          <li key={condition.id} className="flex items-center gap-3 py-2 pl-3 pr-1 text-sm">
            <span aria-hidden>{WAITING_GLYPH}</span>
            <span className="min-w-0 flex-1">
              {condition.text}
              {also ? <span className="block text-xs text-muted-foreground">{also}</span> : null}
            </span>
            <Button variant="ghost" size="sm" aria-label={`Resolve condition: ${condition.text}`} onClick={() => onResolve(condition.id)}>
              Resolve
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
