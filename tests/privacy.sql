-- Run only in a disposable local database after migrations. No persistent changes.
begin;
create function pg_temp.check_privacy(ok boolean, label text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'Privacy assertion failed: %',label; end if; end $$;
insert into auth.users(id,email,raw_user_meta_data)
select ('11111111-1111-1111-1111-11111111111'||n)::uuid,'privacy_fixture_'||n||'@example.invalid','{}'
from generate_series(1,4) n;
update profiles set is_moderator=true where username='privacy_fixture_4';
select pg_temp.check_privacy(exists(select 1 from storage.buckets where id='documents' and not public),'private bucket');
set local role authenticated;
set local request.jwt.claim.sub='11111111-1111-1111-1111-111111111111';
insert into storage.objects(bucket_id,name) values ('documents',auth.uid()||'/fixture.pdf');
insert into documents(id,user_id,title,format,file_url)
values ('22222222-2222-2222-2222-222222222222',auth.uid(),'fixture','pdf',auth.uid()||'/fixture.pdf');
select pg_temp.check_privacy(exists(select 1 from storage.objects where name like '%/fixture.pdf'),'owner file');
set local request.jwt.claim.sub='11111111-1111-1111-1111-111111111114';
select pg_temp.check_privacy(not exists(select 1 from storage.objects where name like '%/fixture.pdf'),'moderator private');
set local request.jwt.claim.sub='11111111-1111-1111-1111-111111111111';
update documents set visibility='public' where title='fixture';
select pg_temp.check_privacy(status='pending_review','resubmit') from documents where title='fixture';
set local request.jwt.claim.sub='11111111-1111-1111-1111-111111111112';
select pg_temp.check_privacy(not exists(select 1 from storage.objects where name like '%/fixture.pdf'),'pending');
set local request.jwt.claim.sub='11111111-1111-1111-1111-111111111114';
select pg_temp.check_privacy(exists(select 1 from storage.objects where name like '%/fixture.pdf'),'reviewer');
update documents set status='published' where title='fixture';
set local request.jwt.claim.sub='11111111-1111-1111-1111-111111111112';
insert into annotations(user_id,document_id,locator_type,page_number,rect_json,highlighted_text)
values(auth.uid(),'22222222-2222-2222-2222-222222222222','pdf_rect',1,'{}','private fixture');
select pg_temp.check_privacy(exists(select 1 from annotations where highlighted_text='private fixture' and visibility='private'),'author');
set local request.jwt.claim.sub='11111111-1111-1111-1111-111111111111';
select pg_temp.check_privacy(not exists(select 1 from notifications where user_id=auth.uid()),'no private notification');
select pg_temp.check_privacy(not exists(select 1 from annotations where highlighted_text='private fixture'),'document owner');
select pg_temp.check_privacy(annotation_count=0,'private count') from documents where title='fixture';
set local request.jwt.claim.sub='11111111-1111-1111-1111-111111111112';
insert into annotations(user_id,document_id,locator_type,page_number,rect_json,highlighted_text,visibility)
select auth.uid(),'22222222-2222-2222-2222-222222222222','pdf_rect',1,'{}',v||' fixture',v::annotation_visibility
from unnest(array['public','followers']) v;
insert into activity_feeds(user_id,type,data)
select auth.uid(),'create_annotation',jsonb_build_object('annotation_id',id,'highlighted_text',highlighted_text)
from annotations where highlighted_text='public fixture';
set local request.jwt.claim.sub='11111111-1111-1111-1111-111111111113';
insert into follows(follower_id,following_id) values(auth.uid(),'11111111-1111-1111-1111-111111111112');
select pg_temp.check_privacy(count(*)=2,'follower') from annotations where document_id='22222222-2222-2222-2222-222222222222';
delete from follows where follower_id=auth.uid();
select pg_temp.check_privacy(count(*)=1,'unfollow') from annotations where document_id='22222222-2222-2222-2222-222222222222';
set local role anon;
set local request.jwt.claim.sub='';
select pg_temp.check_privacy(exists(select 1 from storage.objects where name like '%/fixture.pdf'),'published');
select pg_temp.check_privacy(count(*)=1 and bool_and(not (data ? 'highlighted_text')),'feed IDs') from activity_feeds where user_id='11111111-1111-1111-1111-111111111112';
set local role authenticated;
set local request.jwt.claim.sub='11111111-1111-1111-1111-111111111111';
select pg_temp.check_privacy(count(*)=1 and bool_and(not (data ? 'highlighted_text')),'owner notification IDs') from notifications where user_id=auth.uid();
update documents set visibility='private' where title='fixture';
set local role anon;
set local request.jwt.claim.sub='';
select pg_temp.check_privacy(not exists(select 1 from storage.objects where name like '%/fixture.pdf'),'withdraw file');
select pg_temp.check_privacy(not exists(select 1 from activity_feeds where user_id='11111111-1111-1111-1111-111111111112'),'withdraw feed');
select pg_temp.check_privacy(not exists(select 1 from annotations where document_id='22222222-2222-2222-2222-222222222222'),'withdraw notes');
set local role authenticated;
set local request.jwt.claim.sub='11111111-1111-1111-1111-111111111111';
insert into wiki_spaces(id,owner_id,title,slug,visibility,is_community)
values ('33333333-3333-3333-3333-333333333333',auth.uid(),'private test','private-test','private',false);
insert into wiki_pages(id,space_id,author_id,title,slug)
values ('44444444-4444-4444-4444-444444444444','33333333-3333-3333-3333-333333333333',auth.uid(),'test','test');
insert into annotations(user_id,wiki_page_id,locator_type,start_offset,end_offset,highlighted_text,visibility)
values(auth.uid(),'44444444-4444-4444-4444-444444444444','wiki_text',0,4,'private wiki fixture','public');
select pg_temp.check_privacy(exists(select 1 from annotations where highlighted_text='private wiki fixture' and visibility='private'),'wiki private default');
update wiki_spaces set visibility='public' where slug='private-test';
set local request.jwt.claim.sub='11111111-1111-1111-1111-111111111112';
select pg_temp.check_privacy(not exists(select 1 from annotations where highlighted_text='private wiki fixture'),'wiki publication');
select pg_temp.check_privacy(not has_column_privilege('authenticated','profiles','is_moderator','UPDATE'),'role protected');
rollback;
