-- =============================================================================
-- Marginia — Combined Migrations (single-file, paste-safe for Supabase SQL Editor)
-- Generated: 2026-07-23T14:05:28Z
-- Order: as listed. Run ONCE in a fresh project's SQL Editor.
-- No psql-only commands, no explicit transactions — safe to paste as one script.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- >>> 20260711000000_schema.sql
-- ----------------------------------------------------------------------------

-- ============================================================
-- Marginia — Knowledge Social Network
-- PostgreSQL Schema
-- ============================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm"; -- for text search

-- ============================================================
-- 1. PROFILES (extends Supabase Auth users)
-- ============================================================
CREATE TABLE profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT UNIQUE NOT NULL,
  display_name TEXT,
  avatar_url TEXT,
  bio TEXT DEFAULT '',
  website TEXT DEFAULT '',
  followers_count INT DEFAULT 0,
  following_count INT DEFAULT 0,
  annotations_count INT DEFAULT 0,
  documents_count INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_profiles_username ON profiles(username);
CREATE INDEX idx_profiles_created_at ON profiles(created_at DESC);

-- ============================================================
-- 2. DOCUMENTS
-- ============================================================
CREATE TYPE document_format AS ENUM ('epub', 'markdown', 'txt', 'pdf', 'html');
CREATE TYPE visibility_type AS ENUM ('public', 'unlisted', 'private');

