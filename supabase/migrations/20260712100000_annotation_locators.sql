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
