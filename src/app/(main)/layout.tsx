import { ImmersiveShell } from '@/components/layout/immersive-shell';

export default function MainLayout({ children }: { children: React.ReactNode }) {
  return <ImmersiveShell>{children}</ImmersiveShell>;
}