CREATE TABLE documents (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  author TEXT DEFAULT '',
  cover_url TEXT,
  file_url TEXT NOT NULL,
  format document_format NOT NULL,
  visibility visibility_type DEFAULT 'public',
  file_size BIGINT DEFAULT 0,
  chapter_count INT DEFAULT 0,
  annotation_count INT DEFAULT 0,
  reader_count INT DEFAULT 0,
  is_parsed BOOLEAN DEFAULT FALSE,
  language TEXT DEFAULT 'zh',
  tags TEXT[] DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_documents_user_id ON documents(user_id);
CREATE INDEX idx_documents_visibility ON documents(visibility);
CREATE INDEX idx_documents_created_at ON documents(created_at DESC);
CREATE INDEX idx_documents_annotation_count ON documents(annotation_count DESC);
CREATE INDEX idx_documents_tags ON documents USING GIN(tags);
CREATE INDEX idx_documents_title_trgm ON documents USING GIN(title gin_trgm_ops);

-- ============================================================
-- 3. CHAPTERS
-- ============================================================
CREATE TABLE chapters (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  order_index INT NOT NULL,
  title TEXT DEFAULT '',
  paragraph_count INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_chapters_document_id ON chapters(document_id);
CREATE UNIQUE INDEX idx_chapters_document_order ON chapters(document_id, order_index);

-- ============================================================
-- 4. PARAGRAPHS
-- ============================================================
CREATE TABLE paragraphs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  chapter_id UUID NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  order_index INT NOT NULL,
  content TEXT NOT NULL,
  content_hash TEXT NOT NULL, -- SHA-256 hash for content verification
  word_count INT DEFAULT 0,
  annotation_count INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_paragraphs_chapter_id ON paragraphs(chapter_id);
CREATE INDEX idx_paragraphs_document_id ON paragraphs(document_id);
CREATE UNIQUE INDEX idx_paragraphs_chapter_order ON paragraphs(chapter_id, order_index);
CREATE INDEX idx_paragraphs_content_hash ON paragraphs(content_hash);

-- ============================================================
-- 5. ANNOTATIONS
-- ============================================================
CREATE TYPE annotation_type AS ENUM ('highlight', 'comment', 'bookmark');
CREATE TYPE annotation_visibility AS ENUM ('public', 'followers', 'private');

CREATE TABLE annotations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  paragraph_id UUID NOT NULL REFERENCES paragraphs(id) ON DELETE CASCADE,
  start_offset INT NOT NULL,
  end_offset INT NOT NULL,
  highlighted_text TEXT NOT NULL,
  comment TEXT DEFAULT '',
  type annotation_type DEFAULT 'highlight',
  visibility annotation_visibility DEFAULT 'public',
  color TEXT DEFAULT '#FBBF24', -- amber-400
  likes_count INT DEFAULT 0,
  replies_count INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT valid_offsets CHECK (start_offset >= 0 AND end_offset > start_offset)
);

CREATE INDEX idx_annotations_user_id ON annotations(user_id);
CREATE INDEX idx_annotations_document_id ON annotations(document_id);
CREATE INDEX idx_annotations_paragraph_id ON annotations(paragraph_id);
CREATE INDEX idx_annotations_created_at ON annotations(created_at DESC);
CREATE INDEX idx_annotations_likes_count ON annotations(likes_count DESC);

-- ============================================================
-- 6. ANNOTATION REPLIES
-- ============================================================
CREATE TABLE annotation_replies (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  annotation_id UUID NOT NULL REFERENCES annotations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  parent_reply_id UUID REFERENCES annotation_replies(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  likes_count INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_replies_annotation_id ON annotation_replies(annotation_id);
CREATE INDEX idx_replies_user_id ON annotation_replies(user_id);
CREATE INDEX idx_replies_parent_id ON annotation_replies(parent_reply_id);
CREATE INDEX idx_replies_created_at ON annotation_replies(created_at DESC);

-- ============================================================
-- 7. FOLLOWS
-- ============================================================
CREATE TABLE follows (
  follower_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  following_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (follower_id, following_id),
  CONSTRAINT no_self_follow CHECK (follower_id != following_id)
);

CREATE INDEX idx_follows_follower ON follows(follower_id);
CREATE INDEX idx_follows_following ON follows(following_id);

-- ============================================================
-- 8. LIKES (polymorphic)
-- ============================================================
CREATE TYPE likeable_type AS ENUM ('annotation', 'reply', 'document');

CREATE TABLE likes (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  target_type likeable_type NOT NULL,
  target_id UUID NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT unique_like UNIQUE (user_id, target_type, target_id)
);

CREATE INDEX idx_likes_user ON likes(user_id);
CREATE INDEX idx_likes_target ON likes(target_type, target_id);

-- ============================================================
-- 9. COLLECTIONS
-- ============================================================
CREATE TABLE collections (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT '默认收藏夹',
  description TEXT DEFAULT '',
  is_public BOOLEAN DEFAULT FALSE,
  item_count INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_collections_user ON collections(user_id);

-- ============================================================
-- 10. COLLECTION ITEMS
-- ============================================================
CREATE TYPE collectable_type AS ENUM ('annotation', 'document', 'paragraph');

CREATE TABLE collection_items (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  collection_id UUID NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  item_type collectable_type NOT NULL,
  item_id UUID NOT NULL,
  note TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT unique_collection_item UNIQUE (collection_id, item_type, item_id)
);

CREATE INDEX idx_collection_items_collection ON collection_items(collection_id);
CREATE INDEX idx_collection_items_item ON collection_items(item_type, item_id);

-- ============================================================
-- 11. NOTIFICATIONS
-- ============================================================
CREATE TYPE notification_type AS ENUM (
  'follow',
  'annotation_reply',
  'annotation_like',
  'reply_like',
  'mention',
  'document_annotation'
);

CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  actor_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  type notification_type NOT NULL,
  data JSONB DEFAULT '{}',
  is_read BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_notifications_user ON notifications(user_id);
CREATE INDEX idx_notifications_unread ON notifications(user_id, is_read) WHERE is_read = FALSE;
CREATE INDEX idx_notifications_created_at ON notifications(created_at DESC);

-- ============================================================
-- 12. READING PROGRESS
-- ============================================================
CREATE TABLE reading_progress (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  chapter_id UUID REFERENCES chapters(id) ON DELETE SET NULL,
  paragraph_id UUID REFERENCES paragraphs(id) ON DELETE SET NULL,
  progress_percent FLOAT DEFAULT 0,
  total_reading_time INT DEFAULT 0, -- in seconds
  last_read_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT unique_reading UNIQUE (user_id, document_id)
);

CREATE INDEX idx_reading_user ON reading_progress(user_id);
CREATE INDEX idx_reading_document ON reading_progress(document_id);
CREATE INDEX idx_reading_last_read ON reading_progress(last_read_at DESC);

-- ============================================================
-- 13. ACTIVITY FEEDS
-- ============================================================
CREATE TYPE activity_type AS ENUM (
  'create_annotation',
  'upload_document',
  'like_annotation',
  'follow_user',
  'reply_annotation'
);

CREATE TABLE activity_feeds (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  type activity_type NOT NULL,
  data JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_activity_user ON activity_feeds(user_id);
CREATE INDEX idx_activity_created_at ON activity_feeds(created_at DESC);

-- ============================================================
-- FUNCTIONS & TRIGGERS
-- ============================================================

-- Auto-create profile on user signup
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, username, display_name, avatar_url)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'username', split_part(NEW.email, '@', 1)),
    COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1)),
    COALESCE(NEW.raw_user_meta_data->>'avatar_url', '')
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_new_user();

-- Update follower/following counts
CREATE OR REPLACE FUNCTION update_follow_counts()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE profiles SET following_count = following_count + 1 WHERE id = NEW.follower_id;
    UPDATE profiles SET followers_count = followers_count + 1 WHERE id = NEW.following_id;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE profiles SET following_count = following_count - 1 WHERE id = OLD.follower_id;
    UPDATE profiles SET followers_count = followers_count - 1 WHERE id = OLD.following_id;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_follow_change
  AFTER INSERT OR DELETE ON follows
  FOR EACH ROW EXECUTE FUNCTION update_follow_counts();

-- Update annotation counts on paragraphs and documents
CREATE OR REPLACE FUNCTION update_annotation_counts()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE paragraphs SET annotation_count = annotation_count + 1 WHERE id = NEW.paragraph_id;
    UPDATE documents SET annotation_count = annotation_count + 1 WHERE id = NEW.document_id;
    UPDATE profiles SET annotations_count = annotations_count + 1 WHERE id = NEW.user_id;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE paragraphs SET annotation_count = annotation_count - 1 WHERE id = OLD.paragraph_id;
    UPDATE documents SET annotation_count = annotation_count - 1 WHERE id = OLD.document_id;
    UPDATE profiles SET annotations_count = annotations_count - 1 WHERE id = OLD.user_id;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_annotation_change
  AFTER INSERT OR DELETE ON annotations
  FOR EACH ROW EXECUTE FUNCTION update_annotation_counts();

-- Update reply counts on annotations
CREATE OR REPLACE FUNCTION update_reply_counts()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE annotations SET replies_count = replies_count + 1 WHERE id = NEW.annotation_id;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE annotations SET replies_count = replies_count - 1 WHERE id = OLD.annotation_id;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_reply_change
  AFTER INSERT OR DELETE ON annotation_replies
  FOR EACH ROW EXECUTE FUNCTION update_reply_counts();

-- Update like counts (polymorphic)
CREATE OR REPLACE FUNCTION update_like_counts()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.target_type = 'annotation' THEN
      UPDATE annotations SET likes_count = likes_count + 1 WHERE id = NEW.target_id;
    ELSIF NEW.target_type = 'reply' THEN
      UPDATE annotation_replies SET likes_count = likes_count + 1 WHERE id = NEW.target_id;
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.target_type = 'annotation' THEN
      UPDATE annotations SET likes_count = likes_count - 1 WHERE id = OLD.target_id;
    ELSIF OLD.target_type = 'reply' THEN
      UPDATE annotation_replies SET likes_count = likes_count - 1 WHERE id = OLD.target_id;
    END IF;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_like_change
  AFTER INSERT OR DELETE ON likes
  FOR EACH ROW EXECUTE FUNCTION update_like_counts();

-- Update document counts on profiles
CREATE OR REPLACE FUNCTION update_document_counts()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE profiles SET documents_count = documents_count + 1 WHERE id = NEW.user_id;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE profiles SET documents_count = documents_count - 1 WHERE id = OLD.user_id;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_document_change
  AFTER INSERT OR DELETE ON documents
  FOR EACH ROW EXECUTE FUNCTION update_document_counts();

-- Count unique readers: first reading_progress row for a document = one reader
CREATE OR REPLACE FUNCTION update_reader_counts()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE documents SET reader_count = reader_count + 1 WHERE id = NEW.document_id;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_reading_progress_insert
  AFTER INSERT ON reading_progress
  FOR EACH ROW EXECUTE FUNCTION update_reader_counts();

-- Updated_at trigger function
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply updated_at triggers
CREATE TRIGGER set_updated_at BEFORE UPDATE ON profiles FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER set_updated_at BEFORE UPDATE ON documents FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER set_updated_at BEFORE UPDATE ON annotations FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER set_updated_at BEFORE UPDATE ON annotation_replies FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER set_updated_at BEFORE UPDATE ON collections FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER set_updated_at BEFORE UPDATE ON reading_progress FOR EACH ROW EXECUTE FUNCTION update_updated_at();


-- ----------------------------------------------------------------------------
-- >>> 20260711000001_rls_policies.sql
-- ----------------------------------------------------------------------------

-- ============================================================
-- Marginia — Row Level Security Policies
-- ============================================================

-- Enable RLS on all tables
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE chapters ENABLE ROW LEVEL SECURITY;
ALTER TABLE paragraphs ENABLE ROW LEVEL SECURITY;
ALTER TABLE annotations ENABLE ROW LEVEL SECURITY;
ALTER TABLE annotation_replies ENABLE ROW LEVEL SECURITY;
ALTER TABLE follows ENABLE ROW LEVEL SECURITY;
ALTER TABLE likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE collection_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE reading_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE activity_feeds ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- PROFILES
-- ============================================================
CREATE POLICY "Profiles are viewable by everyone"
  ON profiles FOR SELECT USING (true);

CREATE POLICY "Users can update own profile"
  ON profiles FOR UPDATE USING (auth.uid() = id);

-- ============================================================
-- DOCUMENTS
-- ============================================================
CREATE POLICY "Public documents are viewable by everyone"
  ON documents FOR SELECT USING (
    visibility = 'public'
    OR user_id = auth.uid()
  );

CREATE POLICY "Users can create documents"
  ON documents FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own documents"
  ON documents FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own documents"
  ON documents FOR DELETE USING (auth.uid() = user_id);

-- ============================================================
-- CHAPTERS
-- ============================================================
CREATE POLICY "Chapters viewable if document is accessible"
  ON chapters FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM documents d
      WHERE d.id = chapters.document_id
      AND (d.visibility = 'public' OR d.user_id = auth.uid())
    )
  );

