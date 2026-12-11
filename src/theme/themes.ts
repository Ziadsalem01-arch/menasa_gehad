export type ThemeId = 'dark' | 'light' | 'minimal-monochrome';

export interface ThemePreviewPalette {
  canvas: string;
  sidebar: string;
  card: string;
  elevated: string;
  border: string;
  textPrimary: string;
  textMuted: string;
  accent: string;
  accentFg: string;
  dockBg: string;
  dockPill: string;
}

export interface ThemeDefinition {
  id: ThemeId;
  nameAr: string;
  nameEn: string;
  description: string;
  colorScheme: 'dark' | 'light';
  tokens: Record<string, string>;
  preview: ThemePreviewPalette;
}

/**
 * Central Design Tokens & Extensible Theme Registry.
 * Add new themes by registering an entry here and corresponding surface rules in index.css.
 */
export const THEME_REGISTRY: Record<ThemeId, ThemeDefinition> = {
  dark: {
    id: 'dark',
    nameAr: 'الوضع الداكن',
    nameEn: 'Dark Mode',
    description: 'المظهر الداكن الأساسي للمنصة بتباين واضح ولمسات زرقاء.',
    colorScheme: 'dark',
    tokens: {
      '--bg-main': '#131314',
      '--bg-secondary': '#1A1B1D',
      '--surface': '#202124',
      '--surface-elevated': '#282A2D',
      '--blue-primary': '#2563EB',
      '--blue-accent': '#8AB4F8',
      '--blue-highlight': '#8AB4F8',
      '--text-primary': '#EAECEF',
      '--text-secondary': '#A6ABB2',
      '--text-muted': '#787D85',
      '--border-subtle': '#313337',
      '--success': '#34D399',
      '--warning': '#FBBF24',
      '--danger': '#F87171',
    },
    preview: {
      canvas: '#131314',
      sidebar: '#1A1B1D',
      card: '#202124',
      elevated: '#282A2D',
      border: '#313337',
      textPrimary: '#EAECEF',
      textMuted: '#A6ABB2',
      accent: '#2563EB',
      accentFg: '#FFFFFF',
      dockBg: '#1A1B1D',
      dockPill: 'rgba(37, 99, 235, 0.25)',
    },
  },
  light: {
    id: 'light',
    nameAr: 'الوضع الفاتح',
    nameEn: 'Light Mode',
    description: 'خلفية نهارية فاتحة ومريحة للقراءة الطويلة مع إضاءة عالية.',
    colorScheme: 'light',
    tokens: {
      '--bg-main': '#F4F6F9',
      '--bg-secondary': '#FFFFFF',
      '--surface': '#F8FAFC',
      '--surface-elevated': '#EEF2F7',
      '--blue-primary': '#2563EB',
      '--blue-accent': '#1D4ED8',
      '--blue-highlight': '#1D4ED8',
      '--text-primary': '#0F172A',
      '--text-secondary': '#475569',
      '--text-muted': '#64748B',
      '--border-subtle': '#D5DCE6',
      '--success': '#059669',
      '--warning': '#B45309',
      '--danger': '#DC2626',
    },
    preview: {
      canvas: '#F4F6F9',
      sidebar: '#FFFFFF',
      card: '#F8FAFC',
      elevated: '#EEF2F7',
      border: '#D5DCE6',
      textPrimary: '#0F172A',
      textMuted: '#475569',
      accent: '#2563EB',
      accentFg: '#FFFFFF',
      dockBg: '#FFFFFF',
      dockPill: 'rgba(37, 99, 235, 0.14)',
    },
  },
  'minimal-monochrome': {
    id: 'minimal-monochrome',
    nameAr: 'الوضع البسيط',
    nameEn: 'Minimal Monochrome',
    description: 'خلفية داكنة عميقة بدرجات الأسود والفحمي مع اللون الأزرق كلون أساسي.',
    colorScheme: 'dark',
    tokens: {
      '--bg-main': '#09090B',
      '--bg-secondary': '#0E0E0E',
      '--surface': '#181818',
      '--surface-elevated': '#292929',
      '--blue-primary': '#2563EB',
      '--blue-accent': '#8AB4F8',
      '--blue-highlight': '#8AB4F8',
      '--text-primary': '#FEFEFE',
      '--text-secondary': '#A0A0A0',
      '--text-muted': '#777777',
      '--border-subtle': '#242424',
      '--success': '#34D399',
      '--warning': '#FBBF24',
      '--danger': '#F87171',
    },
    preview: {
      canvas: '#09090B',
      sidebar: '#0E0E0E',
      card: '#181818',
      elevated: '#292929',
      border: '#242424',
      textPrimary: '#FEFEFE',
      textMuted: '#A0A0A0',
      accent: '#2563EB',
      accentFg: '#FFFFFF',
      dockBg: '#121212',
      dockPill: 'rgba(37, 99, 235, 0.28)',
    },
  },
};

