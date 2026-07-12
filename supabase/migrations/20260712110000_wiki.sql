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
