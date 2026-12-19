import { Navbar } from '@/components/layout/navbar';
import { Navigation } from '@/components/layout/mobile-nav';

export default function MainLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Navbar />
      <main className="page-width pb-mobile-nav min-w-0 pt-5 md:pt-8">{children}</main>
      <Navigation mobile />
    </>
  );
}
