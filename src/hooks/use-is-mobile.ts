'use client';

import { useEffect, useState } from 'react';

// Mirrors bookhub's WeChat-reader breakpoint (<= 800px = mobile/tablet reading
// mode). Returns false during SSR / first paint, then resolves on mount so the
// desktop layout renders first and switches to mobile chrome after hydration.
const MOBILE_QUERY = '(max-width: 800px)';

export function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const mql = window.matchMedia(MOBILE_QUERY);
    const update = () => setIsMobile(mql.matches);
    update();
    mql.addEventListener('change', update);
    return () => mql.removeEventListener('change', update);
  }, []);

  return isMobile;
}
