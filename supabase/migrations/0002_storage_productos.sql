-- =====================================================================
-- Fotos de productos (Supabase Storage)
-- Ruta de cada archivo: <negocio_id>/<archivo>. Lectura pública; solo admin sube/borra.
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('productos', 'productos', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy productos_img_ins on storage.objects for insert to authenticated
  with check (bucket_id = 'productos' and public.tiene_rol(((storage.foldername(name))[1])::uuid, '{admin}'));

create policy productos_img_upd on storage.objects for update to authenticated
  using (bucket_id = 'productos' and public.tiene_rol(((storage.foldername(name))[1])::uuid, '{admin}'));

create policy productos_img_del on storage.objects for delete to authenticated
  using (bucket_id = 'productos' and public.tiene_rol(((storage.foldername(name))[1])::uuid, '{admin}'));