CREATE POLICY "Users can manage chapters of own documents"
  ON chapters FOR ALL USING (
    EXISTS (
      SELECT 1 FROM documents d
      WHERE d.id = chapters.document_id
      AND d.user_id = auth.uid()
    )
  );

-- ============================================================
-- PARAGRAPHS
-- ============================================================
CREATE POLICY "Paragraphs viewable if document is accessible"
  ON paragraphs FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM documents d
      WHERE d.id = paragraphs.document_id
      AND (d.visibility = 'public' OR d.user_id = auth.uid())
    )
  );

CREATE POLICY "Users can manage paragraphs of own documents"
  ON paragraphs FOR ALL USING (
    EXISTS (
      SELECT 1 FROM documents d
      WHERE d.id = paragraphs.document_id
      AND d.user_id = auth.uid()
    )
  );

-- ============================================================
-- ANNOTATIONS
-- ============================================================
CREATE POLICY "Public annotations are viewable"
  ON annotations FOR SELECT USING (
    visibility = 'public'
    OR user_id = auth.uid()
    OR (
      visibility = 'followers'
      AND EXISTS (
        SELECT 1 FROM follows
        WHERE follower_id = auth.uid()
        AND following_id = annotations.user_id
      )
    )
  );

CREATE POLICY "Authenticated users can create annotations"
  ON annotations FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own annotations"
  ON annotations FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own annotations"
  ON annotations FOR DELETE USING (auth.uid() = user_id);

