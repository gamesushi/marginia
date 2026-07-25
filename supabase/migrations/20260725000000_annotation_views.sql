-- Annotation-level "views" counter.
-- Documents already have reader_count (unique readers of the whole book),
-- but annotations were previously ranked by the parent doc's reader_count as a
-- proxy. This adds a per-annotation views_count so "热门批注" can rank by how
-- many times a specific annotation was actually opened (via ?annotation=<id>).
ALTER TABLE annotations ADD COLUMN views_count INT NOT NULL DEFAULT 0;

CREATE INDEX idx_annotations_views_count ON annotations (views_count DESC);

-- Increment a single annotation's view counter. Called from the reader page
-- when it opens with ?annotation=<id>. SECURITY DEFINER so the anon key can
-- run it without row-level UPDATE permission; the update is narrowly scoped
-- to the one row by id, so it can't be abused to tamper with other rows.
CREATE OR REPLACE FUNCTION increment_annotation_view(ann_id uuid)
RETURNS void AS $$
BEGIN
  UPDATE annotations SET views_count = views_count + 1 WHERE id = ann_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute to anon + authenticated so the client (anon key) can call it.
GRANT EXECUTE ON FUNCTION increment_annotation_view(uuid) TO anon, authenticated;
