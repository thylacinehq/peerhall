-- Extraction queue. Kept in its own migration: PGlite has no pgmq, so the test suite skips this file.
-- The PDF worker (GitHub Actions or Cloud Run, not an Edge Function) connects with a database role
-- and calls pgmq.read / pgmq.archive. It writes file_pages, page_placements and files.status through service_role.

create extension if not exists pgmq;

select pgmq.create('extract_pdf');
select pgmq.create('extract_pdf_dlq');  -- the worker moves a message here after repeated failures

-- Queue tables must not be reachable by app users.
revoke all on all tables in schema pgmq from anon, authenticated;
revoke usage on schema pgmq from anon, authenticated;

create function private.enqueue_extraction() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform pgmq.send('extract_pdf',
    jsonb_build_object('file_id', new.id, 'storage_path', new.storage_path, 'college_id', new.college_id));
  update public.files set status = 'queued' where id = new.id;
  return new;
end $$;
revoke all on function private.enqueue_extraction() from public;

create trigger files_enqueue_extraction after insert on public.files
  for each row when (new.storage_path is not null)
  execute function private.enqueue_extraction();
