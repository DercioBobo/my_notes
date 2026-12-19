-- =====================================================================
-- My Notes: database setup for Supabase
-- Paste this whole file into Supabase -> SQL Editor -> New query -> Run.
-- It is safe to run more than once.
-- =====================================================================

-- Every write gets a new, increasing number. Devices use it to fetch only new changes.
create sequence if not exists public.my_notes_seq;

-- ---------------------------------------------------------------- lists
create table if not exists public.lists (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id          text not null,
  name        text not null default '',
  color       text not null default 'blue',
  sort_order  double precision not null default 0,
  created_at  bigint not null,             -- milliseconds since 1970 (set on the device)
  updated_at  bigint not null,             -- used for "most recent edit wins"
  deleted_at  bigint,                      -- list deleted (tombstone)
  seq         bigint not null default nextval('public.my_notes_seq'),
  primary key (user_id, id)
);

-- ---------------------------------------------------------------- items
create table if not exists public.items (
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id           text not null,
  list_id      text not null default 'inbox',
  kind         text not null default 'task', -- 'task' (can be ticked off) or 'note'
  title        text not null default '',
  body         jsonb,                      -- rich text (TipTap JSON)
  body_text    text not null default '',   -- plain text copy for search
  completed    boolean not null default false,
  completed_at bigint,
  pinned       boolean not null default false,
  sort_order   double precision not null default 0,
  remind_at    bigint,                     -- reminder time (ms), or null
  created_at   bigint not null,
  updated_at   bigint not null,
  deleted_at   bigint,                     -- in the Trash since
  purged       boolean not null default false, -- "Delete forever" tombstone
  seq          bigint not null default nextval('public.my_notes_seq'),
  primary key (user_id, id)
);

-- Added after the first version: projects created earlier get the column here.
alter table public.items add column if not exists kind text not null default 'task';

create index if not exists lists_user_seq_idx on public.lists (user_id, seq);
create index if not exists items_user_seq_idx on public.items (user_id, seq);

-- ---------------------------------------------------------------- most recent edit wins
-- Ignores a write that is older than what is stored, and stamps every accepted write
-- with a new sequence number.
create or replace function public.my_notes_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then
    return null; -- keep the newer stored version
  end if;
  new.seq := nextval('public.my_notes_seq');
  return new;
end;
$$;

drop trigger if exists lists_before_write on public.lists;
create trigger lists_before_write
  before insert or update on public.lists
  for each row execute function public.my_notes_before_write();

drop trigger if exists items_before_write on public.items;
create trigger items_before_write
  before insert or update on public.items
  for each row execute function public.my_notes_before_write();

-- ---------------------------------------------------------------- security (RLS)
-- Only the signed-in owner can read or write their own rows.
alter table public.lists enable row level security;
alter table public.items enable row level security;

drop policy if exists "Owner can do everything" on public.lists;
create policy "Owner can do everything" on public.lists
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Owner can do everything" on public.items;
create policy "Owner can do everything" on public.items
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Visitors who are not signed in get nothing at all.
revoke all on public.lists from anon;
revoke all on public.items from anon;
revoke all on sequence public.my_notes_seq from anon;

grant select, insert, update, delete on public.lists to authenticated;
grant select, insert, update, delete on public.items to authenticated;
grant usage, select on sequence public.my_notes_seq to authenticated;

-- ---------------------------------------------------------------- realtime
-- Lets other devices hear about changes instantly.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'lists'
  ) then
    alter publication supabase_realtime add table public.lists;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'items'
  ) then
    alter publication supabase_realtime add table public.items;
  end if;
end;
$$;
