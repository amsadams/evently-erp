import type { PersistStorage, StorageValue } from "zustand/middleware";

/**
 * localStorage adapter for the demo database.
 * - Coalesces bursts of changes into one write (serialising the whole dataset on every keystroke froze slow phones).
 * - Skips writes that would not change anything, so open tabs never trigger each other in a loop.
 * - Flushes when the page is hidden or closed, and reports a full/blocked storage instead of losing data silently.
 */
const WRITE_DELAY_MS = 150;

export function createCoalescedStorage<S>(): PersistStorage<S> {
  let pending: { name: string; value: StorageValue<S> } | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let last: string | null = null;

  const flush = () => {
    if (timer) { clearTimeout(timer); timer = null; }
    if (!pending) return;
    const { name, value } = pending;
    pending = null;
    try {
      const raw = JSON.stringify(value);
      if (raw === last) return;
      localStorage.setItem(name, raw);
      last = raw;
    } catch (e) {
      window.dispatchEvent(new CustomEvent("erp:storage-error", { detail: String((e as Error)?.message ?? e) }));
    }
  };

  if (typeof window !== "undefined") {
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flush(); });
  }

  return {
    getItem: (name) => {
      flush(); // never read behind an unsaved local change
      try {
        const raw = localStorage.getItem(name);
        last = raw;
        return raw ? (JSON.parse(raw) as StorageValue<S>) : null;
      } catch { return null; }
    },
    setItem: (name, value) => {
      if (typeof window === "undefined") return;
      pending = { name, value };
      timer ??= setTimeout(flush, WRITE_DELAY_MS);
    },
    removeItem: (name) => { pending = null; last = null; try { localStorage.removeItem(name); } catch { /* storage blocked */ } },
  };
}
