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
} from '@zero/agent-core';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Input } from '@/components/ui/input';
import { Sheet, SheetScrollView } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/cn';

export const WAITING_GLYPH = '⏳';
// Text presentation, so it never draws as an emoji.
export const AFTER_GLYPH = '↪\uFE0E';

const glyphOf = (blocker: TaskBlocker) => (blocker.kind === 'waiting' ? WAITING_GLYPH : AFTER_GLYPH);

// "Waits for": what a Task waits for, and one search field to add a Task, a
// Project, an open Waiting condition, or a new one written in prose.
export function BlockerSheet(props: {
  open: boolean;
  task: Task | null;
  data: BlockerData;
  replica: TaskdoReplica;
  today: string;
  onClose: () => void;
  onError: (message: string) => void;
}) {
  return (
    <Sheet open={props.open && props.task != null} onClose={props.onClose} size="expandable" contextBridge={null}>
      {props.task ? <BlockerPicker {...props} task={props.task} /> : null}
    </Sheet>
  );
}

function BlockerPicker({
  task,
  data,
  replica,
  today,
  onError,
}: {
  task: Task;
  data: BlockerData;
  replica: TaskdoReplica;
  today: string;
  onError: (message: string) => void;
}) {
  const [query, setQuery] = useState('');
  const sheet = useMemo(() => blockerSheet(data, task, query), [data, task, query]);
  const feedback = { replica, today, onError };
  const add = (blocker: TaskBlocker) => {
    setQuery('');
    addBlockerWithFeedback({ ...feedback, task, blocker });
  };
  const create = () => {
    if (!sheet.create) return;
    const text = sheet.create.text;
    setQuery('');
    void waitForNewWithFeedback({ ...feedback, task, text });
  };

  return (
    <SheetScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }}>
      <View className="gap-0.5 px-screen-x pb-2">
        <Text className="text-[20px] font-semibold">Waits for</Text>
        <Text variant="subtitle" numberOfLines={2}>{task.text}</Text>
      </View>

      {sheet.current.length ? (
        <View className="mx-screen-x mb-2 rounded-2xl bg-surface-muted">
          {sheet.current.map(({ blocker, label }, index) => (
            <View
              key={label + index}
              className={cn('min-h-12 flex-row items-center gap-2 pl-3', index > 0 && 'border-t border-divider')}
            >
              <Text importantForAccessibility="no">{glyphOf(blocker)}</Text>
              <Text className="min-w-0 flex-1 text-[15px]">{label}</Text>
              {blocker.kind === 'waiting' ? (
                <TextButton
                  label="Resolve"
                  accessibilityLabel={`Resolve ${label}`}
                  onPress={() => { void resolveWithUndo({ ...feedback, conditionId: blocker.conditionId }); }}
                />
              ) : null}
              <TextButton
                label="Remove"
                accessibilityLabel={`Remove ${label}`}
                onPress={() => removeBlockerWithUndo({ ...feedback, task, blocker })}
              />
            </View>
          ))}
        </View>
      ) : null}

      {sheet.above ? (
        <OptionRow
          glyph={AFTER_GLYPH}
          title="After the task above"
          caption={sheet.above.text}
          primary
          testID="blocker-above"
          onPress={() => add({ kind: 'task', taskId: sheet.above!.taskId })}
        />
      ) : null}

      <View className="mx-screen-x my-2 min-h-12 justify-center rounded-xl bg-surface-muted px-3">
        <Input
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={create}
          placeholder="Something to happen, or a task"
          accessibilityLabel="What it waits for"
          returnKeyType="done"
          autoCorrect={false}
          className="min-h-12"
          testID="blocker-query"
        />
      </View>

      {sheet.create ? (
        <OptionRow
          glyph={WAITING_GLYPH}
          title={`Wait for “${sheet.create.text}”`}
          caption="Resolve it by hand when it happens"
          primary
          testID="blocker-create"
          onPress={create}
        />
      ) : null}
      {sheet.heading ? (
        <Text variant="caption" className="px-screen-x pb-1 pt-3 font-semibold">{sheet.heading}</Text>
      ) : null}
      {sheet.options.map((option) => (
        <BlockerOptionRow key={`${option.kind}:${option.title}`} option={option} onPick={add} />
      ))}
      {sheet.hint ? <Text variant="caption" className="px-screen-x py-3">{sheet.hint}</Text> : null}
      <View className="h-4" />
    </SheetScrollView>
  );
}

function BlockerOptionRow({ option, onPick }: { option: BlockerOption; onPick: (blocker: TaskBlocker) => void }) {
  return (
    <OptionRow
      glyph={option.kind === 'waiting' ? WAITING_GLYPH : AFTER_GLYPH}
      title={option.title}
      caption={option.refusal ?? option.caption}
      disabled={option.refusal != null}
      onPress={() => onPick(option.blocker)}
    />
  );
}

function OptionRow({
  glyph,
  title,
  caption,
  primary = false,
  disabled = false,
  testID,
  onPress,
}: {
  glyph: string;
  title: string;
  caption?: string | null;
  primary?: boolean;
  disabled?: boolean;
  testID?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={caption ? `${title}, ${caption}` : title}
      accessibilityState={{ disabled }}
      disabled={disabled}
      testID={testID}
      onPress={onPress}
      className={cn('min-h-14 flex-row items-center gap-3 px-screen-x py-2', disabled && 'opacity-45')}
    >
      <Text importantForAccessibility="no" className="w-6 text-center text-[18px]">{glyph}</Text>
      <View className="min-w-0 flex-1">
        <Text className={cn('text-[15px]', primary && 'font-semibold')} numberOfLines={2}>{title}</Text>
        {caption ? <Text variant="caption" numberOfLines={1}>{caption}</Text> : null}
      </View>
    </Pressable>
  );
}

export function TextButton({ label, accessibilityLabel, onPress }: {
  label: string;
  accessibilityLabel?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      className="min-h-12 min-w-12 items-center justify-center px-2"
    >
      <Text variant="caption" className="font-semibold text-accent">{label}</Text>
    </Pressable>
  );
}
