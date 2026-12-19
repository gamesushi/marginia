import { createClient } from '@/lib/supabase/client';

export type NotifyType =
  | 'follow'
  | 'annotation_reply'
  | 'annotation_like'
  | 'reply_like'
  | 'document_annotation';

interface NotifyOptions {
  /** User who receives the notification. */
  userId: string;
  /** User who performed the action (read from the session when omitted). */
  actorId?: string;
  type: NotifyType;
  /** Keep in sync with notification-bell.tsx / reading-events.ts: annotation_id drives the excerpt. */
  annotationId?: string;
}

/**
 * Best-effort notification write. Never throws — a failed notification must
 * not break the underlying like/reply/follow action. Skips self-notifications.
 */
export async function notify({
  userId,
  actorId,
  type,
  annotationId,
}: NotifyOptions): Promise<void> {
  try {
    const supabase = createClient();
    const actor =
      actorId ??
      (await supabase.auth.getUser()).data.user?.id;
    if (!actor || actor === userId) return; // no self-notifications

    await supabase.from('notifications').insert({
      user_id: userId,
      actor_id: actor,
      type,
      data: annotationId ? { annotation_id: annotationId } : {},
    });
  } catch {
    // Notifications are non-critical; swallow errors.
  }
}
