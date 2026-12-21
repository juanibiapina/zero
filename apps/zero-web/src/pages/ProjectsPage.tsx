import { useCallback, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { useLiveQuery } from "@tanstack/react-db";
import { isNull } from "@tanstack/db";
import { AFTER_GLYPH, WAITING_GLYPH } from "@/components/blocker-sheet";
import { TodoComposer } from "@/components/todo-composer";
import {
  LOADING_TEXT_DELAY_MS,
  projectStatusSections,
  listView,
  PROJECT_DISPLAY_STATUS_LABELS,
  projectStatusContext,
  type Project,
  type ProjectStatusContext,
  type ProjectDisplayStatus,
  type TaskdoReplica,
} from "@zero/agent-core";
import { useTodoData } from "@/lib/todo-data";
import { useDelayed } from "@/lib/screen-hooks";
import { cn } from "@/lib/utils";

// Projects is a status-grouped list of outcome-oriented containers. The add
// field creates a Project by name; tapping a row navigates to that project's own
// screen (/projects/:id — a destination, not a bottom sheet; see
// docs/entities/project.md). Done and delete are still deferred
// behind an inline ~5s Undo here on the list, whether triggered here or handed
// back from the detail screen via navigation state.
export function ProjectsPage() {
  return (
    <div className="min-h-screen bg-background">
      <main className="container mx-auto px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
        <div className="mx-auto w-full max-w-2xl space-y-6">
          <h1 className="text-2xl font-bold tracking-tight">Projects</h1>
          <ProjectsPanel />
        </div>
      </main>
    </div>
  );
}

function ProjectsPanel() {
  const { replica } = useTodoData();
  return replica ? (
    <ProjectsReady replica={replica} />
  ) : (
    <div className="min-h-24" />
  );
}

function ProjectsReady({ replica }: { replica: TaskdoReplica }) {
  const { projects: api, tasks: tasksApi, waits: waitsApi } = replica;
  const navigate = useNavigate();
  const { data: projects, isLoading } = useLiveQuery((q) =>
    q.from({ p: api.collection }).orderBy(({ p }) => p.createdAt, "asc"),
  );
  // A Project's status comes from whether its open Tasks are blocked.
  const { data: conditions } = useLiveQuery((q) =>
    q.from({ w: waitsApi.collection }),
  );
  const { data: openTasks } = useLiveQuery((q) =>
    q.from({ t: tasksApi.collection }).where(({ t }) => isNull(t.completedAt)),
  );

  const [collapseOverride, setCollapseOverride] = useState<Partial<Record<ProjectDisplayStatus, boolean>>>({});

  const list = useMemo(() => projects ?? [], [projects]);
  const data = useMemo(
    () => ({ projects: list, tasks: openTasks ?? [], conditions: conditions ?? [] }),
    [list, openTasks, conditions],
  );
  const sections = useMemo(
    () => projectStatusSections({ ...data, collapseOverride }),
    [data, collapseOverride],
  );
  const contextOf = useCallback((p: Project) => projectStatusContext(p, data), [data]);
  const view = listView({ count: sections.length, isLoading });
  const showLoadingText = useDelayed(view === "loading", LOADING_TEXT_DELAY_MS);

  return (
    <div className="space-y-6">
      <TodoComposer replica={replica} initialKind="project" />

      {view === "loading" ? (
        showLoadingText ? (
          <p className="text-sm text-muted-foreground">
            Loading your projects…
          </p>
        ) : (
          <div className="min-h-24" />
        )
      ) : view === "empty" ? (
        <p className="text-sm text-muted-foreground">
          No projects yet. Name your first outcome.
        </p>
      ) : (
        <div className="space-y-6">
          {sections.map((section) => (
            <ProjectSectionView
              key={section.status}
              status={section.status}
              projects={section.projects}
              collapsed={section.collapsed}
              onToggle={() => setCollapseOverride((prev) => ({ ...prev, [section.status]: !section.collapsed }))}
              contextOf={contextOf}
              onOpen={(p) => void navigate(`/projects/${p.id}`)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// Each section renders the shared fold decision; the page owns the user's
// temporary override so a new count can still change the default.
function ProjectSectionView({
  status,
  projects,
  collapsed,
  onToggle,
  contextOf,
  onOpen,
}: {
  status: ProjectDisplayStatus;
  projects: Project[];
  collapsed: boolean;
  onToggle: () => void;
  contextOf: (p: Project) => ProjectStatusContext;
  onOpen: (p: Project) => void;
}) {
  return (
    <section className="space-y-3">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={!collapsed}
        className="flex w-full items-center gap-2 text-sm font-semibold text-muted-foreground"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className={cn("size-4 transition-transform", collapsed && "-rotate-90")}
          aria-hidden
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
        <span>{PROJECT_DISPLAY_STATUS_LABELS[status]}</span>
        <span className="text-muted-foreground/70">· {projects.length}</span>
      </button>
      {!collapsed && (
        <ul className="space-y-3">
          {projects.map((item) => {
            const context = contextOf(item);
            const glyph = context.reasonKind === "waiting" ? WAITING_GLYPH : context.reasonKind === "after" ? AFTER_GLYPH : null;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => onOpen(item)}
                  aria-label={`${item.title}, ${context.status === "waiting" ? "Waiting: " : ""}${context.rowLabel}`}
                  className="flex w-full items-center gap-3 rounded-xl border bg-card px-4 py-4 text-left hover:bg-muted/40"
                >
                  <span className="shrink-0 text-xl" aria-hidden>
                    {item.icon}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base">{item.title}</span>
                    <span className="block truncate text-sm text-muted-foreground">
                      {glyph ? `${glyph} ` : ""}{context.rowLabel}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
