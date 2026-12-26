'use client';

import { useCallback, useSyncExternalStore } from 'react';

export type CommentLang = 'zh' | 'en';

const KEY = 'marginia.commentLang';
const listeners = new Set<() => void>();

function readStored(): CommentLang | null {
  try {
    const v = window.localStorage.getItem(KEY);
    return v === 'zh' || v === 'en' ? v : null;
  } catch {
    return null;
  }
}

function getSnapshot(): CommentLang {
  const stored = readStored();
  if (stored) return stored;
  return navigator.language?.toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener('storage', cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener('storage', cb);
  };
}

/** Annotation language preference: saved in localStorage, defaults to the browser language. */
export function useCommentLang(): [CommentLang, (l: CommentLang) => void] {
  const lang = useSyncExternalStore(subscribe, getSnapshot, () => 'zh' as CommentLang);
  const setLang = useCallback((l: CommentLang) => {
    try {
      window.localStorage.setItem(KEY, l);
    } catch {
      // storage unavailable: preference is not persisted
    }
    listeners.forEach((cb) => cb());
  }, []);
  return [lang, setLang];
}
