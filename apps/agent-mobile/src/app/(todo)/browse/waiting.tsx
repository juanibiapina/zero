import { isNull } from '@tanstack/db';
import { useLiveQuery } from '@tanstack/react-db';
import {
  blockerIndex,
  conditionHolds,
  resolveWithUndo,
  taskIcon,
  type BlockerData,
  type TaskdoReplica,
} from '@zero/agent-core';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';

import { TextButton, WAITING_GLYPH } from '@/components/blocker-sheet';
import { ScreenHeader } from '@/components/screen-header';
import { useTaskDetail } from '@/components/task-detail';
import { Text } from '@/components/ui/text';
import { useLocalDay } from '@/lib/local-day';
import { usePullRefresh } from '@/lib/screen-hooks';
import { useColor } from '@/lib/theme';
import { useTodoReplica } from '@/lib/todo-replica-hook';

// Every open Waiting condition with the Tasks it holds, in any Project.
// Resolving one here releases them all.
export default function WaitingScreen() {
  const replica = useTodoReplica();
  return (
    <View className="flex-1 bg-background">
      <ScreenHeader
        title="Waiting"
        back={{ label: 'Browse', accessibilityLabel: 'Back to Browse', onPress: () => router.dismissTo('/browse') }}
      />
      {replica ? <Waiting replica={replica} /> : <View className="flex-1" />}
    </View>
  );
}

function Waiting({ replica }: { replica: TaskdoReplica }) {
  const { data: tasks } = useLiveQuery((q) =>
    q.from({ t: replica.tasks.collection }).where(({ t }) => isNull(t.completedAt)));
  const { data: projects } = useLiveQuery((q) => q.from({ p: replica.projects.collection }));
  const { data: conditions, isLoading } = useLiveQuery((q) =>
    q.from({ w: replica.waits.collection }).orderBy(({ w }) => w.createdAt, 'asc'));
  const data = useMemo<BlockerData>(
    () => ({ tasks: tasks ?? [], projects: projects ?? [], conditions: conditions ?? [] }),
    [tasks, projects, conditions],
  );
  const [error, setError] = useState<string | null>(null);
  const today = useLocalDay();
  const accent = useColor('--color-accent');
  const { refreshing, onRefresh } = usePullRefresh(replica.refresh);
  const detail = useTaskDetail({
    replica,
    projects: projects ?? [],
    openTasks: tasks ?? [],
    conditions: conditions ?? [],
    onError: setError,
  });
  const index = blockerIndex(data);

  return (
    <>
      {error ? <Text variant="error" className="px-screen-x">{error}</Text> : null}
      <ScrollView
        contentContainerStyle={{ paddingBottom: 96, gap: 8 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={accent} colors={[accent]} />}
      >
        <Text variant="subtitle" className="px-screen-x pb-2">
          What your Tasks wait for. Resolve one when it happens.
        </Text>
        {!isLoading && data.conditions.length === 0 ? (
          <Text variant="subtitle" className="px-screen-x">Nothing to wait for.</Text>
        ) : null}
        {data.conditions.map((condition) => {
          const held = conditionHolds(condition.id, index);
          return (
            <View key={condition.id} className="mx-screen-x rounded-2xl bg-surface-muted pb-2">
              <View className="flex-row items-center gap-3 pl-3 pt-1">
                <Text importantForAccessibility="no">{WAITING_GLYPH}</Text>
                <Text className="min-w-0 flex-1 py-2 text-[15px] font-medium">{condition.text}</Text>
                <TextButton
                  label="Resolve"
                  accessibilityLabel={`Resolve ${condition.text}`}
                  onPress={() => { void resolveWithUndo({ replica, today, onError: setError, conditionId: condition.id }); }}
                />
              </View>
              {held.length ? held.map((task) => (
                <Pressable
                  key={task.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Edit "${task.text}"`}
                  onPress={() => detail.open(task)}
                  className="min-h-12 flex-row items-center gap-2 pl-10 pr-3"
                >
                  <Text className="text-[15px]">{taskIcon(task, data.projects) ?? ''}</Text>
                  <Text className="min-w-0 flex-1 text-foreground-secondary">{task.text}</Text>
                </Pressable>
              )) : (
                <Text variant="caption" className="pb-1 pl-10">Holds nothing</Text>
              )}
            </View>
          );
        })}
      </ScrollView>
      {detail.sheets}
    </>
  );
}
