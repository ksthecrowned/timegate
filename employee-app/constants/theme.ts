/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * Based on dashboard design system with la charte TimeGate (docs/marque) : Nuit, Azur, Ciel, Corail.
 *
 * Dashboard login CTA: linear-gradient left→right from primary → secondary.
 */

/** Dashboard `@theme` tokens — keep in sync with `dashboard/app/globals.css`. */
export const Brand = {
  primary: '#1273eb',
  secondary: '#0b4db3',
  accent: '#6fb0ff',
  nuit: '#0b1f4b',
  ciel: '#cfe4ff',
  corail: '#ff5a3c',
} as const;

export const Colors = {
  light: {
    // Primary colors from dashboard
    primary: Brand.primary,
    secondary: Brand.secondary,
    accent: Brand.accent,

    // Surface colors
    background: '#f7faff',
    surface: '#eef5ff',
    surfaceCard: '#ffffff',
    surfaceMuted: '#dceaff',
    surfaceDark: '#081633',
    surfaceCardDark: '#0e2046',
    surfaceElevatedDark: '#152c5c',

    // Text colors
    text: '#0b1f4b', // Nuit
    textSecondary: '#4a5a7d', // stronger for AA on white
    textMuted: '#64748b',

    // Border
    border: '#dceaff',
    borderDark: '#264277',

    // Semantic
    success: '#059669',
    successSoft: 'rgba(5, 150, 105, 0.12)',
    warning: '#d97706',
    warningSoft: 'rgba(217, 119, 6, 0.12)',
    danger: '#dc2626',
    dangerSoft: 'rgba(220, 38, 38, 0.12)',
    info: '#0b4db3',
    infoSoft: 'rgba(18, 115, 235, 0.12)',
  },
  dark: {
    primary: '#4f9bff',
    secondary: '#93c3ff',
    accent: '#cfe4ff',

    background: '#081633',
    surface: '#0e2046',
    surfaceCard: '#0e2046',
    surfaceMuted: '#264277',
    surfaceDark: '#081633',
    surfaceCardDark: '#081633',
    surfaceElevatedDark: '#0e2046',

    text: '#f8fafc',
    textSecondary: '#cfe4ff',
    textMuted: '#9db4dc',

    border: '#264277',
    borderDark: '#3d5c96',

    success: '#34d399',
    successSoft: 'rgba(52, 211, 153, 0.15)',
    warning: '#fbbf24',
    warningSoft: 'rgba(251, 191, 36, 0.15)',
    danger: '#f87171',
    dangerSoft: 'rgba(248, 113, 113, 0.15)',
    info: '#6fb0ff',
    infoSoft: 'rgba(111, 176, 255, 0.18)',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

/**
 * Aliases that map legacy / convenience keys to canonical Colors fields.
 * `useTheme` merges these into the returned object so existing screens
 * can use `theme.tint` / `theme.backgroundElement` without breaking.
 */
export const ThemeAliases = {
  tint: 'primary',
  bg: 'background',
  backgroundElement: 'surfaceCard',
  backgroundElementDark: 'surfaceCardDark',
  backgroundSelected: 'surfaceMuted',
  backgroundSelectedDark: 'surfaceElevatedDark',
} as const;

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
  11: 44,
  12: 48,
  14: 56,
  16: 64,
  20: 80,
  24: 96,
  28: 112,
  32: 128,
  36: 144,
  40: 160,
  44: 176,
  48: 192,
  52: 208,
  56: 224,
  60: 240,
  64: 256,
  72: 288,
  80: 320,
  96: 384,
  /** Semantic aliases (Tailwind-like). */
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  /** Legacy Expo template aliases */
  half: 4,
  two: 8,
  three: 12,
  four: 16,
  five: 20,
} as const;

export const BottomTabInset = 16;
export const MaxContentWidth = 800;

/** Touch target minimum (WCAG / Apple HIG). */
export const MinTouchTarget = 44;

export const Radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  full: 999,
} as const;

/** Dégradé des boutons principaux, identique en clair et en sombre pour garder le texte blanc lisible. */
export const PRIMARY_CTA_GRADIENT = [Brand.primary, Brand.secondary] as const;
