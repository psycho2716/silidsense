-- Public bucket for brand images used outside the app (the email header).
-- Public read is by URL only; no listing and no client writes (no storage.objects policies).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('brand', 'brand', true, 1048576, array['image/png'])
on conflict (id) do update set public = true, file_size_limit = 1048576, allowed_mime_types = array['image/png'];
