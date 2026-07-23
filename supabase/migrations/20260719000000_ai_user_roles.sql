-- ============================================================
-- AI User Roles — add persona metadata to profiles
-- ------------------------------------------------------------
-- These columns let us distinguish bot/AI accounts ("AI 用户角色")
-- from human users, and store the persona's role / display info
-- without polluting the human-facing profile fields.
-- ============================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_ai BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS ai_metadata JSONB DEFAULT NULL;

COMMENT ON COLUMN public.profiles.is_ai
  IS 'True for AI-generated persona accounts (bot roles).';
COMMENT ON COLUMN public.profiles.ai_metadata
  IS 'Persona metadata: { role, emoji, color, expertise, ... } for AI accounts.';

-- Partial index — only AI accounts are interesting to query.
CREATE INDEX IF NOT EXISTS idx_profiles_is_ai
  ON public.profiles (is_ai) WHERE is_ai = TRUE;
