'use client';

import { useSyncExternalStore } from 'react';

// Match the md:hidden breakpoint used by the reader drawers.
const MOBILE_QUERY = '(width < 48rem)';

function subscribe(update: () => void) {
  const query = window.matchMedia(MOBILE_QUERY);
  query.addEventListener('change', update);
  return () => query.removeEventListener('change', update);
}

export function useIsMobile(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(MOBILE_QUERY).matches, () => false);
}