-- ============================================================
-- ANNOTATION REPLIES
-- ============================================================
CREATE POLICY "Replies viewable if annotation is accessible"
  ON annotation_replies FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM annotations a
      WHERE a.id = annotation_replies.annotation_id
      AND (
        a.visibility = 'public'
        OR a.user_id = auth.uid()
        OR annotation_replies.user_id = auth.uid()
      )
    )
  );

CREATE POLICY "Authenticated users can create replies"
  ON annotation_replies FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own replies"
  ON annotation_replies FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own replies"
  ON annotation_replies FOR DELETE USING (auth.uid() = user_id);

-- ============================================================
-- FOLLOWS
-- ============================================================
CREATE POLICY "Follows are viewable by everyone"
  ON follows FOR SELECT USING (true);

CREATE POLICY "Users can follow others"
  ON follows FOR INSERT WITH CHECK (auth.uid() = follower_id);

CREATE POLICY "Users can unfollow"
  ON follows FOR DELETE USING (auth.uid() = follower_id);

-- ============================================================
-- LIKES
-- ============================================================
CREATE POLICY "Likes are viewable by everyone"
  ON likes FOR SELECT USING (true);

CREATE POLICY "Users can like"
  ON likes FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can unlike"
  ON likes FOR DELETE USING (auth.uid() = user_id);

