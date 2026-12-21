import { useAuth } from '@clerk/expo';
import { isNull } from '@tanstack/db';
import { useLiveQuery } from '@tanstack/react-db';
import {
  projectParent,
  projectTasks,
  shorten,
  showsOnHome,
  ADD_MODE_PLACEHOLDER,
  defaultToastController,
  messageOf,
  TaskDraft,
  toast,
  type AddMode,
  type Project,
  type ProjectSelection,
  type TaskdoReplica,
} from '@zero/agent-core';
import { router } from 'expo-router';
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { Keyboard, Pressable, View } from 'react-native';

import { AFTER_GLYPH } from '@/components/blocker-sheet';
import { EmojiPickerSheet } from '@/components/emoji-picker-sheet';
import { ProjectPickerSheet, ScheduleSheet } from '@/components/task-detail';
import { AddModeSelector, TaskEditorSheet } from '@/components/task-editor-sheet';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Fab } from '@/components/ui/fab';
import { Text } from '@/components/ui/text';
import { useNewProjectIcon } from '@/lib/new-project-icon';
import { useProjectSuggestion } from '@/lib/project-suggestion';
import { useLocalDay } from '@/lib/local-day';
import { showTaskDestination } from '@/lib/task-feedback';
import { useTodoDataContext } from '@/lib/todo-data-context';

// The screen that mounts the + drawer. The surface decides whether the + shows
// and which modes it offers; opening with a Project offers the Project modes.
export type QuickAddSurface =
  | { kind: 'home' }
  | { kind: 'upcoming' }
  | { kind: 'recordings' }
  | { kind: 'projects' }
  | { kind: 'project'; project: Project | null }
  | { kind: 'night-routine' }
  | { kind: 'shopping-list' };

export type QuickAddController = {
  element: ReactNode;
  open: (mode?: AddMode, project?: Project) => void;
  handleBack: () => boolean;
  isOpen: boolean;
};

type Overlay = 'discard' | 'schedule' | 'project' | 'icon';

const PROJECT_MODES: AddMode[] = ['task', 'project'];

function modesFor(surface: QuickAddSurface['kind'], destination: Project | null): AddMode[] {
  if (surface === 'night-routine') return ['step'];
  if (surface === 'shopping-list') return ['shopping'];
  if (destination) return PROJECT_MODES;
  if (surface === 'home') return ['task', 'project', 'shopping'];
  return surface === 'projects' ? ['project', 'task'] : ['task', 'project'];
}

const NO_PROJECT: ProjectSelection = { projectId: null, source: 'none' };

const fixedProject = (projectId: string | null): ProjectSelection =>
  projectId ? { projectId, source: 'context' } : NO_PROJECT;

