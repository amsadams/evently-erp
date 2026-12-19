"use client";
import { create } from "zustand";

export type ThemeId = "violet" | "maroon" | "emerald" | "ocean" | "graphite" | "rose";
export type ThemeMode = "light" | "dark" | "system";

export const THEMES: { id: ThemeId; name: string; description: string; swatches: [string, string, string] }[] = [
  { id: "violet", name: "Violet", description: "Clean neutral with a violet accent (default)", swatches: ["#6d4aff", "#f7f8fc", "#182033"] },
  { id: "maroon", name: "Ivory & Maroon", description: "Warm ivory canvas with a deep maroon accent", swatches: ["#7a1f2b", "#f8f3ea", "#2a1612"] },
  { id: "emerald", name: "Sage & Emerald", description: "Calm sage neutrals with emerald", swatches: ["#0f7a5a", "#f4f7f5", "#14231c"] },
  { id: "ocean", name: "Navy & Sky", description: "Corporate navy accent", swatches: ["#1e4fa3", "#f5f8fc", "#0f1e36"] },
  { id: "graphite", name: "Graphite & Gold", description: "Monochrome with an antique-gold accent", swatches: ["#8c6410", "#f6f6f4", "#1c1c1a"] },
  { id: "rose", name: "Blush & Rose", description: "Soft blush with rose accents for wedding teams", swatches: ["#b4325c", "#fbf6f7", "#2b1720"] },
];

import { THEME_STORAGE_KEY } from "./theme-boot";
export { THEME_STORAGE_KEY };

interface ThemeState { theme: ThemeId; mode: ThemeMode; resolvedDark: boolean; set: (p: Partial<{ theme: ThemeId; mode: ThemeMode }>) => void }

function read(): { theme: ThemeId; mode: ThemeMode } {
  try { const p = JSON.parse(localStorage.getItem(THEME_STORAGE_KEY) || "{}"); return { theme: p.theme ?? "violet", mode: p.mode ?? "system" }; } catch { return { theme: "violet", mode: "system" }; }
}
const systemDark = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches;

export function applyTheme(theme: ThemeId, mode: ThemeMode): boolean {
  const dark = mode === "dark" || (mode === "system" && !!systemDark());
  if (typeof document === "undefined") return dark;
  const h = document.documentElement;
  h.setAttribute("data-theme", theme);
  h.classList.toggle("dark", dark);
  const bg = getComputedStyle(h).getPropertyValue("--surface").trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", bg || "#ffffff");
  return dark;
}

export const useTheme = create<ThemeState>((set, get) => ({
  theme: "violet", mode: "system", resolvedDark: false,
  set: (p) => {
    const next = { theme: p.theme ?? get().theme, mode: p.mode ?? get().mode };
    try { localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(next)); } catch { /* private mode */ }
    set({ ...next, resolvedDark: applyTheme(next.theme, next.mode) });
  },
}));

/** Call once on the client: syncs the store with storage and follows OS changes in "system" mode. */
export function initTheme() {
  const p = read();
  useTheme.setState({ ...p, resolvedDark: applyTheme(p.theme, p.mode) });
  const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
  const on = () => { const s = useTheme.getState(); if (s.mode === "system") useTheme.setState({ resolvedDark: applyTheme(s.theme, "system") }); };
  mq?.addEventListener?.("change", on);
  return () => mq?.removeEventListener?.("change", on);
}
