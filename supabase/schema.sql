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

-- ---------------------------------------------------------------- share links
-- A share link opens ONE item for anyone who has the link, without an account.
-- The secret is the token in the link. Guests never touch the tables: they can only call the
-- two functions below, which check the token every time. Deleting the row stops the link.
create table if not exists public.shares (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  item_id     text not null,
  token       text not null unique check (length(token) >= 32), -- random, made on the device
  can_edit    boolean not null default false,
  created_at  timestamptz not null default now(),
  primary key (user_id, item_id),
  foreign key (user_id, item_id) references public.items (user_id, id) on delete cascade
);

alter table public.shares enable row level security;

drop policy if exists "Owner can do everything" on public.shares;
create policy "Owner can do everything" on public.shares
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.shares from anon;
grant select, insert, update, delete on public.shares to authenticated;

-- What a guest may see of an item (never the owner, the list, the reminder…).
create or replace function public.my_notes_shared_json(i public.items, p_can_edit boolean)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'title', i.title,
    'body', i.body,
    'kind', i.kind,
    'completed', i.completed,
    'updated_at', i.updated_at,
    'can_edit', p_can_edit
  );
$$;

-- Reads a shared item. Null when the link is wrong or stopped, or the item is in the Trash.
create or replace function public.get_shared_note(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select public.my_notes_shared_json(i, s.can_edit)
  from public.shares s
  join public.items i on i.user_id = s.user_id and i.id = s.item_id
  where s.token = p_token and i.deleted_at is null and not i.purged;
$$;

-- Saves a guest's edit (title and body only), if the link allows editing.
-- p_base is the updated_at the guest started from: if the item changed since, nothing is
-- saved and the newer version is returned instead ("conflict").
create or replace function public.update_shared_note(
  p_token text,
  p_title text,
  p_body jsonb,
  p_body_text text,
  p_base bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.shares;
  i public.items;
  new_body jsonb := nullif(p_body, 'null'::jsonb);
begin
  select * into s from public.shares where token = p_token;
  if not found then
    return jsonb_build_object('status', 'gone');
  end if;
  if not s.can_edit then
    return jsonb_build_object('status', 'denied');
  end if;

  select * into i from public.items
    where user_id = s.user_id and id = s.item_id and deleted_at is null and not purged
    for update;
  if not found then
    return jsonb_build_object('status', 'gone');
  end if;
  if p_base is distinct from i.updated_at then
    return jsonb_build_object('status', 'conflict', 'note', public.my_notes_shared_json(i, true));
  end if;

  if new_body is not null
     and (jsonb_typeof(new_body) <> 'object' or new_body ->> 'type' is distinct from 'doc') then
    raise exception 'Invalid note';
  end if;
  if length(coalesce(p_title, '')) > 2000
     or octet_length(coalesce(new_body::text, '')) > 1000000
     or octet_length(coalesce(p_body_text, '')) > 1000000 then
    raise exception 'This note is too long';
  end if;

  update public.items set
    title = coalesce(p_title, ''),
    body = new_body,
    body_text = coalesce(p_body_text, ''),
    updated_at = greatest((extract(epoch from clock_timestamp()) * 1000)::bigint, i.updated_at + 1)
  where user_id = i.user_id and id = i.id
  returning * into i;
  return jsonb_build_object('status', 'saved', 'note', public.my_notes_shared_json(i, true));
end;
$$;

revoke all on function public.my_notes_shared_json(public.items, boolean) from public, anon, authenticated;
revoke all on function public.get_shared_note(text) from public;
revoke all on function public.update_shared_note(text, text, jsonb, text, bigint) from public;
grant execute on function public.get_shared_note(text) to anon, authenticated;
grant execute on function public.update_shared_note(text, text, jsonb, text, bigint) to anon, authenticated;
