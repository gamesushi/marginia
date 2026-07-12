'use client';

import { useSyncExternalStore } from 'react';

const emptySubscribe = () => () => {};

/**
 * Returns false during SSR and the first (hydration) render, then true.
 * A setState-free replacement for the `useState(false)` + `useEffect(setTrue)`
 * mount-gate pattern, so it doesn't trip `react-hooks/set-state-in-effect`.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true, // client
    () => false // server / hydration
  );
}