export const THEME_LIST: ThemeDefinition[] = [
  THEME_REGISTRY.dark,
  THEME_REGISTRY.light,
  THEME_REGISTRY['minimal-monochrome'],
];

export type ThemeScope =
  | { role: 'guest' }
  | { role: 'admin' }
  | { role: 'student'; studentId: string };

export function normalizeStoredThemeId(value: string | null | undefined): ThemeId | null {
  if (value === 'dark' || value === 'light' || value === 'minimal-monochrome') {
    return value;
  }
  if (value === 'soft-elegant') {
    return 'minimal-monochrome';
  }
  return null;
}

export function isValidThemeId(value: string | null | undefined): value is ThemeId {
  return value === 'dark' || value === 'light' || value === 'minimal-monochrome';
}

export function getThemeScopeKey(scope: ThemeScope): string {
  if (scope.role === 'admin') return 'admin';
  if (scope.role === 'student') return `student:${scope.studentId}`;
  return 'guest';
}

export function getThemeStorageKey(scope: ThemeScope): string {
  if (scope.role === 'admin') return 'gehad_theme_v2_admin';
  if (scope.role === 'student') return `gehad_theme_v2_student_${scope.studentId}`;
  return 'gehad_theme_v2_guest';
}

export function getSystemPreferredTheme(): ThemeId {
  try {
    if (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: light)').matches
    ) {
      return 'light';
    }
  } catch {
    // Fallback to dark when matchMedia is unavailable
  }
  return 'dark';
}

export function loadThemeForScope(scope: ThemeScope): {
  theme: ThemeId;
  isExplicit: boolean;
} {
  try {
    const key = getThemeStorageKey(scope);
    const stored = normalizeStoredThemeId(window.localStorage.getItem(key));
    if (stored) {
      return { theme: stored, isExplicit: true };
    }

    if (scope.role === 'guest') {
      const legacy = normalizeStoredThemeId(window.localStorage.getItem('gehad_theme'));
      if (legacy) {
        return { theme: legacy, isExplicit: true };
      }
    }
  } catch {
    // Ignore storage read restrictions
  }

  return {
    theme: getSystemPreferredTheme(),
    isExplicit: false,
  };
}

export function saveThemeForScope(scope: ThemeScope, theme: ThemeId): void {
  try {
    window.localStorage.setItem(getThemeStorageKey(scope), theme);
    if (scope.role === 'guest') {
      window.localStorage.setItem('gehad_theme', theme);
    }
  } catch {
    // Ignore storage quota or privacy restrictions
  }
}

export function applyThemeToDocument(theme: ThemeId): void {
  const def = THEME_REGISTRY[theme] || THEME_REGISTRY.dark;
  const root = document.documentElement;

  root.setAttribute('data-theme', def.id);
  root.classList.toggle('dark', def.colorScheme === 'dark');
  root.classList.toggle('light-mode', def.id === 'light');
  root.classList.toggle('minimal-monochrome-mode', def.id === 'minimal-monochrome');
  root.style.colorScheme = def.colorScheme;

  for (const [tokenName, tokenValue] of Object.entries(def.tokens)) {
    root.style.setProperty(tokenName, tokenValue);
  }
}

export function getNextTheme(current: ThemeId): ThemeId {
  const idx = THEME_LIST.findIndex((item) => item.id === current);
  if (idx === -1) return 'dark';
  return THEME_LIST[(idx + 1) % THEME_LIST.length].id;
}
