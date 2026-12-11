-- Buckets: 'notes' holds uploaded PDFs as-is, path {uploader_id}/{file_id}.pdf.
-- 'previews' holds page images written by the worker (service_role), path {file_id}/{page}.webp.
-- Both private: reads go through signed URLs or these policies. A reader needs to be able to SELECT the files row.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('notes', 'notes', false, 52428800, array['application/pdf']),
  ('previews', 'previews', false, 5242880, array['image/webp', 'image/png', 'image/jpeg'])
on conflict (id) do nothing;

create policy notes_upload_own on storage.objects for insert to authenticated
  with check (bucket_id = 'notes' and (storage.foldername(name))[1] = (select auth.uid())::text);
-- Upsert (replace) needs INSERT + SELECT + UPDATE.
create policy notes_update_own on storage.objects for update to authenticated
  using (bucket_id = 'notes' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'notes' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy notes_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'notes' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy notes_read on storage.objects for select to anon, authenticated
  using (
    bucket_id = 'notes'
    and ((storage.foldername(name))[1] = (select auth.uid())::text
         or exists (select 1 from public.files f where f.storage_path = name))
  );
create policy previews_read on storage.objects for select to anon, authenticated
  using (
    bucket_id = 'previews'
    and exists (select 1 from public.files f where f.id::text = (storage.foldername(name))[1])
  );
