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
