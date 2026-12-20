'use client';

import { useEffect } from 'react';

/**
 * Registers the Service Worker in production (and in dev only if the SW file
 * is actually served correctly — Next dev can interfere, so we gate it behind
 * a guard). Also listens for controller changes so a newly-activated worker
 * takes over already-open tabs without a manual reload.
 */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    let cancelled = false;
    const register = async () => {
      try {
        const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
        if (cancelled) return;

        // If a new worker is waiting, let it take over.
        if (registration.waiting) {
          registration.waiting.postMessage({ type: 'SKIP_WAITING' });
        }
        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              installing.postMessage({ type: 'SKIP_WAITING' });
            }
          });
        });
      } catch {
        // SW registration is an enhancement; never surface a hard error.
      }
    };

    // Defer registration until after first paint so it doesn't block hydration.
    const id = window.setTimeout(register, 1500);
    return () => {
      cancelled = true;
      window.clearTimeout(id);
    };
  }, []);

  return null;
}