-- ============================================================
-- COLLECTIONS
-- ============================================================
CREATE POLICY "Public collections viewable by everyone"
  ON collections FOR SELECT USING (
    is_public = true OR user_id = auth.uid()
  );

CREATE POLICY "Users can manage own collections"
  ON collections FOR ALL USING (auth.uid() = user_id);

-- ============================================================
-- COLLECTION ITEMS
-- ============================================================
CREATE POLICY "Collection items viewable if collection accessible"
  ON collection_items FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM collections c
      WHERE c.id = collection_items.collection_id
      AND (c.is_public = true OR c.user_id = auth.uid())
    )
  );

CREATE POLICY "Users can manage own collection items"
  ON collection_items FOR ALL USING (
    EXISTS (
      SELECT 1 FROM collections c
      WHERE c.id = collection_items.collection_id
      AND c.user_id = auth.uid()
    )
  );

-- ============================================================
-- NOTIFICATIONS
-- ============================================================
CREATE POLICY "Users can view own notifications"
  ON notifications FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "System can create notifications"
  ON notifications FOR INSERT WITH CHECK (true);

CREATE POLICY "Users can update own notifications"
  ON notifications FOR UPDATE USING (auth.uid() = user_id);

-- ============================================================
-- READING PROGRESS
-- ============================================================
CREATE POLICY "Users can view own reading progress"
  ON reading_progress FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can manage own reading progress"
  ON reading_progress FOR ALL USING (auth.uid() = user_id);

-- ============================================================
-- ACTIVITY FEEDS
-- ============================================================
CREATE POLICY "Activity feeds are viewable by everyone"
  ON activity_feeds FOR SELECT USING (true);

CREATE POLICY "System can create activity feeds"
  ON activity_feeds FOR INSERT WITH CHECK (auth.uid() = user_id);

-- ============================================================
-- STORAGE POLICIES
-- ============================================================
-- Note: Create these via Supabase Dashboard > Storage
-- Bucket: documents
-- Policy: Authenticated users can upload to their own folder
-- Policy: Public read for public documents


-- ----------------------------------------------------------------------------
-- >>> 20260711000002_storage.sql
-- ----------------------------------------------------------------------------

-- ============================================================
-- Marginia — Storage Buckets & Policies
-- ============================================================

INSERT INTO storage.buckets (id, name, public)
VALUES ('documents', 'documents', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public)
VALUES ('avatars', 'avatars', true)
ON CONFLICT (id) DO NOTHING;

-- Users can upload files into their own folder: {user_id}/filename
CREATE POLICY "Users can upload own document files"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'documents'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

CREATE POLICY "Users can delete own document files"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'documents'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

CREATE POLICY "Document files are readable"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'documents');

CREATE POLICY "Users can upload own avatar"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'avatars'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

CREATE POLICY "Users can update own avatar"
  ON storage.objects FOR UPDATE
  USING (
    bucket_id = 'avatars'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

CREATE POLICY "Avatars are readable"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'avatars');


-- ----------------------------------------------------------------------------
-- >>> 20260711000003_grants.sql
-- ----------------------------------------------------------------------------

-- ============================================================
-- Marginia — Role Grants
-- RLS policies control row access; these grants control table access.
-- ============================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public
  TO anon, authenticated, service_role;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public
  TO anon, authenticated, service_role;

GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public
  TO anon, authenticated, service_role;

-- Future tables/sequences/functions created by postgres get the same grants
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;


-- ----------------------------------------------------------------------------
-- >>> 20260712000000_notifications.sql
-- ----------------------------------------------------------------------------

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


-- ----------------------------------------------------------------------------
-- >>> 20260712100000_annotation_locators.sql
-- ----------------------------------------------------------------------------

