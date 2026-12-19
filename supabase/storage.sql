-- ============================================================
-- Marginia — Storage Buckets & Policies
-- ============================================================

INSERT INTO storage.buckets (id, name, public)
VALUES ('documents', 'documents', false)
ON CONFLICT (id) DO UPDATE SET public=false;

INSERT INTO storage.buckets (id, name, public)
VALUES ('avatars', 'avatars', true)
ON CONFLICT (id) DO NOTHING;

-- Users can upload files into their own folder: {user_id}/filename
CREATE POLICY "Users can upload own document files"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'documents'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

CREATE POLICY "Users can delete own document files"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'documents'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

drop policy if exists "Document files are readable" on storage.objects;
create policy "Document files follow the document" on storage.objects for select using (
  bucket_id = 'documents' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or exists (select 1 from public.documents d where d.file_url = storage.objects.name
      and d.user_id::text = (storage.foldername(storage.objects.name))[1])
  )
);

CREATE POLICY "Users can upload own avatar"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'avatars'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

CREATE POLICY "Users can update own avatar"
  ON storage.objects FOR UPDATE
  USING (
    bucket_id = 'avatars'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

CREATE POLICY "Avatars are readable"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'avatars');
