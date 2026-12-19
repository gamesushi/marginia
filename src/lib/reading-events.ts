import { createClient } from './supabase/client';
import type { ActivityFeed, Notification } from './types';

// Never trust historical excerpts. Fetch current text using the viewer's RLS.
export async function resolveReadingEvents<T extends ActivityFeed | Notification>(events: T[]): Promise<T[]> {
  const client = createClient();
  const annotationIds = events.flatMap(e => typeof e.data?.annotation_id === 'string' ? [e.data.annotation_id] : []);
  const docIds = events.flatMap(e => e.type === 'upload_document' && typeof e.data?.document_id === 'string' ? [e.data.document_id] : []);
  const [notes, docs] = await Promise.all([
    annotationIds.length ? client.from('annotations').select('id, highlighted_text, visibility').in('id', annotationIds) : null,
    docIds.length ? client.from('documents').select('id, title, author').in('id', docIds)
      .eq('visibility', 'public').eq('status', 'published') : null,
  ]);
  return events.flatMap(event => {
    const data = event.data ?? {};
    if (event.type === 'follow' || event.type === 'follow_user') return [event];
    if (event.type === 'upload_document') {
      const doc = docs?.data?.find(d => d.id === data.document_id);
      return doc ? [{ ...event, data: { document_id: doc.id, title: doc.title, author: doc.author } }] : [];
    }
    if (!data.annotation_id) return [{ ...event, data: {} }];
    const note = notes?.data?.find(a => a.id === data.annotation_id);
    if (!note || (!('is_read' in event) && note.visibility !== 'public')) return [];
    return [{ ...event, data: { annotation_id: note.id, highlighted_text: note.highlighted_text.slice(0, 100) } }];
  });
}