-- ============================================================
-- Annotation locators — support PDF (page + rect) annotations
-- alongside the existing paragraph + offset model.
--
-- 'wiki_text' is included in the enum up front so the wiki
-- migration doesn't need ALTER TYPE ... ADD VALUE (which cannot
-- be referenced in the same transaction that adds it).
-- ============================================================

CREATE TYPE annotation_locator AS ENUM ('text_offset', 'pdf_rect', 'wiki_text');

ALTER TABLE annotations
  ALTER COLUMN paragraph_id DROP NOT NULL,
  ALTER COLUMN start_offset DROP NOT NULL,
  ALTER COLUMN end_offset DROP NOT NULL,
  ADD COLUMN locator_type annotation_locator NOT NULL DEFAULT 'text_offset',
  ADD COLUMN page_number INT,
  -- { x, y, w, h, space: 'norm', rects?: [{x,y,w,h}] } — coordinates are
  -- fractions of the rendered page size (resolution-independent)
  ADD COLUMN rect_json JSONB,
  ADD COLUMN pdf_text TEXT;

-- Offset validity now only applies to text-offset annotations
ALTER TABLE annotations DROP CONSTRAINT valid_offsets;
ALTER TABLE annotations ADD CONSTRAINT valid_locator CHECK (
  (
    locator_type = 'text_offset'
    AND paragraph_id IS NOT NULL
    AND start_offset IS NOT NULL AND end_offset IS NOT NULL
    AND start_offset >= 0 AND end_offset > start_offset
  )
  OR (
    locator_type = 'pdf_rect'
    AND page_number IS NOT NULL AND page_number >= 1
    AND rect_json IS NOT NULL
  )
);

CREATE INDEX idx_annotations_document_page
  ON annotations(document_id, page_number)
  WHERE page_number IS NOT NULL;

-- Paragraph counters only exist for paragraph-anchored annotations;
-- PDF annotations still bump document/profile counts.
CREATE OR REPLACE FUNCTION update_annotation_counts()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.paragraph_id IS NOT NULL THEN
      UPDATE paragraphs SET annotation_count = annotation_count + 1 WHERE id = NEW.paragraph_id;
    END IF;
    IF NEW.document_id IS NOT NULL THEN
      UPDATE documents SET annotation_count = annotation_count + 1 WHERE id = NEW.document_id;
    END IF;
    UPDATE profiles SET annotations_count = annotations_count + 1 WHERE id = NEW.user_id;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.paragraph_id IS NOT NULL THEN
      UPDATE paragraphs SET annotation_count = annotation_count - 1 WHERE id = OLD.paragraph_id;
    END IF;
    IF OLD.document_id IS NOT NULL THEN
      UPDATE documents SET annotation_count = annotation_count - 1 WHERE id = OLD.document_id;
    END IF;
    UPDATE profiles SET annotations_count = annotations_count - 1 WHERE id = OLD.user_id;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- RLS: no policy changes needed — annotation visibility policies are
-- locator-agnostic (they key off visibility/user_id only), so pdf_rect
-- annotations inherit the same public/followers/private behavior.


-- ----------------------------------------------------------------------------
-- >>> 20260712110000_wiki.sql
-- ----------------------------------------------------------------------------

-- ============================================================
-- Wiki layer for the public library (BookStack-like, native)
-- wiki_spaces (书架/空间) → wiki_pages (树形页面) → wiki_revisions (修订历史)
-- Page-level discussion reuses annotations via wiki_page_id + text offsets.
-- ============================================================

