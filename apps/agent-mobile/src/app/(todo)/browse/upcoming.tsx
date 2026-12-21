import { taskRecurrenceLabel } from '@zero/agent-core';
import { TaskRecurrence } from '@/components/task-recurrence';
import { isNull } from '@tanstack/db';
import { useLiveQuery } from '@tanstack/react-db';
import {
  dayLabel,
  taskBlockedCaption,
  taskIcon,
  type BlockerData,
  upcomingSections,
  type Task,
  type TaskdoReplica,
} from '@zero/agent-core';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, RefreshControl, SectionList, View } from 'react-native';

import { useQuickAdd } from '@/components/quick-add-composer';
import { ReleaseTint } from '@/components/release-tint';
import { ScreenHeader } from '@/components/screen-header';
import { useTaskDetail } from '@/components/task-detail';
import { CheckCircle, ListRow } from '@/components/ui/list-row';
import { Text } from '@/components/ui/text';
import { useLocalDay } from '@/lib/local-day';
import { useTodoReplica } from '@/lib/todo-replica-hook';
import { usePullRefresh } from '@/lib/screen-hooks';
import { useColor } from '@/lib/theme';

// One upcoming row: tap the circle to complete, tap the text to open the task
// detail — the same editor Home opens. No drag-reorder or swipe — ordering across
// days has no meaning here. A project task shows its project's icon glyph before
// the title (same as Home); a loose task shows none.
function UpcomingRow({
  item,
  icon,
  blockedCaption,
  onComplete,
  onOpen,
}: {
  item: Task;
  // The task's project icon, or null for a loose task (shows no glyph).
  icon: string | null;
  // Why a blocked Task stays off Home on its day, or null when nothing blocks it.
  blockedCaption: string | null;
  onComplete: (item: Task) => void;
  onOpen: (item: Task) => void;
}) {
  return (
    <ListRow
      background={<ReleaseTint id={item.id} />}
      leading={
        <CheckCircle label={`Complete "${item.text}"`} onPress={() => onComplete(item)} dashed={blockedCaption != null} />
      }
      onPress={() => onOpen(item)}
      accessibilityLabel={[`Edit "${item.text}"`, taskRecurrenceLabel(item), blockedCaption].filter(Boolean).join(', ')}
    >
      <View className="gap-0.5">
        <View className="flex-row items-center gap-3">
          {icon != null ? <Text className="text-[16px]">{icon}</Text> : null}
          <Text className={blockedCaption ? 'flex-1 text-foreground-secondary' : 'flex-1'}>{item.text}</Text>
        </View>
        <TaskRecurrence task={item} />
        {blockedCaption ? <Text variant="caption" numberOfLines={1}>{blockedCaption}</Text> : null}
      </View>
    </ListRow>
  );
}

export default function UpcomingScreen() {
  const replica = useTodoReplica();

  return (
    <View className="flex-1 bg-background">
      <ScreenHeader
        title="Upcoming"
        back={{ label: 'Browse', accessibilityLabel: 'Back to Browse', onPress: () => router.dismissTo('/browse') }}
      />
      {replica ? (
        <Upcoming replica={replica} />
      ) : (
        <View className="flex-1" />
      )}
    </View>
  );
}

function Upcoming({ replica }: { replica: TaskdoReplica }) {
  const { tasks: api, projects: projectsApi, waits: waitsApi } = replica;
  const { data: tasks } = useLiveQuery((q) =>
    q.from({ t: api.collection }).where(({ t }) => isNull(t.completedAt)),
  );
  const { data: projects } = useLiveQuery((q) =>
    q.from({ p: projectsApi.collection }),
  );
  const { data: conditions } = useLiveQuery((q) =>
    q.from({ w: waitsApi.collection }),
  );

  const today = useLocalDay();
  const sections = useMemo(
    () =>
      upcomingSections(tasks ?? [], today).map((s) => ({
        date: s.date,
        data: s.tasks,
      })),
    [tasks, today],
  );
  const [writeError, setWriteError] = useState<string | null>(null);
  // Upcoming has no +; task feedback opens the drawer for that Task's Project.
  const add = useQuickAdd({
    replica,
    surface: { kind: 'upcoming' },
    onError: setWriteError,
  });

  const detail = useTaskDetail({
    replica,
    projects: projects ?? [],
    openTasks: tasks ?? [],
    conditions: conditions ?? [],
    onError: setWriteError,
  });

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', add.handleBack);
    return () => sub.remove();
  }, [add.handleBack]);

  const accent = useColor('--color-accent');
  const { refreshing, onRefresh } = usePullRefresh(replica.refresh);

  const data = useMemo<BlockerData>(
    () => ({ tasks: tasks ?? [], projects: projects ?? [], conditions: conditions ?? [] }),
    [tasks, projects, conditions],
  );
  const renderItem = useCallback(
    ({ item }: { item: Task }) => (
      <UpcomingRow
        item={item}
        icon={taskIcon(item, projects ?? [])}
        blockedCaption={taskBlockedCaption(item, data)}
        onComplete={detail.complete}
        onOpen={detail.open}
      />
    ),
    [detail.complete, detail.open, projects, data],
  );

  return (
    <>
      {writeError ? (
        <Text variant="error" className="px-screen-x">
          {writeError}
        </Text>
      ) : null}

      <SectionList
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 96 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={accent}
            colors={[accent]}
          />
        }
        sections={sections}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        renderSectionHeader={({ section }) => (
          <View className="bg-background px-screen-x pb-2 pt-6">
            <Text variant="section">{dayLabel(section.date, today)}</Text>
            <View className="mt-2 h-px bg-divider" />
          </View>
        )}
        stickySectionHeadersEnabled={false}
        ListEmptyComponent={
          <Text variant="subtitle" className="px-screen-x">
            Nothing scheduled ahead.
          </Text>
        }
      />

      {detail.sheets}
      {add.element}
    </>
  );
}