// The + button and add drawer for every todo screen: per-mode drafts, Task
// metadata, pickers, writes, discard confirmation, and Android Back order. A
// screen mounts one and renders `element` once. `onProjectCreated` replaces the
// default "Project created" toast, for a screen that navigates instead.
export function useQuickAdd({
  replica,
  surface,
  onError,
  onProjectCreated,
}: {
  replica: TaskdoReplica;
  surface: QuickAddSurface;
  onError: (message: string | null) => void;
  onProjectCreated?: (id: string) => void;
}): QuickAddController {
  const authenticatedFeatures = useTodoDataContext()?.signedIn ?? false;
  const { getToken } = useAuth();
  const { data: projectRows } = useLiveQuery(
    (q) => q.from({ p: replica.projects.collection }).orderBy(({ p }) => p.createdAt, 'asc'),
  );
  const { data: openTaskRows } = useLiveQuery(
    (q) => q.from({ t: replica.tasks.collection }).where(({ t }) => isNull(t.completedAt)),
  );
  const { data: conditionRows } = useLiveQuery(
    (q) => q.from({ w: replica.waits.collection }),
  );
  const projects = useMemo(() => projectRows ?? [], [projectRows]);
  const openTasks = useMemo(() => openTaskRows ?? [], [openTaskRows]);
  const conditions = useMemo(() => conditionRows ?? [], [conditionRows]);
  const data = useMemo(() => ({ tasks: openTasks, projects, conditions }), [openTasks, projects, conditions]);

  const surfaceProject = surface.kind === 'project' ? surface.project : null;
  const [destination, setDestination] = useState<Project | null>(null);
  const contextProject = destination
    ? (projects.find((project) => project.id === destination.id) ?? destination)
    : surfaceProject;
  const contextProjectId = contextProject?.id ?? null;
  const modes = modesFor(surface.kind, contextProject);
  const showFab = surface.kind !== 'upcoming' && surface.kind !== 'recordings'
    && (surface.kind !== 'project' || surfaceProject != null);

  const [taskDraft, setTaskDraft] = useState(() => TaskDraft.create());
  const [drafts, setDrafts] = useState<Record<Exclude<AddMode, 'task'>, string>>({
    project: '',
    step: '',
    shopping: '',
  });
  const [adding, setAdding] = useState(false);
  const [mode, setMode] = useState<AddMode>(modes[0] ?? 'task');
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  // "Then": in a Project, each added Task waits for the one added before it,
  // or for the Project's last open Task. The drawer stays open and lists them.
  const [then, setThen] = useState(false);
  const [added, setAdded] = useState<{ id: string; text: string; chained: boolean }[]>([]);
  const inputRef = useRef<{ focus: () => void }>(null);
  const ignoreNextKeyboardHide = useRef(false);
  const saving = useRef(false);

  const text = mode === 'task' ? taskDraft.text : drafts[mode];
  const hasDraft = [taskDraft.text, ...Object.values(drafts)].some((draft) => draft.trim() !== '');
  const today = useLocalDay();
  const taskView = useMemo(() => taskDraft.view(today), [taskDraft, today]);
  const effectiveDate = taskView.date;
  const effectiveRecurrence = taskView.recurrence;
  const projectChoice = useProjectSuggestion({
    getToken,
    initial: NO_PROJECT,
    title: adding && mode === 'task' ? taskView.title : '',
    projects,
    tasks: openTasks,
    enabled: authenticatedFeatures && adding && mode === 'task' && contextProject == null,
  });
  const addProjectId = projectChoice.selection.projectId;
  const lastAdded = added.at(-1);
  const thenPrevious = lastAdded
    ?? (contextProjectId ? (projectTasks(contextProjectId, data).at(-1) ?? null) : null);
  const resetProject = projectChoice.reset;
  const projectIcon = useNewProjectIcon({
    getToken,
    title: adding && mode === 'project' ? drafts.project : '',
    enabled: authenticatedFeatures && adding && mode === 'project',
  });
  const resetProjectIcon = projectIcon.reset;
  const setText = useCallback(
    (next: string) => {
      if (mode === 'task') setTaskDraft((current) => current.change(next));
      else setDrafts((current) => ({ ...current, [mode]: next }));
    },
    [mode],
  );

  // Closing keeps the current mode: swapping the focused field while the
  // keyboard hides would hand focus to another field and keep the keyboard up.
  // `open` sets the mode every time.
  const closeAdd = useCallback(() => {
    ignoreNextKeyboardHide.current = true;
    Keyboard.dismiss();
    setDrafts({ project: '', step: '', shopping: '' });
    setTaskDraft(TaskDraft.create());
    setThen(false);
    setAdded([]);
    setAdding(false);
    setOverlay(null);
    setDestination(null);
    resetProject(NO_PROJECT);
    resetProjectIcon();
  }, [resetProject, resetProjectIcon]);

  // Every add waits for the local write, then closes. A rejected write keeps
  // the drawer and its draft open and reports the error.
  const persistThen = useCallback(
    (persisted: Promise<unknown>, done: () => void) => {
      saving.current = true;
      persisted.then(
        () => {
          saving.current = false;
          done();
        },
        (error) => {
          saving.current = false;
          onError(messageOf(error));
        },
      );
    },
    [onError],
  );

  const open = useCallback(
    (requested?: AddMode, project?: Project) => {
      defaultToastController.dismiss();
      ignoreNextKeyboardHide.current = false;
      const target = project ?? surfaceProject;
      const available = modesFor(surface.kind, target);
      const initialMode =
        requested && available.includes(requested) ? requested : (available[0] ?? 'task');
      setDestination(project ?? null);
      setMode(initialMode);
      resetProject(fixedProject(target?.id ?? null));
      setAdding(true);
      setOverlay(null);
    },
    [surface.kind, surfaceProject, resetProject],
  );

  const selectMode = useCallback(
    (nextMode: AddMode) => {
      setMode(nextMode);
      if (nextMode === 'task' && contextProjectId) {
        resetProject(fixedProject(contextProjectId));
      }
    },
    [contextProjectId, resetProject],
  );

  const onAdd = useCallback(() => {
    if (saving.current) return;

    const trimmed = text.trim();
    if (!trimmed) {
      closeAdd();
      return;
    }
    onError(null);

    if (mode === 'step') {
      persistThen(replica.nightRoutine.addStep(trimmed), closeAdd);
      return;
    }

    if (mode === 'shopping') {
      persistThen(replica.shopping.add(trimmed), () => {
        closeAdd();
        if (surface.kind === 'shopping-list') return;
        toast('Added to shopping list', {
          description: trimmed,
          action: {
            label: 'View',
            onPress: () => router.navigate('/browse/shopping-list', { withAnchor: true }),
          },
        });
      });
      return;
    }

    if (mode === 'project') {
      const icon = projectIcon.choice.icon;
      const tx = replica.projects.add(trimmed, icon);
      const id = String(tx.mutations[0]?.key);
      persistThen(tx.when('settled'), () => {
        closeAdd();
        if (onProjectCreated) {
          onProjectCreated(id);
          return;
        }
        toast('Project created', {
          description: `${icon} ${trimmed}`,
          action: {
            label: 'View',
            onPress: () => router.navigate(`/projects/${id}`, { withAnchor: true }),
          },
        });
      });
      return;
    }

    const prepared = taskView.commit;
    if (prepared.kind !== 'ready') return;
    defaultToastController.dismiss();
    const chained = then && contextProjectId != null && addProjectId === contextProjectId;
    const previous = chained ? thenPrevious : null;
    const blockers = previous ? [{ kind: 'task' as const, taskId: previous.id }] : [];
    const tx = replica.tasks.add(prepared.text, effectiveDate, addProjectId, effectiveRecurrence, blockers);
    const id = String(tx.mutations[0]?.key);
    persistThen(tx.when('settled'), () => {
      if (chained) {
        setAdded((current) => [...current, { id, text: prepared.text, chained: blockers.length > 0 }]);
        setTaskDraft(TaskDraft.create());
        inputRef.current?.focus();
        return;
      }
      const landsOnHome = showsOnHome(
        { showUpDate: effectiveDate, completedAt: null, parent: addProjectId ? projectParent(addProjectId) : null, blockers },
        data,
        today,
      );
      if (addProjectId != null && addProjectId !== contextProjectId && !(surface.kind === 'home' && landsOnHome)) {
        showTaskDestination(
          { showUpDate: effectiveDate, projectId: addProjectId },
          projects,
        );
      }
      closeAdd();
    });
  }, [
    mode,
    text,
    closeAdd,
    onError,
    persistThen,
    replica,
    projectIcon.choice.icon,
    onProjectCreated,
    taskView,
    effectiveDate,
    addProjectId,
    effectiveRecurrence,
    contextProjectId,
    projects,
    data,
    then,
    thenPrevious,
    today,
    surface.kind,
  ]);

  const pickIcon = useCallback(
    (emoji: string) => {
      projectIcon.pick(emoji);
      setOverlay(null);
    },
    [projectIcon],
  );

  const requestClose = useCallback(() => {
    if (overlay === 'discard') {
      setOverlay(null);
    } else if (hasDraft) {
      setOverlay('discard');
    } else {
      closeAdd();
    }
  }, [overlay, hasDraft, closeAdd]);

  const handleKeyboardWillHide = useCallback(() => {
    if (ignoreNextKeyboardHide.current) {
      ignoreNextKeyboardHide.current = false;
      return;
    }
    if (!adding || overlay != null || saving.current) return;
    requestClose();
  }, [adding, overlay, requestClose]);

  const handleBack = useCallback(() => {
    if (overlay === 'discard') {
      setOverlay(null);
      return true;
    }
    if (overlay != null) return false;
    if (adding && hasDraft) {
      setOverlay('discard');
      return true;
    }
    if (adding) {
      closeAdd();
      return true;
    }
    return false;
  }, [overlay, adding, hasDraft, closeAdd]);

  const taskActionsVisible = mode === 'task';
  const thenAvailable = mode === 'task' && contextProject != null;
  const selectedProject = projects.find((project) => project.id === addProjectId) ?? null;
  const submitLabel =
    mode === 'project'
        ? 'Add project'
        : mode === 'step'
          ? 'Add step'
          : mode === 'shopping'
            ? 'Add to shopping list'
            : 'Add';

  const element = (
    <>
      <TaskEditorSheet
        open={adding}
        onClose={requestClose}
        dismissLabel="Dismiss quick add"
        draft={text}
        onChangeDraft={setText}
        highlights={mode === 'task' ? taskView.ranges : undefined}
        onDismissHighlight={(range) => setTaskDraft((current) => current.dismiss(range))}
        onSubmit={onAdd}
        placeholder={ADD_MODE_PLACEHOLDER[mode]}
        autoFocus
        inline
        onKeyboardWillHide={handleKeyboardWillHide}
        holdPosition={overlay === 'schedule' || overlay === 'project'}
        onOpen={showFab ? () => open() : undefined}
        collapsedFabLabel="Add"
        inputRef={inputRef}
        inputAccessibilityLabel="New item text"
        leading={
          mode === 'project' ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Change icon, ${projectIcon.choice.icon}`}
              hitSlop={8}
              onPress={() => setOverlay('icon')}
              className="h-9 w-9 items-center justify-center rounded-md"
            >
              <Text className="text-[22px]">{projectIcon.choice.icon}</Text>
            </Pressable>
          ) : undefined
        }
        secondaryContent={
          mode === 'project' && authenticatedFeatures ? (
            <IconStrip
              icons={projectIcon.choice.icons}
              chosen={projectIcon.choice.icon}
              onPick={projectIcon.pick}
            />
          ) : thenAvailable ? (
            <ThenToggle
              on={then}
              previous={thenPrevious?.text ?? null}
              added={added}
              onToggle={() => { setThen((current) => !current); inputRef.current?.focus(); }}
            />
          ) : undefined
        }
        modeSelector={
          modes.length > 1 ? (
            <AddModeSelector
              mode={mode}
              modes={modes}
              onModeChange={selectMode}
            />
          ) : undefined
        }
        trailing={
          <Fab
            label={submitLabel}
            testID="quick-add-submit"
            size="sm"
            disabled={text.trim().length === 0}
            onPress={onAdd}
          />
        }
        scheduleAction={
          taskActionsVisible
            ? {
                label: taskView.label,
                active: effectiveDate != null,
                onPress: () => setOverlay('schedule'),
              }
            : undefined
        }
        projectAction={
          taskActionsVisible
            ? {
                label: selectedProject ? selectedProject.title : 'No project',
                icon: selectedProject?.icon ?? null,
                active: addProjectId != null,
                loading: projectChoice.loading,
                loadingLabel: 'Suggesting a project',
                onPress: () => setOverlay('project'),
                trailingAction: selectedProject
                  ? {
                      icon: <Text className="text-[20px]">×</Text>,
                      accessibilityLabel: 'Clear project',
                      onPress: () => projectChoice.pick(null),
                      testID: 'quick-add-clear-project',
                    }
                  : undefined,
              }
            : undefined
        }
        overlay={
          overlay === 'discard' ? (
            <ConfirmDialog
              title="Discard changes?"
              message="The changes you've made will not be saved."
              cancelLabel="Cancel"
              confirmLabel="Discard"
              destructive
              onCancel={() => {
                setOverlay(null);
                inputRef.current?.focus();
              }}
              onConfirm={closeAdd}
            />
          ) : null
        }
      />

      <EmojiPickerSheet
        open={overlay === 'icon'}
        onClose={() => setOverlay(null)}
        onPick={pickIcon}
        header={
          projectIcon.choice.icons.length > 0 ? (
            <IconStrip
              icons={projectIcon.choice.icons}
              chosen={projectIcon.choice.icon}
              onPick={pickIcon}
            />
          ) : null
        }
      />

      <ScheduleSheet
        open={overlay === 'schedule'}
        showUpDate={taskView.pickerDate}
        onPick={(date) => {
          setTaskDraft((current) => current.pickCreationDate(date, today));
          setOverlay(null);
        }}
        onClose={() => setOverlay(null)}
      />

      <ProjectPickerSheet
        title="Project"
        open={overlay === 'project'}
        projects={projects}
        tasks={openTasks}
        conditions={conditions}
        selectedProjectId={addProjectId}
        onPick={(id) => {
          projectChoice.pick(id);
          setOverlay(null);
        }}
        onClose={() => setOverlay(null)}
      />

    </>
  );

  return { element, open, handleBack, isOpen: adding };
}

function IconStrip({
  icons,
  chosen,
  onPick,
}: {
  icons: string[];
  chosen: string;
  onPick: (emoji: string) => void;
}) {
  return (
    <View
      accessibilityLabel="Suggested icons"
      className="h-12 flex-row items-center gap-2 overflow-hidden px-screen-x"
    >
      {icons.map((emoji) => {
        const selected = emoji === chosen;
        return (
          <Pressable
            key={emoji}
            accessibilityRole="button"
            accessibilityLabel={`Use icon ${emoji}`}
            accessibilityState={{ selected }}
            hitSlop={6}
            onPress={() => onPick(emoji)}
            className={
              selected
                ? 'h-10 w-10 items-center justify-center rounded-md bg-surface-muted'
                : 'h-10 w-10 items-center justify-center rounded-md'
            }
          >
            <Text className="text-[22px]">{emoji}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function ThenToggle({
  on,
  previous,
  added,
  onToggle,
}: {
  on: boolean;
  previous: string | null;
  added: { id: string; text: string; chained: boolean }[];
  onToggle: () => void;
}) {
  return (
    <View className="gap-1 px-screen-x pb-2">
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel="Then: each new task waits for the one before"
        accessibilityState={{ checked: on }}
        onPress={onToggle}
        testID="quick-add-then"
        className={on
          ? 'min-h-12 flex-row items-center gap-2 self-start rounded-xl bg-accent-soft px-3'
          : 'min-h-12 flex-row items-center gap-2 self-start rounded-xl border border-divider px-3'}
      >
        <View className={on ? 'h-[18px] w-[30px] justify-center rounded-full bg-accent px-0.5' : 'h-[18px] w-[30px] justify-center rounded-full bg-foreground-muted px-0.5'}>
          <View className={on ? 'h-[14px] w-[14px] self-end rounded-full bg-on-accent' : 'h-[14px] w-[14px] rounded-full bg-on-accent'} />
        </View>
        <Text className={on ? 'font-medium text-accent' : 'text-foreground-secondary'} numberOfLines={1}>
          {on && previous ? `Then · after “${shorten(previous, 26)}”` : 'Then'}
        </Text>
      </Pressable>
      {added.map((item) => (
        <Text key={item.id} variant="caption" numberOfLines={1}>{item.chained ? AFTER_GLYPH : '✓'} {item.text}</Text>
      ))}
    </View>
  );
}
