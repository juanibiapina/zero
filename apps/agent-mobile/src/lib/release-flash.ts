import { RELEASE_FLASH_MS, releaseFlashStart, subscribeReleased } from '@zero/agent-core';
import { useEffect } from 'react';
import {
  Easing,
  ReduceMotion,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

// The accent tint a released Task's row fades out of, once, in the list it
// lands in. Reduce motion skips it; the toast still says where the Task went.
export function useReleaseFlash(id: string): SharedValue<number> {
  const tint = useSharedValue(0);
  const reduced = useReducedMotion();
  useEffect(() => {
    if (reduced) return;
    const run = () => {
      const at = releaseFlashStart(id);
      if (at == null) return;
      const left = Math.max(0, RELEASE_FLASH_MS - (Date.now() - at));
      tint.set(left / RELEASE_FLASH_MS);
      tint.set(withTiming(0, { duration: left, easing: EASE_OUT, reduceMotion: ReduceMotion.System }));
    };
    run();
    return subscribeReleased(run);
  }, [id, reduced, tint]);
  return tint;
}
