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

CREATE POLICY "Moderators can create annotations"
  ON annotations FOR INSERT WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid() AND p.is_moderator = true
    )
  );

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

-- ============================================================
-- CATEGORIES（同步自 migrations/20260731000000_admin_categories.sql）
-- ============================================================
CREATE TABLE IF NOT EXISTS public.categories (
  slug        TEXT PRIMARY KEY,
  label       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  position    INT  NOT NULL DEFAULT 0,
  active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE POLICY "Categories are readable by everyone"
  ON categories FOR SELECT USING (true);

CREATE POLICY "Moderators can manage categories"
  ON categories FOR ALL
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.is_moderator))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.is_moderator));

-- ============================================================
-- MODERATOR TAKEDOWN（同步自 migrations/20260731000000_admin_categories.sql）
-- ============================================================
CREATE POLICY "Moderators can delete any document"
  ON documents FOR DELETE
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.is_moderator));

CREATE POLICY "Moderators can delete any annotation"
  ON annotations FOR DELETE
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.is_moderator));

-- ============================================================
-- WIKI（同步自 migrations/20260712110000_wiki.sql）
-- wiki_spaces: 公开可读；社区空间登录用户可改，私有空间仅 owner；owner 可删
-- wiki_pages: 空间可访问且已发布则可读（作者可见草稿）；社区/自有空间可建可改
-- wiki_revisions: 页面可读则历史可读；仅 edited_by=auth.uid() 可追加
-- annotations 的策略不区分 locator_type，pdf_rect / wiki_text 沿用原可见性策略
-- ============================================================
