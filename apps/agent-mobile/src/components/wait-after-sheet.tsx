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
} from '@zero/agent-core';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { TextButton, WAITING_GLYPH } from '@/components/blocker-sheet';
import { Input } from '@/components/ui/input';
import { Sheet, SheetScrollView } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/cn';

export type WaitAfter = { project: Project; completed: Task };

// The completion toast's "Waiting…": what the Project waits for now, and which
// of its open Tasks that holds. With no open Tasks it asks for the next one.
export function WaitAfterSheet(props: {
  target: WaitAfter | null;
  data: BlockerData;
  replica: TaskdoReplica;
  onClose: () => void;
  onError: (message: string) => void;
}) {
  return (
    <Sheet open={props.target != null} onClose={props.onClose} size="expandable" contextBridge={null}>
      {props.target ? <WaitAfterForm {...props} target={props.target} /> : null}
    </Sheet>
  );
}

function WaitAfterForm({
  target,
  data,
  replica,
  onClose,
  onError,
}: {
  target: WaitAfter;
  data: BlockerData;
  replica: TaskdoReplica;
  onClose: () => void;
  onError: (message: string) => void;
}) {
  const { project, completed } = target;
  // The choices are fixed when the sheet opens, so the list does not jump while the user picks.
  const [choices] = useState(() => waitAfterChoices(data, completed));
  const [text, setText] = useState('');
  const [existing, setExisting] = useState<{ id: string; text: string } | null>(null);
  const [selected, setSelected] = useState(() => new Set(choices.preselected));
  const [nextTask, setNextTask] = useState('');
  const hasTasks = choices.tasks.length > 0;
  const ready = (text.trim() !== '' || existing != null) && (hasTasks ? selected.size > 0 : nextTask.trim() !== '');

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

  return (
    <SheetScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }}>
      <Text className="px-screen-x pb-2 text-[20px] font-semibold">
        What does {project.icon} {project.title} wait for now?
      </Text>
      <View className="mx-screen-x my-1 min-h-12 flex-row items-center gap-2 rounded-xl bg-surface-muted pl-3">
        <Text importantForAccessibility="no">{WAITING_GLYPH}</Text>
        <Input
          value={existing?.text ?? text}
          onChangeText={setText}
          editable={existing == null}
          placeholder="Waiting for…"
          accessibilityLabel="Waiting for"
          autoFocus
          className="min-h-12 flex-1"
          testID="wait-after-text"
        />
        {existing ? <TextButton label="Change" onPress={() => { setExisting(null); setText(''); }} /> : null}
      </View>

      {existing == null && text.trim() === '' && choices.reusable.length ? (
        <>
          <Text variant="caption" className="px-screen-x pb-1 pt-3 font-semibold">Or one you already wait for</Text>
          {choices.reusable.map((condition) => (
            <Pressable
              key={condition.id}
              accessibilityRole="button"
              accessibilityLabel={`Reuse ${condition.text}`}
              onPress={() => setExisting({ id: condition.id, text: condition.text })}
              className="min-h-12 flex-row items-center gap-3 px-screen-x py-2"
            >
              <Text importantForAccessibility="no" className="w-6 text-center">{WAITING_GLYPH}</Text>
              <Text className="min-w-0 flex-1 text-[15px]">{condition.text}</Text>
            </Pressable>
          ))}
        </>
      ) : null}

      {hasTasks ? (
        <>
          <Text variant="caption" className="px-screen-x pb-1 pt-3 font-semibold">Which tasks wait for it?</Text>
          {choices.tasks.map((task) => {
            const checked = selected.has(task.id);
            const reason = isBlocked(task, data) ? blockerLabel(openBlockers(task, data)[0], data, project.id) : null;
            return (
              <Pressable
                key={task.id}
                accessibilityRole="checkbox"
                accessibilityLabel={task.text}
                accessibilityState={{ checked }}
                onPress={() => toggle(task.id)}
                className="min-h-14 flex-row items-center gap-3 px-screen-x py-2"
              >
                <View className={cn(
                  'h-5 w-5 items-center justify-center rounded border-2',
                  checked ? 'border-accent bg-accent' : 'border-checkbox',
                )}>
                  {checked ? <Text className="text-[12px] font-bold text-on-accent">✓</Text> : null}
                </View>
                <View className="min-w-0 flex-1">
                  <Text className="text-[15px]">{task.text}</Text>
                  {reason ? <Text variant="caption" numberOfLines={1}>{reason}</Text> : null}
                </View>
              </Pressable>
            );
          })}
        </>
      ) : (
        <>
          <Text variant="caption" className="px-screen-x pb-1 pt-3 font-semibold">This Project has no open tasks</Text>
          <Text variant="caption" className="px-screen-x pb-2">
            Add the task that this wait holds back, so the Project knows its next step.
          </Text>
          <View className="mx-screen-x min-h-12 justify-center rounded-xl bg-surface-muted px-3">
            <Input
              value={nextTask}
              onChangeText={setNextTask}
              placeholder="Next task"
              accessibilityLabel="Next task"
              className="min-h-12"
              testID="wait-after-next-task"
            />
          </View>
        </>
      )}

      <View className="flex-row justify-end gap-2 px-screen-x pb-4 pt-3">
        <TextButton label="Cancel" onPress={onClose} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Save"
          accessibilityState={{ disabled: !ready }}
          disabled={!ready}
          onPress={save}
          testID="wait-after-save"
          className={cn('min-h-12 items-center justify-center rounded-full bg-accent px-5', !ready && 'opacity-40')}
        >
          <Text className="font-semibold text-on-accent">Save</Text>
        </Pressable>
      </View>
    </SheetScrollView>
  );
}
