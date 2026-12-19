-- Apply in one transaction. Take a backup first: historical event snapshots
-- are intentionally removed. Object bytes and original notes are untouched.
alter table public.documents alter column visibility set default 'private';
alter table public.annotations alter column visibility set default 'private';

-- A reader may edit profile details, never the review role.
revoke update on public.profiles from public, anon, authenticated;
grant update(username, display_name, avatar_url, bio, website) on public.profiles to authenticated;

-- Review access applies only to submissions for the public library.
alter policy "Public documents are viewable by everyone" on public.documents using (
  user_id = auth.uid() or (visibility = 'public' and (
    status = 'published' or exists (select 1 from public.profiles where id = auth.uid() and is_moderator)
  ))
);
alter policy "Moderators can update any document" on public.documents using (
  visibility = 'public' and exists (select 1 from public.profiles where id = auth.uid() and is_moderator)
) with check (exists (select 1 from public.profiles where id = auth.uid() and is_moderator));
alter policy "Moderators can delete any document" on public.documents using (
  visibility = 'public' and exists (select 1 from public.profiles where id = auth.uid() and is_moderator)
);

-- Canonical Storage key. Only convert URLs in the document owner's namespace.
-- External source references (bookhub:// etc.) are not Storage objects.
update public.documents
set file_url = regexp_replace(file_url, '^https?://[^/]+/storage/v1/object/public/documents/', '')
where file_url ~ ('^https?://[^/]+/storage/v1/object/public/documents/' || user_id::text || '/[A-Za-z0-9_.-]+$');
create index if not exists documents_file_key on public.documents(file_url);
update storage.buckets set public = false where id = 'documents';
drop policy if exists "Document files are readable" on storage.objects;
create policy "Document files follow the document" on storage.objects for select using (
  bucket_id = 'documents' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or exists (select 1 from public.documents d where d.file_url = storage.objects.name
      and d.user_id::text = (storage.foldername(storage.objects.name))[1])
  )
);

-- Prevent replacing an approved document's file or assigning an upload to
-- another user. Resubmission from a nonpublic state always requires review.
create function public.guard_document_access() returns trigger language plpgsql
set search_path = '' as $$
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if tg_op = 'INSERT' then
    if new.file_url !~ ('^' || new.user_id::text || '/[A-Za-z0-9_-]+[.][a-zA-Z0-9]+$')
      or not exists (select 1 from storage.objects where bucket_id='documents' and name=new.file_url)
    then raise exception 'Invalid document object'; end if;
  elsif new.user_id is distinct from old.user_id or new.file_url is distinct from old.file_url then
    raise exception 'Document owner and object are immutable';
  end if;
  if new.visibility = 'public' and (tg_op = 'INSERT' or old.visibility is distinct from 'public') then
    new.status := 'pending_review';
    new.submitted_at := now();
    new.reviewed_at := null;
    new.reviewed_by := null;
    new.review_note := null;
  elsif tg_op = 'UPDATE' and new.status is distinct from old.status and
    not exists (select 1 from public.profiles where id=auth.uid() and is_moderator)
  then raise exception 'Moderator required'; end if;
  return new;
end $$;
create trigger guard_document_access before insert or update on public.documents
for each row execute function public.guard_document_access();

-- Use invoker rights: SELECT on each parent already applies the parent's RLS.
create function public.annotation_parent_visible(doc uuid, page uuid, para uuid)
returns boolean language sql stable security invoker set search_path = '' as $$
  select case when page is not null then
    doc is null and para is null and exists (select 1 from public.wiki_pages where id=page)
  else
    exists (select 1 from public.documents where id=doc)
    and (para is null or exists (select 1 from public.paragraphs where id=para and document_id=doc))
  end
$$;
alter policy "Public annotations are viewable" on public.annotations using (
  public.annotation_parent_visible(document_id,wiki_page_id,paragraph_id)
  and (user_id=auth.uid() or visibility='public' or (visibility='followers' and
    exists (select 1 from public.follows where follower_id=auth.uid() and following_id=annotations.user_id)))
);
create policy "Require readable annotation parent" on public.annotations as restrictive for insert
with check (public.annotation_parent_visible(document_id,wiki_page_id,paragraph_id));
alter policy "Users can update own annotations" on public.annotations
using (user_id=auth.uid() and public.annotation_parent_visible(document_id,wiki_page_id,paragraph_id))
with check (user_id=auth.uid() and public.annotation_parent_visible(document_id,wiki_page_id,paragraph_id));

-- Keep notes made in a private workspace private even after later publication.
create function public.private_workspace_note() returns trigger language plpgsql
set search_path = '' as $$
begin
  if not (exists (select 1 from public.documents where id=new.document_id and visibility='public' and status='published')
    or exists (select 1 from public.wiki_pages p join public.wiki_spaces s on s.id=p.space_id
               where p.id=new.wiki_page_id and p.is_published and s.visibility='public'))
  then new.visibility := 'private'; end if;
  return new;
