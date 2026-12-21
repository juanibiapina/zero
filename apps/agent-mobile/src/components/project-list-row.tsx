import { type Project, type ProjectStatusContext } from '@zero/agent-core';
import { View } from 'react-native';

import { AFTER_GLYPH, WAITING_GLYPH } from '@/components/blocker-sheet';
import { ListRow } from '@/components/ui/list-row';
import { Text } from '@/components/ui/text';

// The shared Project row used by the Projects list and Home's all-clear view:
// the title over the status caption ("2 to do · 1 blocked", the reasons a
// Waiting Project waits for, "Add the next step").
export function ProjectListRow({
  project,
  context,
  onPress,
}: {
  project: Project;
  context: ProjectStatusContext;
  onPress: () => void;
}) {
  const icon = (
    <View className="w-[22px] items-center">
      <Text className="text-[20px]">{project.icon}</Text>
    </View>
  );
  const glyph = context.reasonKind === 'waiting' ? WAITING_GLYPH : context.reasonKind === 'after' ? AFTER_GLYPH : null;

  return (
    <ListRow
      leading={icon}
      accessibilityLabel={`${project.title}, ${context.status === 'waiting' ? 'Waiting: ' : ''}${context.rowLabel}`}
      onPress={onPress}
      className="min-h-12"
    >
      <View className="gap-0.5">
        <Text>{project.title}</Text>
        <Text variant="caption" numberOfLines={1}>
          {glyph ? `${glyph} ` : ''}{context.rowLabel}
        </Text>
      </View>
    </ListRow>
  );
}
