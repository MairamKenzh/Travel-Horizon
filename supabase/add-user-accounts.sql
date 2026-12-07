-- Visitor accounts: links booking requests to the account that sent them.
-- Run this once in the Supabase SQL Editor if you created the database with an older schema.sql.
-- Safe to run again.
alter table public.bookings
  add column if not exists user_id uuid references auth.users (id) on delete set null;

create index if not exists bookings_user_id_idx on public.bookings (user_id);

-- Signed-in visitors may read their own requests (the website reads them through the server,
-- this rule only matters if someone uses the anon key directly).
drop policy if exists "Users can read their own bookings" on public.bookings;
create policy "Users can read their own bookings" on public.bookings
  for select to authenticated using (user_id = auth.uid());
