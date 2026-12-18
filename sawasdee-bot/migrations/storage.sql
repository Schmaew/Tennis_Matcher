-- Run once in Supabase -> SQL Editor.
-- Public-read bucket: LINE image messages need a public HTTPS URL.
-- Writes only happen from the server with the service key (bypasses RLS),
-- so no extra policies are needed.
insert into storage.buckets (id, name, public)
values ('sawasdee', 'sawasdee', true)
on conflict (id) do nothing;
