-- BUG5: align annotation_replies SELECT visibility with annotations.
--
-- The existing policy lets a viewer read replies when the parent annotation is
-- public, is their own, or the reply is their own — but it omits the
-- "followers" visibility branch that annotations allow. As a result a follower
-- could see a followers-only annotation yet not see its replies.
--
-- New rule mirrors the annotations policy: a reply is readable when its parent
-- annotation is public, belongs to the viewer, is followers-only AND the viewer
-- follows the annotation author, or the reply itself belongs to the viewer.

DROP POLICY IF EXISTS "Replies viewable if annotation is accessible" ON annotation_replies;

CREATE POLICY "Replies viewable if annotation is accessible"
  ON annotation_replies FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM annotations a
      WHERE a.id = annotation_replies.annotation_id
      AND (
        a.visibility = 'public'
        OR a.user_id = auth.uid()
        OR (
          a.visibility = 'followers'
          AND EXISTS (
            SELECT 1 FROM follows f
            WHERE f.follower_id = auth.uid()
            AND f.following_id = a.user_id
          )
        )
        OR annotation_replies.user_id = auth.uid()
      )
    )
  );
