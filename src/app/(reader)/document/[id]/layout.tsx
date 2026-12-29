import type { Metadata } from 'next';
import { createClient } from '@/lib/supabase/server';

interface DocumentLayoutProps {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}

/**
 * Server-rendered metadata for shared article links. Social crawlers read the
 * HTML head, so this cannot live in the client-rendered reader page. The title
 * starts with the article name; the root metadata template appends "— Marginia".
 */
export async function generateMetadata({ params }: DocumentLayoutProps): Promise<Metadata> {
  const { id } = await params;
  const supabase = await createClient();
  const { data } = await supabase
    .from('documents')
    .select('title, description, author, cover_url')
    .eq('id', id)
    // Sharing metadata is optional. Fall back to the site title on slow links.
    .abortSignal(AbortSignal.timeout(2000))
    .maybeSingle()
    .retry(false);

  if (!data) return {};

  const title = data.title?.trim() || '未命名文章';
  const description =
    data.description?.trim() ||
    `${data.author ? `${data.author} · ` : ''}在 Marginia 阅读全文并批注`;
  const cover = data.cover_url?.trim();

  return {
    title,
    description,
    openGraph: {
      title: `${title} — Marginia`,
      description,
      type: 'article',
      ...(cover ? { images: [{ url: cover }] } : {}),
    },
    twitter: {
      card: cover ? 'summary_large_image' : 'summary',
      title: `${title} — Marginia`,
      description,
      ...(cover ? { images: [cover] } : {}),
    },
  };
}

export default function DocumentLayout({ children }: DocumentLayoutProps) {
  return children;
}
