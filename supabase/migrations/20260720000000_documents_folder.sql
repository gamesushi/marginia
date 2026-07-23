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