-- ============================================================
-- 1. WIKI SPACES
-- ============================================================
CREATE TABLE wiki_spaces (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  cover_url TEXT,
  -- NULL owner = community space
  owner_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  -- Optional binding to a public-library book
  document_id UUID REFERENCES documents(id) ON DELETE SET NULL,
  -- TRUE = anyone signed in can edit (public-library collaborative space)
  is_community BOOLEAN DEFAULT TRUE,
  visibility visibility_type DEFAULT 'public',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_wiki_spaces_slug ON wiki_spaces(slug);
CREATE INDEX idx_wiki_spaces_document ON wiki_spaces(document_id) WHERE document_id IS NOT NULL;

-- ============================================================
-- 2. WIKI PAGES (self-referencing tree)
-- ============================================================
CREATE TABLE wiki_pages (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  space_id UUID NOT NULL REFERENCES wiki_spaces(id) ON DELETE CASCADE,
  parent_id UUID REFERENCES wiki_pages(id) ON DELETE SET NULL,
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  body_markdown TEXT DEFAULT '',
  current_revision_id UUID, -- FK added below (wiki_revisions doesn't exist yet)
  author_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  is_published BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_wiki_pages_space ON wiki_pages(space_id);
CREATE INDEX idx_wiki_pages_parent ON wiki_pages(parent_id);
CREATE UNIQUE INDEX idx_wiki_pages_space_slug ON wiki_pages(space_id, slug);

-- ============================================================
-- 3. WIKI REVISIONS (append-only history)
-- ============================================================
CREATE TABLE wiki_revisions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  page_id UUID NOT NULL REFERENCES wiki_pages(id) ON DELETE CASCADE,
  body_markdown TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  edited_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  summary TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_wiki_revisions_page ON wiki_revisions(page_id, created_at DESC);

ALTER TABLE wiki_pages
  ADD CONSTRAINT fk_wiki_pages_current_revision
  FOREIGN KEY (current_revision_id) REFERENCES wiki_revisions(id) ON DELETE SET NULL;

CREATE TRIGGER set_updated_at BEFORE UPDATE ON wiki_spaces FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER set_updated_at BEFORE UPDATE ON wiki_pages FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ============================================================
-- 4. ANNOTATIONS — wiki page discussions (locator_type 'wiki_text')
-- ============================================================
ALTER TABLE annotations
  ALTER COLUMN document_id DROP NOT NULL,
  ADD COLUMN wiki_page_id UUID REFERENCES wiki_pages(id) ON DELETE CASCADE;

CREATE INDEX idx_annotations_wiki_page ON annotations(wiki_page_id) WHERE wiki_page_id IS NOT NULL;

ALTER TABLE annotations DROP CONSTRAINT valid_locator;
ALTER TABLE annotations ADD CONSTRAINT valid_locator CHECK (
  (
    locator_type = 'text_offset'
    AND document_id IS NOT NULL
    AND paragraph_id IS NOT NULL
    AND start_offset IS NOT NULL AND end_offset IS NOT NULL
    AND start_offset >= 0 AND end_offset > start_offset
  )
  OR (
    locator_type = 'pdf_rect'
    AND document_id IS NOT NULL
    AND page_number IS NOT NULL AND page_number >= 1
    AND rect_json IS NOT NULL
  )
  OR (
    locator_type = 'wiki_text'
    AND wiki_page_id IS NOT NULL
    AND start_offset IS NOT NULL AND end_offset IS NOT NULL
    AND start_offset >= 0 AND end_offset > start_offset
  )
);

-- update_annotation_counts / notify_on_document_annotation already handle
-- NULL document_id (guarded / SELECT INTO finds no row) — no changes needed.

-- ============================================================
-- 5. ROW LEVEL SECURITY
-- ============================================================
ALTER TABLE wiki_spaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE wiki_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE wiki_revisions ENABLE ROW LEVEL SECURITY;

-- Spaces: public spaces readable by everyone; owners see their own
CREATE POLICY "Public wiki spaces are viewable"
  ON wiki_spaces FOR SELECT USING (
    visibility = 'public' OR owner_id = auth.uid()
  );

CREATE POLICY "Signed-in users can create wiki spaces"
  ON wiki_spaces FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL
    AND (owner_id = auth.uid() OR (owner_id IS NULL AND is_community))
  );

CREATE POLICY "Community spaces editable by signed-in users, private by owner"
  ON wiki_spaces FOR UPDATE USING (
    (is_community AND auth.uid() IS NOT NULL) OR owner_id = auth.uid()
  );

CREATE POLICY "Owners can delete their wiki spaces"
  ON wiki_spaces FOR DELETE USING (owner_id = auth.uid());

-- Pages: readable when published and the space is accessible; authors see drafts
CREATE POLICY "Wiki pages viewable if space accessible"
  ON wiki_pages FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM wiki_spaces s
      WHERE s.id = wiki_pages.space_id
      AND (s.visibility = 'public' OR s.owner_id = auth.uid())
    )
    AND (is_published OR author_id = auth.uid())
  );

CREATE POLICY "Wiki pages creatable in community or own spaces"
  ON wiki_pages FOR INSERT WITH CHECK (
    auth.uid() = author_id
    AND EXISTS (
      SELECT 1 FROM wiki_spaces s
      WHERE s.id = wiki_pages.space_id
      AND (s.is_community OR s.owner_id = auth.uid())
    )
  );

