-- Tsundoku — optional cloud sync schema.
--
-- This is only needed if you want shelves to sync across devices. The site
-- works fully without it (local-first, localStorage-backed). Run this once
-- against a fresh Supabase project (SQL Editor -> paste -> Run), then put
-- the project's URL + anon key into js/config.js.
--
-- Row Level Security is mandatory here, not optional: the anon key is
-- public by design (it ships in the browser bundle), so every table it can
-- reach MUST have RLS policies that scope access to auth.uid() = user_id.
-- Without RLS, the anon key alone would let any visitor read or write any
-- other user's shelf.

create table if not exists public.shelf_items (
  user_id uuid not null references auth.users(id) on delete cascade,
  book_id text not null,
  status text not null check (status in ('want', 'reading', 'read', 'dnf')),
  progress_page integer not null default 0,
  added_at bigint not null,
  updated_at bigint not null,
  primary key (user_id, book_id)
);

alter table public.shelf_items enable row level security;

create policy "select own shelf"
  on public.shelf_items for select
  using (auth.uid() = user_id);

create policy "insert own shelf"
  on public.shelf_items for insert
  with check (auth.uid() = user_id);

create policy "update own shelf"
  on public.shelf_items for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "delete own shelf"
  on public.shelf_items for delete
  using (auth.uid() = user_id);

-- Optional: personal star ratings, same RLS pattern.
create table if not exists public.ratings (
  user_id uuid not null references auth.users(id) on delete cascade,
  book_id text not null,
  stars smallint not null check (stars between 1 and 5),
  updated_at bigint not null,
  primary key (user_id, book_id)
);

alter table public.ratings enable row level security;

create policy "select own ratings"
  on public.ratings for select
  using (auth.uid() = user_id);

create policy "upsert own ratings"
  on public.ratings for insert
  with check (auth.uid() = user_id);

create policy "update own ratings"
  on public.ratings for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
