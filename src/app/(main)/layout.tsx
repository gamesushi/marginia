import { Navbar } from '@/components/layout/navbar';
import { Sidebar } from '@/components/layout/sidebar';
import { MobileNav } from '@/components/layout/mobile-nav';

export default function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <div className="flex pt-14">
        <Sidebar />
        <main className="flex-1 pb-mobile-nav">
          <div className="px-4 py-6">
            {children}
          </div>
        </main>
      </div>
      <MobileNav />
    </div>
  );
}
