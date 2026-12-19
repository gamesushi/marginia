-- ============================================================
-- Marginia — Admin: categories table + moderator takedown powers
-- ============================================================

-- 1) Editable category taxonomy (replaces the hard-coded PUBLIC_CATEGORIES
--    array so moderators can add / rename / hide categories from the admin UI
--    without a code deploy). Seeded with the existing preset categories so
--    published documents keep their current `category` slug.
CREATE TABLE IF NOT EXISTS public.categories (
  slug        TEXT PRIMARY KEY,
  label       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  position    INT  NOT NULL DEFAULT 0,
  active      BOOLEAN NOT NULL DEFAULT TRUE,

  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_categories_position ON public.categories (position);

INSERT INTO public.categories (slug, label, description, position) VALUES
  ('literature', '文学小说', '小说、散文、诗歌等文学作品', 1),
  ('history',    '历史',     '历史事件、人物传记、史学著作', 2),
  ('business',   '商业',     '管理、投资、创业、经济',       3),
  ('tech',       '技术',     '编程、工程、产品、互联网',     4),
  ('philosophy', '哲学思辨', '哲学、思维、方法论',           5),
  ('science',    '科学',     '自然科学、科普、医学',         6),
  ('other',      '其他',     '未归入上述分类的内容',         7)
ON CONFLICT (slug) DO NOTHING;

-- 2) RLS for categories: everyone can read (so public dropdowns work); only
--    moderators can create / update / delete.
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Categories are readable by everyone" ON public.categories;
CREATE POLICY "Categories are readable by everyone"
  ON public.categories FOR SELECT USING (true);

DROP POLICY IF EXISTS "Moderators can manage categories" ON public.categories;
CREATE POLICY "Moderators can manage categories"
  ON public.categories FOR ALL
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.is_moderator))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.is_moderator));

-- 3) Moderators may delete ANY document (content takedown). Owner delete already
--    exists in rls_policies.sql. Cascades to chapters -> paragraphs -> annotations.
DROP POLICY IF EXISTS "Moderators can delete any document" ON public.documents;
CREATE POLICY "Moderators can delete any document"
  ON public.documents FOR DELETE
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.is_moderator));

-- 4) Moderators may delete ANY annotation (moderation takedown). Owner delete
--    already exists in rls_policies.sql. Prepares the phase-2 annotation admin.
DROP POLICY IF EXISTS "Moderators can delete any annotation" ON public.annotations;
CREATE POLICY "Moderators can delete any annotation"
  ON public.annotations FOR DELETE
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.is_moderator));
