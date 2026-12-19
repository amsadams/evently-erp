"use client";
import { create } from "zustand";

/**
 * Device session (separate from the ERP data). "Remember me" keeps it in localStorage, otherwise sessionStorage,
 * so closing the tab signs the user out. A production backend would use an httpOnly, SameSite cookie instead.
 */
export interface Session { userId: string; issuedAt: number; lastActive: number; remember: boolean; id: string }
const KEY = "evently-session";

function load(): Session | null {
  if (typeof window === "undefined") return null;
  for (const store of [sessionStorage, localStorage]) {
    try { const raw = store.getItem(KEY); if (raw) return JSON.parse(raw) as Session; } catch { /* ignore */ }
  }
  return null;
}
function save(s: Session | null) {
  try {
    sessionStorage.removeItem(KEY); localStorage.removeItem(KEY);
    if (s) (s.remember ? localStorage : sessionStorage).setItem(KEY, JSON.stringify(s));
  } catch { /* storage unavailable */ }
}

interface SessionState { session: Session | null; loaded: boolean; signedOutReason: string; load: () => void; set: (s: Session | null, reason?: string) => void; touch: () => void }

export const useSession = create<SessionState>((set, get) => ({
  session: null, loaded: false, signedOutReason: "",
  load: () => set({ session: load(), loaded: true }),
  set: (s, reason = "") => { save(s); set({ session: s, signedOutReason: reason }); },
  touch: () => {
    const s = get().session; if (!s) return;
    const now = Date.now();
    if (now - s.lastActive < 15_000) return; // throttle writes
    const next = { ...s, lastActive: now }; save(next); set({ session: next });
  },
}));
