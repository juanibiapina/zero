// Which Tasks were just released, so the list they land in can flash them once.
// Release feedback marks them; each surface reads the mark when it renders a row.
export const RELEASE_FLASH_MS = 1600;

const released = new Map<string, number>();
const listeners = new Set<() => void>();

export function markReleased(ids: readonly string[], now = Date.now()): void {
  if (!ids.length) return;
  for (const id of ids) released.set(id, now);
  for (const listener of listeners) listener();
}

// When the Task's flash started, or null when it is not flashing now.
export function releaseFlashStart(id: string, now = Date.now()): number | null {
  const at = released.get(id);
  if (at == null) return null;
  if (now - at >= RELEASE_FLASH_MS) {
    released.delete(id);
    return null;
  }
  return at;
}

export function subscribeReleased(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
