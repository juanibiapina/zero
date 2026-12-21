import { MEDICINE_TASK_ICON, restockWithUndo, taskCompletion, taskCompletionMessage, taskMedicineId, taskProjectId } from "@zero/agent-core";
import {
  isBlocked,
  markReleased,
  openBlockers,
  releaseFor,
  taskBlockedCaption,
  PROJECT_DISPLAY_STATUS_LABELS,
  projectStatusSections,
  messageOf,
  monthMatrix,
  TaskDraft,
  tomorrow,
  undoableAction,
  weekdayShort,
  type Project,
  type Task,
  type TaskdoReplica,
  type WaitingCondition,
  type ProjectDisplayStatus,
} from '@zero/agent-core';
import { toText } from '@zeroapps/recurrence';
import { Host, Icon } from '@expo/ui';
import { router } from 'expo-router';
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { AFTER_GLYPH, BlockerSheet, WAITING_GLYPH } from '@/components/blocker-sheet';
import { PillCountSheet } from '@/components/pill-count-sheet';
import { WaitAfterSheet, type WaitAfter } from '@/components/wait-after-sheet';
import { TaskEditorSheet } from '@/components/task-editor-sheet';
import { Input } from '@/components/ui/input';
import { Sheet, SheetSectionList } from '@/components/ui/sheet';
import { CheckCircle } from '@/components/ui/list-row';
import { Text } from '@/components/ui/text';
import { useLocalDay } from '@/lib/local-day';
import { recordingLabel } from '@/lib/recording-label';
import { useColor } from '@/lib/theme';

const RECORDING_ICON = '🎙️';

const OPEN_PROJECT_ICON = Icon.select({
  ios: 'arrow.up.right',
  android: import('@expo/material-symbols/arrow_outward.xml'),
});

// The project picker: a sheet with a title filter and a pinned "No project" row
// (move back to loose). The sheet mounts its content only while presented, which
// resets the filter between task edits and quick-add drafts.
type ProjectPickerSheetProps = {
  open: boolean;
  title?: string;
  projects: Project[];
  tasks: Task[];
  conditions: WaitingCondition[];
  selectedProjectId: string | null;
  onPick: (projectId: string | null) => void;
  onClose: () => void;
};

export function ProjectPickerSheet(props: ProjectPickerSheetProps) {
  return (
    <Sheet open={props.open} onClose={props.onClose} size="expandable" contextBridge={null}>
      <ProjectPicker {...props} />
    </Sheet>
  );
}

