// Accent palettes. The actual color values live in index.css under
// [data-accent="<id>"]; the swatch colors here are only for the picker preview.
// Every primary is dark enough to carry white text, so no per-palette contrast
// handling is needed.
export const ACCENTS = [
  { id: "green", primary: "#2f8f5b", accent: "#e8a33d" },
  { id: "blue", primary: "#2563c9", accent: "#e8a33d" },
  { id: "violet", primary: "#6d4ad1", accent: "#e8a33d" },
  { id: "rose", primary: "#c63f6d", accent: "#e8a33d" },
  { id: "teal", primary: "#0d7d72", accent: "#f0894d" },
  { id: "terracotta", primary: "#c85a32", accent: "#2f9b8e" },
] as const;

export type Accent = (typeof ACCENTS)[number]["id"];
export const ACCENT_IDS = ACCENTS.map((a) => a.id) as Accent[];

export type ThemeMode = "light" | "dark" | "system";
export const THEME_MODES: ThemeMode[] = ["light", "dark", "system"];

export const DEFAULT_ACCENT: Accent = "green";
export const DEFAULT_THEME: ThemeMode = "system";

const DARK_QUERY = "(prefers-color-scheme: dark)";

export function resolveTheme(mode: ThemeMode): "light" | "dark" {
  if (mode === "system") {
    return window.matchMedia(DARK_QUERY).matches ? "dark" : "light";
  }
  return mode;
}

/** Apply accent + resolved light/dark to <html> via data attributes. */
export function applyAppearance(accent: Accent, mode: ThemeMode): void {
  const root = document.documentElement;
  root.dataset.accent = accent;
  root.dataset.theme = resolveTheme(mode);
}

/** Subscribe to OS light/dark changes. Returns an unsubscribe function. */
export function onSystemThemeChange(cb: () => void): () => void {
  const mq = window.matchMedia(DARK_QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
