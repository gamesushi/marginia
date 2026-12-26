-- Optional English version of an annotation comment.
-- Persona Skill annotations are rewritten in the persona's original language (English);
-- single-language annotations leave this NULL and continue to display `comment`.
ALTER TABLE public.annotations
  ADD COLUMN IF NOT EXISTS comment_en TEXT;

COMMENT ON COLUMN public.annotations.comment_en IS
  'English version of annotation comment (original-language Skill rewrite); NULL for single-language annotations.';
