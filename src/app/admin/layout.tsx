import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import AdminShell from '@/components/admin/admin-shell';

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect('/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('username, display_name, is_moderator')
    .eq('id', user.id)
    .single();

  if (!profile?.is_moderator) redirect('/');

  const name = profile.display_name || profile.username || '管理员';
  return <AdminShell name={name}>{children}</AdminShell>;
}
