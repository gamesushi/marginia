'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';

export type ThemeMode = 'light' | 'dark';
export type ThemeAccent =
  | 'neutral'
  | 'amber'
  | 'ocean'
  | 'violet'
  | 'rose'
  | 'forest'
  | 'sepia';

export const THEME_MODES: ThemeMode[] = ['light', 'dark'];
export const THEME_ACCENTS: ThemeAccent[] = [
  'neutral',
  'amber',
  'ocean',
  'violet',
  'rose',
  'forest',
  'sepia',
];

export const ACCENT_LABELS: Record<ThemeAccent, string> = {
  neutral: '中性',
  amber: '暖金',
  ocean: '海洋',
  violet: '紫罗兰',
  rose: '玫红',
  forest: '森林',
  sepia: '护眼',
};

// Representative color for the swatch dot in the picker UI.
export const ACCENT_SWATCH: Record<ThemeAccent, string> = {
  neutral: '#737373',
  amber: '#d97706',
  ocean: '#0ea5e9',
  violet: '#8b5cf6',
  rose: '#ec4899',
  forest: '#059669',
  sepia: '#a16207',
};

const MODE_KEY = 'margin-theme-mode';
const ACCENT_KEY = 'margin-theme-accent';
const LEGACY_KEY = 'margin-theme';

interface ThemeState {
  mode: ThemeMode;
  accent: ThemeAccent;
}

function readStored(fallbackMode: ThemeMode): ThemeState {
  if (typeof window === 'undefined') {
    return { mode: fallbackMode, accent: 'neutral' };
  }
  // Backward compatibility: old single-string theme in localStorage.
  try {
    const legacy = localStorage.getItem(LEGACY_KEY);
    if (legacy === 'light' || legacy === 'dark') {
      return { mode: legacy, accent: 'neutral' };
    }
    if (legacy === 'sepia') {
      return { mode: 'light', accent: 'sepia' };
    }
  } catch {
    /* ignore */
  }
  const m = localStorage.getItem(MODE_KEY);
  const a = localStorage.getItem(ACCENT_KEY);
  return {
    mode: m === 'light' || m === 'dark' ? m : fallbackMode,
    accent: THEME_ACCENTS.includes(a as ThemeAccent)
      ? (a as ThemeAccent)
      : 'neutral',
  };
}

function applyTheme(mode: ThemeMode, accent: ThemeAccent) {
  const root = document.documentElement;
  root.classList.remove(
    ...THEME_MODES,
    ...THEME_ACCENTS.map((a) => `accent-${a}`)
  );
  root.classList.add(mode, `accent-${accent}`);
  root.style.colorScheme = mode === 'dark' ? 'dark' : 'light';
}

interface ThemeContextValue {
  mode: ThemeMode;
  accent: ThemeAccent;
  setMode: (mode: ThemeMode) => void;
  setAccent: (accent: ThemeAccent) => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export function ThemeProvider({
  children,
  defaultMode = 'dark',
}: {
  children: React.ReactNode;
  defaultMode?: ThemeMode;
}) {
  // Start with defaults so SSR and the first client render agree — this avoids
  // a hydration mismatch. The real persisted choice is read in an effect after
  // mount, and the inline script below applies it before first paint anyway.
  const [state, setState] = useState<ThemeState>({
    mode: defaultMode,
    accent: 'neutral',
  });

  // After mount: load the persisted theme and reflect it in state. Deferred to
  // a microtask so the update is not a synchronous setState in the effect body.
  useEffect(() => {
    void Promise.resolve().then(() => setState(readStored(defaultMode)));
  }, [defaultMode]);

  // Keep <html> in sync with the current state (runs on mount + on change).
  useEffect(() => {
    applyTheme(state.mode, state.accent);
  }, [state.mode, state.accent]);

  const setMode = useCallback((mode: ThemeMode) => {
    setState((s) => ({ ...s, mode }));
    try {
      localStorage.setItem(MODE_KEY, mode);
    } catch {
      /* ignore */
    }
  }, []);

  const setAccent = useCallback((accent: ThemeAccent) => {
    setState((s) => ({ ...s, accent }));
    try {
      localStorage.setItem(ACCENT_KEY, accent);
    } catch {
      /* ignore */
    }
  }, []);

  // No-flash script: applied synchronously during HTML parse, before React
  // paints, so the correct theme class is on <html> from the very first frame.
  const noFlashScript = `(function() {
    try {
      var allowed = ['neutral','amber','ocean','violet','rose','forest','sepia'];
      var legacy = localStorage.getItem('${LEGACY_KEY}');
      var m = localStorage.getItem('${MODE_KEY}');
      var a = localStorage.getItem('${ACCENT_KEY}');
      if (legacy === 'light' || legacy === 'dark') { m = legacy; a = 'neutral'; }
      else if (legacy === 'sepia') { m = 'light'; a = 'sepia'; }
      else {
        if (m !== 'light' && m !== 'dark') m = '${defaultMode}';
        if (!allowed.includes(a)) a = 'neutral';
      }
      var r = document.documentElement;
      r.classList.add(m, 'accent-' + (a || 'neutral'));
      r.style.colorScheme = m === 'dark' ? 'dark' : 'light';
    } catch (e) {}
  })();`;

  return (
    <ThemeContext.Provider
      value={{
        mode: state.mode,
        accent: state.accent,
        setMode,
        setAccent,
      }}
    >
      <script dangerouslySetInnerHTML={{ __html: noFlashScript }} />
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return ctx;
}
