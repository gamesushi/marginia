'use client';

import { useState, useCallback } from 'react';
import { useHydrated } from '@/hooks/use-hydrated';
import type { ReaderSettings } from '@/lib/types';

const STORAGE_KEY = 'margin-reader-settings';

const DEFAULT_SETTINGS: ReaderSettings = {
  fontSize: 18,
  sepiaReading: false,
  lineHeight: 1.8,
  fontFamily: 'serif',
};

function loadSettings(): ReaderSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored) as Partial<ReaderSettings>;
      return { ...DEFAULT_SETTINGS, ...parsed };
    }
  } catch {
    // ignore parse errors
  }
  return DEFAULT_SETTINGS;
}

export function useReaderSettings() {
  const [settings, setSettings] = useState<ReaderSettings>(loadSettings);
  const mounted = useHydrated();

  const updateSettings = useCallback(
    (update: Partial<ReaderSettings>) => {
      setSettings((prev) => {
        const next = { ...prev, ...update };
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch {
          // quota exceeded
        }
        return next;
      });
    },
    []
  );

  return { settings: mounted ? settings : DEFAULT_SETTINGS, updateSettings };
}
