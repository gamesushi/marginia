-- ============================================================
-- Marginia — Notification triggers
-- Auto-create notifications on social events. SECURITY DEFINER so they
-- bypass RLS (the "System can create notifications" policy also allows this).
-- Every function skips self-directed notifications.
-- ============================================================

-- Follow → notify the followed user
CREATE OR REPLACE FUNCTION notify_on_follow()
RETURNS TRIGGER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.notifications (user_id, actor_id, type, data)
  VALUES (NEW.following_id, NEW.follower_id, 'follow', '{}'::jsonb);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_follow_notify
  AFTER INSERT ON follows
  FOR EACH ROW EXECUTE FUNCTION notify_on_follow();

-- Like → notify the owner of the liked annotation / reply
CREATE OR REPLACE FUNCTION notify_on_like()
RETURNS TRIGGER
SET search_path = public
AS $$
DECLARE
  owner_id UUID;
  htext TEXT;
  doc_id UUID;
BEGIN
  IF NEW.target_type = 'annotation' THEN
    SELECT user_id, highlighted_text, document_id
      INTO owner_id, htext, doc_id
      FROM public.annotations WHERE id = NEW.target_id;
    IF owner_id IS NOT NULL AND owner_id <> NEW.user_id THEN
      INSERT INTO public.notifications (user_id, actor_id, type, data)
      VALUES (owner_id, NEW.user_id, 'annotation_like', jsonb_build_object(
        'annotation_id', NEW.target_id,
        'document_id', doc_id,
        'highlighted_text', htext
      ));
    END IF;
  ELSIF NEW.target_type = 'reply' THEN
    SELECT user_id INTO owner_id FROM public.annotation_replies WHERE id = NEW.target_id;
    IF owner_id IS NOT NULL AND owner_id <> NEW.user_id THEN
      INSERT INTO public.notifications (user_id, actor_id, type, data)
      VALUES (owner_id, NEW.user_id, 'reply_like', jsonb_build_object('reply_id', NEW.target_id));
    END IF;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_like_notify
  AFTER INSERT ON likes
  FOR EACH ROW EXECUTE FUNCTION notify_on_like();

-- Reply → notify the annotation owner (and the parent reply's author, if any)
CREATE OR REPLACE FUNCTION notify_on_reply()
RETURNS TRIGGER
SET search_path = public
AS $$
DECLARE
  ann_owner UUID;
  htext TEXT;
  doc_id UUID;
  parent_owner UUID;
BEGIN
  SELECT user_id, highlighted_text, document_id
    INTO ann_owner, htext, doc_id
    FROM public.annotations WHERE id = NEW.annotation_id;

  IF ann_owner IS NOT NULL AND ann_owner <> NEW.user_id THEN
    INSERT INTO public.notifications (user_id, actor_id, type, data)
    VALUES (ann_owner, NEW.user_id, 'annotation_reply', jsonb_build_object(
      'annotation_id', NEW.annotation_id,
      'document_id', doc_id,
      'highlighted_text', htext
    ));
  END IF;

  IF NEW.parent_reply_id IS NOT NULL THEN
    SELECT user_id INTO parent_owner FROM public.annotation_replies WHERE id = NEW.parent_reply_id;
    IF parent_owner IS NOT NULL
       AND parent_owner <> NEW.user_id
       AND parent_owner IS DISTINCT FROM ann_owner THEN
      INSERT INTO public.notifications (user_id, actor_id, type, data)
      VALUES (parent_owner, NEW.user_id, 'annotation_reply', jsonb_build_object(
        'annotation_id', NEW.annotation_id,
        'document_id', doc_id
      ));
    END IF;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_reply_notify
  AFTER INSERT ON annotation_replies
  FOR EACH ROW EXECUTE FUNCTION notify_on_reply();

-- New annotation → notify the document owner (someone annotated their doc)
CREATE OR REPLACE FUNCTION notify_on_document_annotation()
RETURNS TRIGGER
SET search_path = public
AS $$
DECLARE
  doc_owner UUID;
BEGIN
  SELECT user_id INTO doc_owner FROM public.documents WHERE id = NEW.document_id;
  IF doc_owner IS NOT NULL AND doc_owner <> NEW.user_id THEN
    INSERT INTO public.notifications (user_id, actor_id, type, data)
    VALUES (doc_owner, NEW.user_id, 'document_annotation', jsonb_build_object(
      'annotation_id', NEW.id,
      'document_id', NEW.document_id,
      'highlighted_text', NEW.highlighted_text
    ));
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_annotation_notify
  AFTER INSERT ON annotations
  FOR EACH ROW EXECUTE FUNCTION notify_on_document_annotation();

-- Stream notification inserts to the client (bell realtime subscription)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE notifications;
  END IF;
END $$;
