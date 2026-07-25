export default function ReaderLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Immersive, chrome-free shell for the reading experience. The reader page
  // renders its own fixed full-screen surface (h-screen / fixed inset-0), so it
  // must NOT be wrapped in the global Navbar/Sidebar/MobileNav — doing so
  // duplicates the theme switcher and creates a hit-test conflict.
  return <div className="bg-background">{children}</div>;
}
