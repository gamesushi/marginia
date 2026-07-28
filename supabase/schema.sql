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

-- ============================================================
-- 14. ANNOTATION LOCATORS（同步自 migrations/20260712100000_annotation_locators.sql）
-- 段落偏移之外新增 PDF 页码+矩形 与 wiki 文本定位；paragraph_id/document_id/
-- start_offset/end_offset 改为可空，由 valid_locator CHECK 按 locator_type 约束。
-- update_annotation_counts 触发器对 NULL paragraph_id/document_id 做了守卫。
-- ============================================================
-- CREATE TYPE annotation_locator AS ENUM ('text_offset', 'pdf_rect', 'wiki_text');
-- ALTER TABLE annotations ADD COLUMN locator_type / page_number / rect_json / pdf_text / wiki_page_id;
-- 详见迁移文件 20260712100000 与 20260712110000。

-- ============================================================
-- 15. WIKI（同步自 migrations/20260712110000_wiki.sql）
-- wiki_spaces（书架/空间）→ wiki_pages（树形页面）→ wiki_revisions（修订历史）
-- 页面讨论复用 annotations（wiki_page_id + 文本偏移）。详见迁移文件。
-- ============================================================
