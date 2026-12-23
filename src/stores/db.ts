"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { produce, type Draft } from "immer";
import type { DB } from "@/types";
import { buildDemoDB } from "@/mock-data";
import { extendSeed } from "@/mock-data/seed-extra";
import { createCoalescedStorage } from "./storage";

/**
 * Local demo "database". All UI reads go through hooks on this store and all writes go through
 * `src/services/*`. To connect a real backend, replace the service implementations — the UI is not
 * coupled to browser storage.
 */
export interface DBState extends DB {
  currentUserId: string;
  hydrated: boolean;
}

export const STORAGE_KEY = "evently-erp-demo-v2";

const DB_KEYS: (keyof DB)[] = [
  "settings", "roles", "users", "departments", "eventTypes", "clients", "communications", "leads", "events", "vendors", "catalogue",
  "assignments", "bills", "quotations", "salesOrders", "invoices", "payments", "expenses", "tasks", "inventory", "allocations",
  "movements", "notifications", "audit", "documents",
  "credentials", "attendance", "incentiveRules", "incentives", "meetings", "priceLists", "venues", "guests", "runOfShow", "feedback", "dashboardLayouts", "rentalBookings",
];

export const useDB = create<DBState>()(
  persist(
    () => ({ ...buildDemoDB(), currentUserId: "u2", hydrated: false as boolean }),
    {
      name: STORAGE_KEY,
      version: 3,
      // Older saves lack the v3 collections/settings: keep the saved data and fill the gaps from defaults.
      migrate: (persisted) => persisted as DBState,
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<DBState>;
        if (!p.settings) return current;
        const merged = { ...current, ...p } as DBState;
        for (const k of DB_KEYS) if (p[k] === undefined) (merged as unknown as Record<string, unknown>)[k] = undefined;
        const upgraded = extendSeed(merged as unknown as DB);
        return { ...current, ...(upgraded as unknown as DBState), currentUserId: current.currentUserId, hydrated: current.hydrated };
      },
      storage: createCoalescedStorage<DBState>(),
      skipHydration: true,
      partialize: (s) => {
        // The signed-in user belongs to the device session, not the shared data: storing it here made two
        // open windows with different users overwrite each other endlessly.
        const out: Record<string, unknown> = {};
        for (const k of DB_KEYS) out[k] = s[k];
        return out as unknown as DBState;
      },
      onRehydrateStorage: () => () => { markHydrated(); },
    },
  ),
);

function markHydrated() {
  if (!useDB.getState().hydrated) useDB.setState({ hydrated: true });
}

export function hydrateDB() {
  Promise.resolve(useDB.persist.rehydrate()).finally(markHydrated);
}

/** True when this device already holds a saved workspace (as opposed to a first-time visitor on a public page). */
export function hasSavedWorkspace(): boolean {
  try { return !!localStorage.getItem(STORAGE_KEY); } catch { return false; }
}

export function snapshotDB(): DB {
  const s = useDB.getState();
  const out = {} as Record<string, unknown>;
  for (const k of DB_KEYS) out[k] = s[k];
  return out as unknown as DB;
}

/** Run an immer mutation against the database state. */
export function mutate(fn: (draft: Draft<DBState>) => void) {
  const prev = useDB.getState();
  const next = produce(prev, fn);
  if (next !== prev) useDB.setState(next); // nothing changed: no save, no re-render
}

export function resetDemoData() {
  useDB.setState((s) => ({ ...buildDemoDB(), currentUserId: s.currentUserId }));
}