end $$;
create trigger private_workspace_note before insert or update of visibility, document_id, wiki_page_id
on public.annotations for each row execute function public.private_workspace_note();
update public.annotations a set visibility='private'
where visibility is distinct from 'private' and (
  exists (select 1 from public.documents d where d.id=a.document_id and (d.visibility is distinct from 'public' or d.status <> 'published'))
  or exists (select 1 from public.wiki_pages p join public.wiki_spaces s on s.id=p.space_id
             where p.id=a.wiki_page_id and (not p.is_published or s.visibility is distinct from 'public'))
);

alter policy "Replies viewable if annotation is accessible" on public.annotation_replies
using (exists (select 1 from public.annotations a where a.id=annotation_id));
alter policy "Authenticated users can create replies" on public.annotation_replies
with check (user_id=auth.uid() and exists (select 1 from public.annotations a where a.id=annotation_id));
revoke update on public.annotation_replies from public, anon, authenticated;
grant update(content) on public.annotation_replies to authenticated;

create policy "Likes require a visible target" on public.likes as restrictive for all using (
  case target_type
    when 'annotation' then exists (select 1 from public.annotations where id=target_id)
    when 'reply' then exists (select 1 from public.annotation_replies where id=target_id)
    when 'document' then exists (select 1 from public.documents where id=target_id)
    else false end
);

-- Strip copied text on all event writes, including older clients and imports.
create function public.redact_reading_event() returns trigger language plpgsql
set search_path = '' as $$
begin
  if new.type::text not in ('follow','follow_user') then
    new.data := jsonb_strip_nulls(jsonb_build_object(
      'annotation_id', new.data->>'annotation_id',
      'reply_id', new.data->>'reply_id',
      'document_id', new.data->>'document_id'));
  end if;
  return new;
end $$;
create trigger redact_feed before insert or update on public.activity_feeds
for each row execute function public.redact_reading_event();
create trigger redact_notification before insert or update on public.notifications
for each row execute function public.redact_reading_event();
update public.activity_feeds set data=data where type <> 'follow_user';
update public.notifications set data=data where type <> 'follow';

alter policy "Activity feeds are viewable by everyone" on public.activity_feeds using (
  type='follow_user'
  or (type='upload_document' and exists (select 1 from public.documents d
    where d.id::text=data->>'document_id' and d.visibility='public' and d.status='published'))
  or (type in ('create_annotation','like_annotation','reply_annotation') and exists (
    select 1 from public.annotations a where a.id::text=data->>'annotation_id' and a.visibility='public'))
);
alter policy "System can create activity feeds" on public.activity_feeds with check (
  auth.uid()=user_id and (type in ('follow_user','upload_document') or exists (
    select 1 from public.annotations a where a.id::text=data->>'annotation_id' and a.visibility='public'))
);
drop policy "System can create notifications" on public.notifications;
revoke update on public.notifications from public, anon, authenticated;
grant update(is_read) on public.notifications to authenticated;
alter policy "Users can view own notifications" on public.notifications using (
  user_id=auth.uid() and (type='follow'
    or exists (select 1 from public.annotations a where a.id::text=data->>'annotation_id')
    or exists (select 1 from public.annotation_replies r where r.id::text=data->>'reply_id'))
);
create or replace function public.notify_on_document_annotation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.visibility='public' then
    insert into public.notifications(user_id,actor_id,type,data)
    select user_id,new.user_id,'document_annotation',jsonb_build_object('annotation_id',new.id)
    from public.documents where id=new.document_id and user_id<>new.user_id
      and visibility='public' and status='published';
  end if;
  return null;
end $$;

-- A personal highlight must not move a public popularity counter.
drop trigger on_annotation_change on public.annotations;
create or replace function public.update_annotation_counts() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op <> 'INSERT' and old.visibility='public' then
    update public.paragraphs set annotation_count=greatest(annotation_count-1,0) where id=old.paragraph_id;
    update public.documents set annotation_count=greatest(annotation_count-1,0) where id=old.document_id;
    update public.profiles set annotations_count=greatest(annotations_count-1,0) where id=old.user_id;
  end if;
  if tg_op <> 'DELETE' and new.visibility='public' then
    update public.paragraphs set annotation_count=annotation_count+1 where id=new.paragraph_id;
    update public.documents set annotation_count=annotation_count+1 where id=new.document_id;
    update public.profiles set annotations_count=annotations_count+1 where id=new.user_id;
  end if;
  return null;
end $$;
create trigger on_annotation_change after insert or delete or update of visibility, document_id, paragraph_id
on public.annotations for each row execute function public.update_annotation_counts();
update public.documents d set annotation_count=(select count(*) from public.annotations a where a.document_id=d.id and a.visibility='public')
where d.annotation_count<>0 or exists (select 1 from public.annotations a where a.document_id=d.id);
update public.paragraphs p set annotation_count=(select count(*) from public.annotations a where a.paragraph_id=p.id and a.visibility='public')
where p.annotation_count<>0 or exists (select 1 from public.annotations a where a.paragraph_id=p.id);
update public.profiles p set annotations_count=(select count(*) from public.annotations a where a.user_id=p.id and a.visibility='public');