CREATE POLICY "Wiki pages editable in community or own spaces"
  ON wiki_pages FOR UPDATE USING (
    author_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM wiki_spaces s
      WHERE s.id = wiki_pages.space_id
      AND ((s.is_community AND auth.uid() IS NOT NULL) OR s.owner_id = auth.uid())
    )
  );

CREATE POLICY "Wiki pages deletable by author or space owner"
  ON wiki_pages FOR DELETE USING (
    author_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM wiki_spaces s
      WHERE s.id = wiki_pages.space_id AND s.owner_id = auth.uid()
    )
  );

-- Revisions: readable wherever the page is readable; append-only by editor
CREATE POLICY "Wiki revisions viewable if page accessible"
  ON wiki_revisions FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM wiki_pages p
      JOIN wiki_spaces s ON s.id = p.space_id
      WHERE p.id = wiki_revisions.page_id
      AND (s.visibility = 'public' OR s.owner_id = auth.uid())
    )
  );

CREATE POLICY "Signed-in users can create wiki revisions"
  ON wiki_revisions FOR INSERT WITH CHECK (auth.uid() = edited_by);


-- ----------------------------------------------------------------------------
-- >>> 20260714070000_wiki_space_hierarchy.sql
-- ----------------------------------------------------------------------------

-- ============================================================
-- Wiki space hierarchy — parent_space_id for folder nesting
--
-- Allows wiki_spaces to form a tree: e.g.
--   people (folder) → Charles Munger, Duan Yongping, Warren Buffett
--   companies (folder) → ...
--   concepts (folder) → ...
-- ============================================================

ALTER TABLE wiki_spaces
  ADD COLUMN IF NOT EXISTS parent_space_id UUID REFERENCES wiki_spaces(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_wiki_spaces_parent
  ON wiki_spaces(parent_space_id) WHERE parent_space_id IS NOT NULL;


-- ----------------------------------------------------------------------------
-- >>> 20260719000000_ai_user_roles.sql
-- ----------------------------------------------------------------------------

-- ============================================================
-- AI User Roles — add persona metadata to profiles
-- ------------------------------------------------------------
-- These columns let us distinguish bot/AI accounts ("AI 用户角色")
-- from human users, and store the persona's role / display info
-- without polluting the human-facing profile fields.
-- ============================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_ai BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS ai_metadata JSONB DEFAULT NULL;

COMMENT ON COLUMN public.profiles.is_ai
  IS 'True for AI-generated persona accounts (bot roles).';
COMMENT ON COLUMN public.profiles.ai_metadata
  IS 'Persona metadata: { role, emoji, color, expertise, ... } for AI accounts.';

-- Partial index — only AI accounts are interesting to query.
CREATE INDEX IF NOT EXISTS idx_profiles_is_ai
  ON public.profiles (is_ai) WHERE is_ai = TRUE;


-- ----------------------------------------------------------------------------
-- >>> 20260720000000_documents_folder.sql
-- ----------------------------------------------------------------------------

-- ============================================================
-- documents.folder — first-class folder grouping for the library UI
-- ============================================================
-- Seed docs (天涯神贴, 笑傲股市, …) carry their source folder inside
-- file_url. Promote that to a real column so the library can group
-- documents into collapsible folder sections without parsing URLs
-- client-side. Insight docs keep their own person→category tree in
-- the UI, so they are intentionally left folder=NULL here.

ALTER TABLE documents ADD COLUMN IF NOT EXISTS folder TEXT;

CREATE INDEX IF NOT EXISTS idx_documents_folder ON documents (folder);

UPDATE documents
SET folder = CASE
  WHEN file_url LIKE 'margin://content/book/%'
    THEN (regexp_match(file_url, 'margin://content/book/([^/]+)'))[1]
  WHEN file_url LIKE 'bookhub://bookhub/book/%'
    THEN (regexp_match(file_url, 'bookhub://bookhub/book/([^/]+)'))[1]
  ELSE NULL
END
WHERE folder IS NULL
  AND NOT ('insight' = ANY(tags))
  AND file_url ~ '^(margin://content/book/|bookhub://bookhub/book/)';


