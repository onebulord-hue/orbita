-- App Documentos: arquivos ficam no Storage privado "docs", em <user_id>/<id do documento>/<arquivo>.
-- Cada pessoa só vê/mexe na própria pasta. Os dados (título, categoria, garantia…) ficam em public.entries (app = 'docs').
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('docs', 'docs', false, 26214400, array['image/*', 'application/pdf', 'text/plain', 'application/xml', 'text/xml',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/zip', 'application/octet-stream'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "docs: dono lê" on storage.objects;
drop policy if exists "docs: dono envia" on storage.objects;
drop policy if exists "docs: dono altera" on storage.objects;
drop policy if exists "docs: dono apaga" on storage.objects;
create policy "docs: dono lê" on storage.objects for select to authenticated
  using (bucket_id = 'docs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "docs: dono envia" on storage.objects for insert to authenticated
  with check (bucket_id = 'docs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "docs: dono altera" on storage.objects for update to authenticated
  using (bucket_id = 'docs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "docs: dono apaga" on storage.objects for delete to authenticated
  using (bucket_id = 'docs' and (storage.foldername(name))[1] = auth.uid()::text);
