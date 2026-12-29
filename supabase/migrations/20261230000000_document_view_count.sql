-- Read count: every time an article is opened (logged in or not), not unique readers.
-- reader_count (unique logged-in readers) stays as is; the UI now shows view_count.
ALTER TABLE public.documents
  ADD COLUMN IF NOT EXISTS view_count INT NOT NULL DEFAULT 0;

-- Start from the existing unique-reader numbers so no article shows fewer reads than before.
UPDATE public.documents SET view_count = reader_count WHERE view_count < reader_count;

COMMENT ON COLUMN public.documents.view_count IS
  'Total article opens (anonymous included). Incremented by increment_document_view().';

-- Callable by anon and signed-in users. Only bumps the counter of a readable doc;
-- it cannot touch any other column. The client de-duplicates repeat opens per browser.
CREATE OR REPLACE FUNCTION public.increment_document_view(doc_id UUID)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.documents
     SET view_count = view_count + 1
   WHERE id = doc_id
     AND (visibility = 'public' OR user_id = auth.uid());
$$;

REVOKE ALL ON FUNCTION public.increment_document_view(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.increment_document_view(UUID) TO anon, authenticated;
