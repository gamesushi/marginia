-- ============================================================
-- Marginia — Public document review & categorization
-- ============================================================
-- Adds a moderator role and a submission-review lifecycle so that
-- every document submitted as "public" must be approved before it
-- shows up in the public library.

-- 1) Reviewer role on profiles (moderators can review submissions)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_moderator BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_profiles_is_moderator
  ON public.profiles (is_moderator) WHERE is_moderator = TRUE;

-- 2) Document review lifecycle
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'document_status') THEN
    CREATE TYPE document_status AS ENUM ('published', 'pending_review', 'rejected');
  END IF;
END$$;

ALTER TABLE public.documents
  ADD COLUMN IF NOT EXISTS status document_status NOT NULL DEFAULT 'published',
  ADD COLUMN IF NOT EXISTS category TEXT,
  ADD COLUMN IF NOT EXISTS review_note TEXT,
  -- Soft reference to the moderator who reviewed (no FK: a reviewer being
  -- deleted must NOT cascade-clear the audit trail). Keeping this column
  -- non-FK also avoids a second documents→profiles FK, which would make
  -- PostgREST's `profile:profiles(*)` embed ambiguous.
  ADD COLUMN IF NOT EXISTS reviewed_by UUID,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_documents_status ON public.documents(status);
CREATE INDEX IF NOT EXISTS idx_documents_category ON public.documents(category);

-- 3) Promote the local owner to moderator so they can review submissions
UPDATE public.profiles
  SET is_moderator = TRUE
  WHERE id = '4a05f686-caf3-463d-8aaa-66954a1782da';

-- 4) RLS: public docs are only visible once approved (status = published)
DROP POLICY IF EXISTS "Public documents are viewable by everyone" ON public.documents;
CREATE POLICY "Public documents are viewable by everyone"
  ON public.documents FOR SELECT
  USING (
    (visibility = 'public' AND status = 'published')
    OR user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.is_moderator)
  );

-- Moderators may review/update any document (status, category, notes…)
DROP POLICY IF EXISTS "Moderators can update any document" ON public.documents;
CREATE POLICY "Moderators can update any document"
  ON public.documents FOR UPDATE
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.is_moderator));

COMMENT ON COLUMN public.documents.status IS 'Review lifecycle: published = live in public library, pending_review = awaiting moderator, rejected = declined.';
COMMENT ON COLUMN public.documents.category IS 'Preset public-library category slug chosen at submission.';
COMMENT ON COLUMN public.documents.review_note IS 'Moderator note: rejection reason or review remark.';
COMMENT ON COLUMN public.profiles.is_moderator IS 'True for users allowed to review public submissions.';
