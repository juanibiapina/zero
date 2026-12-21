import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { useReleaseFlash } from '@/lib/release-flash';

// The accent tint behind a released Task's row. Render it behind the row's content.
export function ReleaseTint({ id }: { id: string }) {
  const flash = useReleaseFlash(id);
  const style = useAnimatedStyle(() => ({ opacity: flash.get() }));
  return (
    <Animated.View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, style]}
      className="bg-accent-soft"
    />
  );
}
