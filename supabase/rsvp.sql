-- Run once in this project's Supabase SQL Editor.
-- A name collision aborts the transaction rather than changing an existing table.
begin;

create table public.baby_shower_rsvps (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  guest_name text not null check (char_length(btrim(guest_name)) between 1 and 120),
  attending boolean not null,
  phone text check (phone is null or char_length(btrim(phone)) between 1 and 40)
);

alter table public.baby_shower_rsvps enable row level security;

-- Guests can only create responses. No guest can read, edit, or delete them,
-- or supply a forged creation timestamp. View responses as project admin.
revoke all on table public.baby_shower_rsvps from public, anon, authenticated;
grant insert (id, guest_name, attending, phone) on public.baby_shower_rsvps to anon;

create policy "Guests can submit an RSVP"
  on public.baby_shower_rsvps
  for insert to anon
  with check (true);

commit;
