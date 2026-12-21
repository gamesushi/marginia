'use client';

import { cn } from '@/lib/utils';
import { Navbar } from './navbar';
import { Navigation } from './mobile-nav';
import { ImmersiveExitButton } from './immersive-exit-button';
import { useIsMobile } from '@/hooks/use-is-mobile';
import { useImmersiveMode } from '@/hooks/use-immersive-mode';

/**
 * Main-site shell. On phones, immersive mode removes the sticky top navbar and
 * the bottom tab bar so long-form pages (wiki, documents in list views, etc.)
 * can be read without the surrounding chrome.
 */
export function ImmersiveShell({ children }: { children: React.ReactNode }) {
  const isMobile = useIsMobile();
  const { immersive, setImmersive } = useImmersiveMode();
  const hidden = isMobile && immersive;

  return (
    <>
      {!hidden && <Navbar />}
      <main
        className={cn(
          'page-width min-w-0',
          hidden ? 'pb-6 pt-4 md:pt-8' : 'pb-mobile-nav pt-5 md:pt-8'
        )}
      >
        {children}
      </main>
      {!hidden && <Navigation mobile />}
      {hidden && <ImmersiveExitButton onClick={() => setImmersive(false)} />}
    </>
  );
}
