'use client';

import { useEffect, useState } from 'react';

/**
 * Tracks browser online/offline state. Returns `true` while online.
 * Starts from `true` (SSR-safe) and syncs on mount so there is no hydration
 * mismatch — the actual value is authoritative after the first effect.
 */
export function useOnline() {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  return online;
}