function ProjectPicker({
  projects,
  tasks,
  conditions,
  selectedProjectId,
  onPick,
  title = 'Move to project',
}: ProjectPickerSheetProps) {
  const [filter, setFilter] = useState('');
  const [collapseOverride, setCollapseOverride] = useState<Partial<Record<ProjectDisplayStatus, boolean>>>({});
  const needle = filter.trim();
  const grouped = useMemo(() => projectStatusSections({
    projects, tasks, conditions, filter, collapseOverride,
    startExpanded: true,
  }), [projects, tasks, conditions, filter, collapseOverride]);
  const sections = useMemo(() => grouped.map((section) => ({
    ...section, data: section.collapsed ? [] : section.projects,
  })), [grouped]);
  const divider = useColor('--color-divider');
  return (
    <View className="flex-1">
      <Text className="px-screen-x pb-1 text-[15px] font-semibold">
        {title}
      </Text>

      <View className="mx-screen-x my-2 min-h-12 justify-center rounded-xl bg-background px-3">
        <Input
          value={filter}
          onChangeText={setFilter}
          placeholder="Filter projects"
          accessibilityLabel="Filter projects"
          autoCorrect={false}
          returnKeyType="search"
          className="min-h-12"
          testID="project-filter"
        />
      </View>

      <QuickRow
        icon="⊘"
        label="No project"
        onPress={() => onPick(null)}
        testID="project-none"
        selected={selectedProjectId == null}
      />

      <SheetSectionList
        style={{ flexShrink: 1, borderTopWidth: 1, borderTopColor: divider }}
        sections={sections}
        initialNumToRender={20}
        keyExtractor={(p) => p.id}
        keyboardShouldPersistTaps="handled"
        stickySectionHeadersEnabled={false}
        ListEmptyComponent={
          needle ? (
            <Text className="px-screen-x py-4 text-foreground-secondary">
              No matching projects
            </Text>
          ) : undefined
        }
        renderSectionHeader={({ section }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${PROJECT_DISPLAY_STATUS_LABELS[section.status]}, ${section.count}`}
            accessibilityState={{ expanded: !section.collapsed, disabled: Boolean(needle) }}
            disabled={Boolean(needle)}
            onPress={() => setCollapseOverride((prev) => ({ ...prev, [section.status]: !section.collapsed }))}
            className="min-h-12 flex-row items-center gap-2 bg-background px-screen-x"
          >
            <Text variant="section">{section.collapsed ? '▸' : '▾'} {PROJECT_DISPLAY_STATUS_LABELS[section.status]}</Text>
            <Text variant="caption">· {section.count}</Text>
          </Pressable>
        )}
        renderItem={({ item: p }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={p.title}
            accessibilityState={{ selected: p.id === selectedProjectId }}
            testID={`project-${p.id}`}
            onPress={() => onPick(p.id)}
            className="min-h-12 flex-row items-center gap-3 px-screen-x py-3"
          >
            <Text className="w-6 text-center text-[18px]">{p.icon}</Text>
            <Text
              className={
                p.id === selectedProjectId
                  ? 'flex-1 text-[16px] font-medium text-accent'
                  : 'flex-1 text-[16px]'
              }
            >
              {p.title}
            </Text>
            {p.id === selectedProjectId ? <Text importantForAccessibility="no">✓</Text> : null}
          </Pressable>
        )}
      />
    </View>
  );
}

// One tappable quick-option row in the scheduler: an icon, a label, and the
// resolved weekday on the right (e.g. "Tomorrow · Fri"), mirroring Todoist.
function QuickRow({
  icon,
  label,
  hint,
  onPress,
  testID,
  selected,
}: {
  icon: string;
  label: string;
  hint?: string;
  onPress: () => void;
  testID?: string;
  selected?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={selected === undefined ? undefined : { selected }}
      testID={testID}
      onPress={onPress}
      className="flex-row items-center gap-3 px-screen-x py-3"
    >
      <Text className="w-6 text-center text-[18px]">{icon}</Text>
      <Text className="flex-1 text-[16px]">{label}</Text>
      {selected ? <Text importantForAccessibility="no">✓</Text> : null}
      {hint ? (
        <Text className="text-[14px] text-foreground-secondary">{hint}</Text>
      ) : null}
    </Pressable>
  );
}

// The schedule selector: a sheet that reproduces Todoist's scheduler — quick options with the resolved weekday on the
// right, an inline month calendar, and a "No date" row. It sets a task's
// showUpDate (a plain date; no time, no recurrence). Exported so task creation
// and editing open the same scheduler.
type ScheduleSheetProps = {
  open: boolean;
  showUpDate: string | null | undefined;
  // Shown under the options, e.g. that a date does not bring a blocked Task to Home.
  note?: string | null;
  recurrenceLabel?: string;
  onStopRecurrence?: () => void;
  onCompleteForever?: () => void;
  onPick: (date: string | null) => void;
  onClose: () => void;
};

export function ScheduleSheet(props: ScheduleSheetProps) {
  return (
    <Sheet open={props.open} onClose={props.onClose} contextBridge={null}>
      <Scheduler {...props} />
    </Sheet>
  );
}

function Scheduler({
  showUpDate,
  note,
  recurrenceLabel,
  onStopRecurrence,
  onCompleteForever,
  onPick,
}: ScheduleSheetProps) {
  const accent = useColor('--color-accent');
  const onAccent = useColor('--color-on-accent');
  const today = useLocalDay();
  const tmr = tomorrow(today);
  const selected = showUpDate ?? null;

  // The month the grid shows: the selected date's month, else the current month.
  const initial = selected ?? today;
  const [y, m] = initial.split('-').map(Number);
  const [view, setView] = useState<{ y: number; m0: number }>({ y, m0: m - 1 });

  const grid = useMemo(() => monthMatrix(view.y, view.m0), [view]);
  const monthTitle = useMemo(
    () =>
      new Intl.DateTimeFormat(undefined, {
        month: 'long',
        year: 'numeric',
      }).format(new Date(view.y, view.m0, 1)),
    [view],
  );
  const step = (delta: number) => {
    const d = new Date(view.y, view.m0 + delta, 1);
    setView({ y: d.getFullYear(), m0: d.getMonth() });
  };

  return (
    <View>
      <Text className="px-screen-x pb-1 text-[15px] font-semibold">
        Schedule
      </Text>

      <QuickRow
        icon="🌤"
        label="Today"
        hint={weekdayShort(today)}
        onPress={() => onPick(today)}
        testID="schedule-today"
        selected={selected === today}
      />
      <QuickRow
        icon="⏭"
        label="Tomorrow"
        hint={weekdayShort(tmr)}
        onPress={() => onPick(tmr)}
        testID="schedule-tomorrow"
        selected={selected === tmr}
      />

      {/* Inline month calendar */}
      <View className="mt-2 border-t border-divider px-screen-x pt-3">
        <View className="flex-row items-center justify-between pb-2">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Previous month"
            className="min-h-12 min-w-12 items-center justify-center"
            hitSlop={8}
            onPress={() => step(-1)}
          >
            <Text className="text-[20px] text-foreground-secondary">‹</Text>
          </Pressable>
          <Text className="text-[14px] font-medium">{monthTitle}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next month"
            className="min-h-12 min-w-12 items-center justify-center"
            hitSlop={8}
            onPress={() => step(1)}
          >
            <Text className="text-[20px] text-foreground-secondary">›</Text>
          </Pressable>
        </View>
        <View className="flex-row pb-1">
          {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
            <Text
              key={i}
              className="flex-1 text-center text-[12px] text-foreground-muted"
            >
              {d}
            </Text>
          ))}
        </View>
        {grid.map((week, wi) => (
          <View key={wi} className="flex-row">
            {week.map((date) => {
              const day = Number(date.split('-')[2]);
              const inMonth = Number(date.split('-')[1]) === view.m0 + 1;
              const isToday = date === today;
              const isSelected = date === selected;
              return (
                <Pressable
                  key={date}
                  accessibilityRole="button"
                  accessibilityLabel={new Intl.DateTimeFormat(undefined, { dateStyle: 'full' }).format(new Date(`${date}T12:00:00`))}
                  accessibilityState={{ selected: isSelected }}
                  accessibilityHint={isToday ? 'Today' : undefined}
                  testID={`schedule-date-${date}`}
                  onPress={() => onPick(date)}
                  className="min-h-12 flex-1 items-center justify-center py-1"
                >
                  <View
                    style={
                      isSelected
                        ? { backgroundColor: accent }
                        : isToday
                          ? { borderWidth: 1, borderColor: accent }
                          : undefined
                    }
                    className="h-9 w-9 items-center justify-center rounded-full"
                  >
                    <Text
                      style={isSelected ? { color: onAccent } : undefined}
                      className={
                        inMonth
                          ? 'text-[15px] text-foreground'
                          : 'text-[15px] text-foreground-muted'
                      }
                    >
                      {day}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>

      {recurrenceLabel && onStopRecurrence ? (
        <View className="mt-2 border-t border-divider">
          <QuickRow
            icon="↻"
            label={`Stop ${recurrenceLabel}`}
            onPress={onStopRecurrence}
            testID="schedule-stop-recurrence"
          />
          {onCompleteForever ? (
            <QuickRow
              icon="✓"
              label="Complete forever"
              onPress={onCompleteForever}
              testID="schedule-complete-forever"
            />
          ) : null}
        </View>
      ) : null}
      <View className="mt-2 border-t border-divider">
        <QuickRow
          icon="⊘"
          label="No date"
          onPress={() => onPick(null)}
          testID="schedule-none"
          selected={selected == null}
        />
      </View>
      {note ? <Text variant="caption" className="px-screen-x pb-2 pt-1">{note}</Text> : null}
    </View>
  );
}

// The task detail editor as one deep module: it owns the drawer, schedule and
// project pickers, project navigation, and their state and writes behind a small
// interface. Home and Upcoming both open the same editor through this hook
// instead of duplicating ~200 lines of sheet markup.
//
// The selected task comes from the collection so committing a typed date before
// opening a picker keeps the editor available even when the task leaves Home.
export type TaskDetail = {
  // Open the editor for a task (seeds the editable draft from its text).
  open: (item: Task) => void;
  // Complete a task with the shared single bottom Undo snackbar (shared 'undo'
  // id). Used by the sheet's check and by each screen's row checks, so the Undo
  // behavior lives in one place.
  complete: (item: Task) => void;
  // The detail sheet + schedule/project pickers, ready to render at the screen root.
  sheets: ReactNode;
};

export function useTaskDetail({
  replica,
  projects,
  openTasks,
  conditions,
  currentProjectId,
  onError,
  onOpenRecording,
  waitForPersist = false,
}: {
  replica: TaskdoReplica;
  // The user's projects, for the move-to-project picker and the row's label.
  projects: Project[];
  openTasks: Task[];
  conditions: WaitingCondition[];
  // The project route already open behind this editor, when there is one.
  currentProjectId?: string | null;
  // Each screen passes its own write-error setter (clears on null).
  onError: (message: string | null) => void;
  // Shows a Recording without leaving the screen. Without it, the editor opens
  // the Recordings screen on that Recording.
  onOpenRecording?: (recordingId: string) => void;
  waitForPersist?: boolean;
}): TaskDetail {
  const api = replica.tasks;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState(() => TaskDraft.create());
  const pendingSave = useRef<Promise<unknown> | null>(null);
  const retrySave = useRef(false);
  const [scheduling, setScheduling] = useState(false);
  const [picking, setPicking] = useState(false);
  const [restocking, setRestocking] = useState<{ task: Task; medicineId: string } | null>(null);
  const [blocking, setBlocking] = useState(false);
  const [waitAfter, setWaitAfter] = useState<WaitAfter | null>(null);
  const data = useMemo(() => ({ tasks: openTasks, projects, conditions }), [openTasks, projects, conditions]);
  const reportError = useCallback((message: string) => onError(message), [onError]);
  const today = useLocalDay();
  const projectJumpColor = useColor('--color-accent');
  const closingDetailRef = useRef(false);
  const selected = selectedId
    ? (openTasks.find((item) => item.id === selectedId) ?? null)
    : null;
  const selectedProjectId = selected ? taskProjectId(selected) : null;
  const selectedProject = selectedProjectId
    ? (projects.find((p) => p.id === selectedProjectId) ?? null)
    : null;

  const selectedMedicineId = selected ? taskMedicineId(selected) : null;
  const selectedMedicine = selectedMedicineId
    ? (replica.snapshot().medicines.find((m) => m.id === selectedMedicineId) ?? null)
    : null;
  const selectedRecording = selected?.recordingId
    ? (replica.snapshot().recordings.find((r) => r.id === selected.recordingId) ?? null)
    : null;
  const restockMedicine = restocking
    ? (replica.snapshot().medicines.find((m) => m.id === restocking.medicineId) ?? null)
    : null;

  const draftView = useMemo(() => draft.view(today, selected), [draft, today, selected]);

  const open = useCallback((item: Task) => {
    closingDetailRef.current = false;
    pendingSave.current = null;
    retrySave.current = false;
    setDraft(TaskDraft.edit(item));
    setSelectedId(item.id);
  }, []);

  // Persist the title locally before opening another control. Waiting for the
  // server here would block offline use; replica sync preserves the write.
  const commitDraft = useCallback((): Task | null => {
    if (!selected) return null;
    const current = api.collection.get(selected.id);
    if (!current) return null;
    const prepared = draft.view(today, current).commit;
    if (prepared.kind === 'invalid') {
      onError(prepared.message);
      return null;
    }
    if (prepared.kind === 'ready' || retrySave.current) {
      onError(null);
      pendingSave.current = prepared.kind === 'ready'
        ? api.edit(current.id, prepared.text, prepared.schedule).when('settled')
        : replica.saveLocal();
      retrySave.current = false;
      pendingSave.current.catch((e) => { retrySave.current = true; onError(messageOf(e)); });
    }
    const applied = api.collection.get(current.id);
    if (!applied) return null;
    setDraft(draft.acknowledge(applied));
    return applied;
  }, [api, replica, draft, selected, onError, today]);

  const commitAndClose = useCallback(() => {
    if (closingDetailRef.current || !commitDraft()) return;
    closingDetailRef.current = true;
    if (waitForPersist && pendingSave.current) {
      void pendingSave.current.then(
        () => setSelectedId(null),
        (error) => { pendingSave.current = null; closingDetailRef.current = false; onError(messageOf(error)); },
      );
      return;
    }
    setSelectedId(null);
  }, [commitDraft, onError, waitForPersist]);

  const dismissDetail = useCallback((): void | false => {
    if (closingDetailRef.current) return;
    if (!commitDraft() && selected && api.collection.get(selected.id)) return false;
    closingDetailRef.current = true;
    setSelectedId(null);
  }, [api, commitDraft, selected]);

  const openSelectedProject = useCallback(() => {
    if (!selectedProject || !commitDraft()) return;
    closingDetailRef.current = true;
    setSelectedId(null);
    router.navigate(`/projects/${selectedProject.id}`, { withAnchor: true });
  }, [commitDraft, selectedProject]);

  const openSelectedMedicine = useCallback(() => {
    if (!selectedMedicine || !commitDraft()) return;
    closingDetailRef.current = true;
    setSelectedId(null);
    router.navigate(`/browse/medicines/${selectedMedicine.id}`, { withAnchor: true });
  }, [commitDraft, selectedMedicine]);

  const openSelectedRecording = useCallback(() => {
    if (!selectedRecording || !commitDraft()) return;
    closingDetailRef.current = true;
    setSelectedId(null);
    if (onOpenRecording) onOpenRecording(selectedRecording.id);
    else router.navigate({ pathname: '/browse/recordings', params: { recording: selectedRecording.id } }, { withAnchor: true });
  }, [commitDraft, onOpenRecording, selectedRecording]);

  const complete = useCallback(
    (item: Task) => {
      onError(null);
      const completion = taskCompletion(item);
      if (completion.kind === 'restock') {
        setRestocking({ task: item, medicineId: completion.medicineId });
        return;
      }
      const itemProjectId = completion.projectId;
      const project = itemProjectId
        ? projects.find((candidate) => candidate.id === itemProjectId)
        : null;
      // Computed before the write, so the toast can say where released Tasks went.
      const release = releaseFor(replica, { kind: 'task-completed', id: item.id }, today);
      undoableAction({
        message: () => taskCompletionMessage(api.collection.get(item.id), today),
        description: release.line ?? (project ? `${project.icon} ${project.title}` : undefined),
        descriptionAction: project && !release.line
          ? {
              accessibilityLabel: `Open project ${project.title}`,
              onPress: () =>
                router.navigate(`/projects/${project.id}`, { withAnchor: true }),
            }
          : undefined,
        secondaryAction: project
          ? {
              label: 'Waiting…',
              accessibilityLabel: `What ${project.title} waits for now`,
              onPress: () => setWaitAfter({ project, completed: item }),
            }
          : undefined,
        act: () => {
          const tx = api.complete(item.id, today);
          markReleased(release.ids);
          return tx;
        },
        undo: () =>
          item.recurrence
            ? api.undoOccurrence(item, today)
            : api.reopen(item),
        onError,
      });
    },
    [api, onError, projects, replica, today],
  );

  const completeFromSheet = useCallback(() => {
    const item = commitDraft();
    if (!item) return;
    setSelectedId(null);
    complete(item);
  }, [commitDraft, complete]);

  const onPickSchedule = useCallback(
    (date: string | null) => {
      if (selected && selected.showUpDate !== date) {
        onError(null);
        const tx = api.reschedule(selected.id, date);
        tx.when('settled').catch((e) => onError(messageOf(e)));
      }
      setScheduling(false);
    },
    [api, selected, onError],
  );

  const stopRecurrence = useCallback(() => {
    if (!selected?.recurrence) return;
    onError(null);
    const tx = api.setRecurrence(selected.id, null);
    tx.when('settled').catch((e) => onError(messageOf(e)));
    setScheduling(false);
  }, [api, selected, onError]);

  const completeForever = useCallback(() => {
    if (!selected?.recurrence) return;
    const item = selected;
    setScheduling(false);
    setSelectedId(null);
    undoableAction({
      message: 'Completed forever',
      act: () => api.completeForever(item.id),
      undo: () => api.reopen(item),
      onError,
    });
  }, [api, selected, onError]);

  const onPickProject = useCallback(
    (projectId: string | null) => {
      if (selected && taskProjectId(selected) !== projectId) {
        onError(null);
        const tx = api.moveToProject(selected.id, projectId);
        tx.when('settled').catch((e) => onError(messageOf(e)));
      }
      setPicking(false);
    },
    [api, selected, onError],
  );

  const sheets = (
    <>
      <TaskEditorSheet
        open={selected != null}
        onClose={dismissDetail}
        draft={draftView.text}
        onChangeDraft={(text) => setDraft((current) => current.change(text))}
        highlights={draftView.ranges}
        onDismissHighlight={(range) => setDraft((current) => current.dismiss(range))}
        onSubmit={commitAndClose}
        inputAccessibilityLabel="Task text"
        leading={
          <CheckCircle label="Complete task" onPress={completeFromSheet} />
        }
        scheduleAction={
          selected
            ? {
                label: draftView.label,
                accessibilityLabel: 'Set schedule',
                active: draftView.date != null,
                onPress: () => { if (commitDraft()) setScheduling(true); },
                testID: 'task-schedule',
              }
            : undefined
        }
        projectAction={
          selectedMedicine
            ? {
                label: `For ${selectedMedicine.name}`,
                icon: MEDICINE_TASK_ICON,
                accessibilityLabel: `Open medicine ${selectedMedicine.name}`,
                active: true,
                onPress: openSelectedMedicine,
                testID: 'task-medicine',
              }
            : selected
            ? {
                label: selectedProject ? selectedProject.title : 'No project',
                icon: selectedProject?.icon ?? null,
                accessibilityLabel: 'Set project',
                active: selectedProject != null,
                onPress: () => { if (commitDraft()) setPicking(true); },
                testID: 'task-project',
                trailingAction:
                  selectedProject && selectedProject.id !== currentProjectId
                    ? {
                        icon: (
                          <Host matchContents>
                            <Icon
                              name={OPEN_PROJECT_ICON}
                              size={20}
                              color={projectJumpColor}
                            />
                          </Host>
                        ),
                        accessibilityLabel: `Open project ${selectedProject.title}`,
                        onPress: openSelectedProject,
                        testID: 'task-project-open',
                      }
                    : undefined,
              }
            : undefined
        }
        blockerAction={
          selected
            ? {
                label: taskBlockedCaption(selected, data) ?? 'Waits for…',
                icon: isBlocked(selected, data)
                  ? openBlockers(selected, data)[0].kind === 'waiting' ? WAITING_GLYPH : AFTER_GLYPH
                  : WAITING_GLYPH,
                accessibilityLabel: 'Waits for',
                active: isBlocked(selected, data),
                onPress: () => { if (commitDraft()) setBlocking(true); },
                testID: 'task-blockers',
              }
            : undefined
        }
        note={
          selected && isBlocked(selected, data)
            ? openBlockers(selected, data).length > 1 ? 'Off Home until these resolve.' : 'Off Home until this resolves.'
            : null
        }
        recordingAction={
          selectedRecording
            ? {
                label: recordingLabel(selectedRecording),
                icon: RECORDING_ICON,
                accessibilityLabel: `Open recording ${recordingLabel(selectedRecording)}`,
                active: true,
                onPress: openSelectedRecording,
                testID: 'task-recording',
              }
            : undefined
        }
      />

      <ScheduleSheet
        open={scheduling && selected != null}
        showUpDate={selected?.showUpDate}
        note={selected && isBlocked(selected, data)
          ? 'A date doesn’t bring a blocked Task to Home. It shows on its day once nothing blocks it.'
          : null}
        recurrenceLabel={selected?.recurrence ? toText(selected.recurrence) : undefined}
        onStopRecurrence={selected?.recurrence ? stopRecurrence : undefined}
        onCompleteForever={selected?.recurrence ? completeForever : undefined}
        onPick={onPickSchedule}
        onClose={() => setScheduling(false)}
      />

      <ProjectPickerSheet
        open={picking && selected != null}
        projects={projects}
        tasks={openTasks}
        conditions={conditions}
        selectedProjectId={selectedProjectId}
        onPick={onPickProject}
        onClose={() => setPicking(false)}
      />

      <BlockerSheet
        open={blocking}
        task={selected}
        data={data}
        replica={replica}
        today={today}
        onClose={() => setBlocking(false)}
        onError={reportError}
      />

      <WaitAfterSheet
        target={waitAfter}
        data={data}
        replica={replica}
        onClose={() => setWaitAfter(null)}
        onError={reportError}
      />

      <PillCountSheet
        open={restocking !== null}
        title="How many pills did you get?"
        initial={restockMedicine?.supply?.refill ?? null}
        onClose={() => setRestocking(null)}
        onSave={(amount) => {
          if (!restocking) return;
          const { task, medicineId } = restocking;
          setRestocking(null);
          void restockWithUndo({ replica, medicineId, amount, taskId: task.id, onError });
        }}
      />
    </>
  );

  return {
    open,
    complete,
    sheets,
  };
}
