-- Temporary read-only mode for ordinary accounts: only moderators may create
-- document highlights/comments and wiki discussion annotations. Existing rows
-- remain readable according to the existing SELECT policies.

DROP POLICY IF EXISTS "Authenticated users can create annotations" ON annotations;

CREATE POLICY "Moderators can create annotations"
  ON annotations FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1
      FROM profiles p
      WHERE p.id = auth.uid()
        AND p.is_moderator = true
    )
  );
