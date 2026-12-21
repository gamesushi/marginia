'use client';

import { useCallback, useSyncExternalStore } from 'react';

const STORAGE_KEY = 'margin:immersiveMode';
const CHANGE_EVENT = 'margin:immersive-change';

let cached: boolean | null = null;

function read(): boolean {
  if (typeof window === 'undefined') return false;
  if (cached === null) {
    try {
      cached = window.localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      cached = false;
    }
  }
  return cached;
}

function subscribe(onChange: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) cached = null;
    onChange();
  };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onStorage);
  };
}

/**
 * App-wide immersive reading mode. Persisted in localStorage and shared across
 * tabs/components, so entering it in the reader also hides the main-site chrome
 * on mobile, and vice versa. Desktop keeps its navigation (the mode is a
 * small-screen reading aid).
 */
export function useImmersiveMode() {
  const immersive = useSyncExternalStore(subscribe, read, () => false);

  const setImmersive = useCallback((next: boolean) => {
    cached = next;
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
    } catch {
      // storage unavailable (private mode / quota) — keep in-memory state
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);

  const toggleImmersive = useCallback(() => setImmersive(!read()), [setImmersive]);

  return { immersive, setImmersive, toggleImmersive };
}
