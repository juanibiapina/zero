import { RELEASE_FLASH_MS, releaseFlashStart, subscribeReleased } from "@zero/agent-core";
import { useEffect, useState } from "react";

// Whether the Task's row should carry the release-flash class right now.
export function useReleaseFlash(id: string): boolean {
  const [flashing, setFlashing] = useState(() => releaseFlashStart(id) != null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = () => {
      const at = releaseFlashStart(id);
      if (at == null) return;
      setFlashing(true);
      clearTimeout(timer);
      timer = setTimeout(() => setFlashing(false), Math.max(0, RELEASE_FLASH_MS - (Date.now() - at)));
    };
    run();
    const stop = subscribeReleased(run);
    return () => { stop(); clearTimeout(timer); };
  }, [id]);
  return flashing;
}
