/**
 * Palette alignée sur le dashboard et l'employee-app.
 * Charte TimeGate : Nuit `#0b1f4b`, Azur `#1273eb`, Ciel `#cfe4ff`, Corail `#ff5a3c`.
 * CTA : dégradé primary → secondary (même que login dashboard).
 * C'est la seule source de vérité pour les couleurs du kiosque.
 */

export type ColorScheme = "light" | "dark";

export const palette = {
  // Primary — dashboard `@theme`
  nuit: "#0b1f4b",
  azur: "#1273eb",
  azurDark: "#0b4db3",
  azurLight: "#6fb0ff",
  ciel: "#cfe4ff",
  corail: "#ff5a3c",

  // Surfaces (dark mode — kiosque est toujours sombre pour cohérence hardware)
  bgDeep: "#050f28", // fond derrière la caméra
  bg: "#0b1f4b", // surface principale
  surface: "#142d62", // cards / inputs
  surfaceMuted: "#264277", // hover / selected
  surfaceElevated: "#1a3672", // card élevée
  border: "#264277",
  borderStrong: "#3d5c96",

  // Surfaces (light mode — fallback si jamais)
  bgLight: "#ffffff",
  surfaceLight: "#eef5ff",
  borderLight: "#dceaff",

  // Text
  text: "#f8fafc",
  textSecondary: "#cfe4ff",
  textMuted: "#9db4dc",
  textDark: "#0b1f4b",

  // Semantic
  success: "#10b981",
  successSoft: "rgba(16, 185, 129, 0.15)",
  successBorder: "rgba(16, 185, 129, 0.4)",
  successText: "#6ee7b7",
  error: "#ef4444",
  errorSoft: "rgba(239, 68, 68, 0.15)",
  errorBorder: "rgba(239, 68, 68, 0.4)",
  errorText: "#fca5a5",
  warn: "#f59e0b",
  warnSoft: "rgba(245, 158, 11, 0.15)",
  warnText: "#fde68a",
  info: "#6fb0ff",
  infoSoft: "rgba(18, 115, 235, 0.2)",
} as const;

export const colors = {
  // Always-dark scheme: le kioske est un appareil mural, on garde le thème
  // sombre en permanence pour économiser l'écran et garder le contraste
  // avec l'environnement de bureau.
  ...palette,
  bgTop: palette.bgDeep,
  bgBottom: palette.bg,
  accent: palette.azur,
  accentLight: palette.azurLight,
  /** Dashboard login CTA: from-primary to-secondary */
  buttonStart: palette.azur,
  buttonEnd: palette.azurDark,
  frame: "rgba(248, 250, 252, 0.85)",
  scrim: "rgba(5, 15, 40, 0.65)",
  scrimSoft: "rgba(5, 15, 40, 0.35)",
} as const;

export const lightTheme = {
  bg: palette.bgLight,
  surface: palette.surfaceLight,
  border: palette.borderLight,
  text: palette.textDark,
  textSecondary: "#4a5a7d",
  primary: palette.azur,
  primaryPressed: palette.azurDark,
  secondary: palette.azurDark,
  buttonStart: palette.azur,
  buttonEnd: palette.azurDark,
  accentLine: palette.azur,
  success: palette.success,
  error: palette.error,
};

export const darkTheme = {
  bg: palette.bg,
  surface: palette.surface,
  border: palette.border,
  text: palette.text,
  textSecondary: palette.textSecondary,
  textMuted: palette.textMuted,
  primary: palette.azur,
  primaryPressed: palette.azurDark,
  accent: palette.azurLight,
  success: palette.success,
  error: palette.error,
  buttonStart: palette.azur,
  buttonEnd: palette.azurDark,
  frame: colors.frame,
};

/** Spacing aligned on the employee-app scale (4-pt grid). */
export const Spacing = {
  px: 1,
  0: 0,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  7: 28,
  8: 32,
  9: 36,
  10: 40,
  12: 48,
  16: 64,
  20: 80,
} as const;

export const Radius = {
  sm: 6,
  md: 10,
  lg: 14,
  xl: 20,
  pill: 999,
} as const;
