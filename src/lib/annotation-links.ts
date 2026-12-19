import type { Annotation } from './types';

type Target = Pick<Annotation, 'id' | 'wiki_page'> & { document_id: string | null };

export function annotationHref({ id, document_id, wiki_page }: Target) {
  const space = wiki_page?.wiki_spaces?.slug;
  const query = '?annotation=' + encodeURIComponent(id);
  if (space && wiki_page?.slug) {
    return '/wiki/' + encodeURIComponent(space) + '/' + encodeURIComponent(wiki_page.slug) + query;
  }
  return document_id ? '/document/' + encodeURIComponent(document_id) + query : null;
}
