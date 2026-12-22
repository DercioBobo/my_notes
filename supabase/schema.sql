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
-- Repeating reminders and Today (see the end of this file).
alter table public.items add column if not exists repeat jsonb;
alter table public.items add column if not exists planned_on text;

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

-- These used to return jsonb. json (text) is much faster for notes with pictures: building a
-- 6 MB jsonb took about 2 s, past the 3 s a guest's request may take. Return types can't be
-- changed in place, so the old versions are dropped first (grants are given again below).
drop function if exists public.get_shared_note(text);
drop function if exists public.update_shared_note(text, text, jsonb, text, bigint);
drop function if exists public.my_notes_shared_json(public.items, boolean);

-- What a guest may see of an item (never the owner, the list, the reminder…).
create or replace function public.my_notes_shared_json(i public.items, p_can_edit boolean)
returns json
language sql
immutable
set search_path = ''
as $$
  select json_build_object(
    'title', i.title,
    'body', i.body::json,
    'kind', i.kind,
    'completed', i.completed,
    'updated_at', i.updated_at,
    'can_edit', p_can_edit
  );
$$;

-- Reads a shared item. Null when the link is wrong or stopped, or the item is in the Trash.
create or replace function public.get_shared_note(p_token text)
returns json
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
returns json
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
    return json_build_object('status', 'gone');
  end if;
  if not s.can_edit then
    return json_build_object('status', 'denied');
  end if;

  select * into i from public.items
    where user_id = s.user_id and id = s.item_id and deleted_at is null and not purged
    for update;
  if not found then
    return json_build_object('status', 'gone');
  end if;
  if p_base is distinct from i.updated_at then
    return json_build_object('status', 'conflict', 'note', public.my_notes_shared_json(i, true));
  end if;

  if new_body is not null
     and (jsonb_typeof(new_body) <> 'object' or new_body ->> 'type' is distinct from 'doc') then
    raise exception 'Invalid note';
  end if;
  -- Pictures are stored inside the note (about 0.1–0.5 MB each), so the note itself may be
  -- big; its plain text may not.
  if length(coalesce(p_title, '')) > 2000
     or octet_length(coalesce(new_body::text, '')) > 20000000
     or octet_length(coalesce(p_body_text, '')) > 1000000 then
    raise exception 'NOTE_TOO_BIG';
  end if;

  update public.items set
    title = coalesce(p_title, ''),
    body = new_body,
    body_text = coalesce(p_body_text, ''),
    updated_at = greatest((extract(epoch from clock_timestamp()) * 1000)::bigint, i.updated_at + 1)
  where user_id = i.user_id and id = i.id
  returning * into i;
  return json_build_object('status', 'saved', 'note', public.my_notes_shared_json(i, true));
end;
$$;

revoke all on function public.my_notes_shared_json(public.items, boolean) from public, anon, authenticated;
revoke all on function public.get_shared_note(text) from public;
revoke all on function public.update_shared_note(text, text, jsonb, text, bigint) from public;
grant execute on function public.get_shared_note(text) to anon, authenticated;
grant execute on function public.update_shared_note(text, text, jsonb, text, bigint) to anon, authenticated;

-- ================================================================ push notifications
-- Reminders reach a phone or browser even when My Notes is closed (Web Push).
-- Each device that allowed notifications has a row here. The scheduled job (see
-- scripts/setup-push.mjs) calls the send-reminders Edge Function when a reminder is due.

create table if not exists public.push_subscriptions (
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint     text primary key,           -- the device's push address
  p256dh       text not null,
  auth         text not null,
  user_agent   text not null default '',
  created_at   timestamptz not null default now(),
  last_sent_at timestamptz
);
alter table public.push_subscriptions enable row level security;
drop policy if exists "Owner can do everything" on public.push_subscriptions;
create policy "Owner can do everything" on public.push_subscriptions
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);
-- New tables get no permissions by default on newer projects: the app (through the policy
-- above) and the server function need these.
grant select, insert, update, delete on public.push_subscriptions to authenticated, service_role;
revoke all on public.push_subscriptions from anon;

-- Saves this device for the signed-in user. A browser that was signed in to another account
-- before moves to this one (the push address belongs to the browser, not to the account).
create or replace function public.my_notes_save_push(
  p_endpoint text, p_p256dh text, p_auth text, p_user_agent text
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if p_endpoint !~ '^https://' or length(p_endpoint) > 2000
     or length(p_p256dh) > 200 or length(p_auth) > 100 then
    raise exception 'Invalid push subscription';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(coalesce(p_user_agent, ''), 300))
  on conflict (endpoint) do update set
    user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
    user_agent = excluded.user_agent;
end;
$$;
revoke all on function public.my_notes_save_push(text, text, text, text) from public, anon;
grant execute on function public.my_notes_save_push(text, text, text, text) to authenticated;

-- Which reminders were already pushed, so each one is sent once (to all of a user's devices).
create table if not exists public.reminder_pushes (
  user_id    uuid not null references auth.users (id) on delete cascade,
  item_id    text not null,
  remind_at  bigint not null,
  sent_at    timestamptz not null default now(),
  primary key (user_id, item_id, remind_at)
);
alter table public.reminder_pushes enable row level security; -- no policies: server only

create index if not exists items_remind_at_idx on public.items (remind_at)
  where remind_at is not null and not completed and deleted_at is null and not purged;

-- Reminders due now (up to an hour late) that were not pushed yet: an item's own, and those on
-- checklist lines in its note ("Book flights @fri 9am": the line's attrs remindAt and rid, see
-- src/lib/stepReminderEditor.ts). push_key is the item id, or "item#line" for a line.
-- (Dropped first: the columns changed when reminders on checklist lines came.)
drop function if exists public.my_notes_claim_due_reminders();
drop function if exists public.my_notes_has_due_reminders();
drop view if exists public.my_notes_due_reminders;

-- Only notes with a line reminder are read line by line (same test as the view's).
create index if not exists items_step_reminders_idx on public.items (user_id)
  where jsonb_path_exists(body, 'lax $.**.remindAt ? (@ != null)')
    and not completed and deleted_at is null and not purged;

create view public.my_notes_due_reminders with (security_invoker = true) as
  select r.user_id, r.item_id, r.push_key, r.title, r.body_text, r.remind_at,
         coalesce(l.id, 'inbox') as list_id, r.kind, r.repeat, r.step_text
  from (
    select i.user_id, i.id as item_id, i.id as push_key, i.title, i.body_text, i.remind_at,
           i.list_id, i.kind, i.repeat, null::text as step_text
    from public.items i
    where i.remind_at is not null
      and not i.completed and i.deleted_at is null and not i.purged
      and i.remind_at <= (extract(epoch from now()) * 1000)::bigint
      and i.remind_at > (extract(epoch from now()) * 1000)::bigint - 3600000
    union all
    select i.user_id, i.id, i.id || '#' || (s.line -> 'attrs' ->> 'rid'), i.title, i.body_text,
           (s.line -> 'attrs' ->> 'remindAt')::bigint, i.list_id, i.kind, null::jsonb,
           coalesce((select string_agg(t #>> '{}', '')
                     from jsonb_path_query(s.line, 'lax $.content[0].content[*].text') t), '')
    from public.items i
    cross join lateral jsonb_path_query(
      i.body,
      'lax $.** ? (@.type == "taskItem" && @.attrs.remindAt != null && exists(@.attrs.rid) && @.attrs.checked != true)'
    ) as s(line)
    where jsonb_path_exists(i.body, 'lax $.**.remindAt ? (@ != null)')
      and not i.completed and i.deleted_at is null and not i.purged
  ) r
  left join public.lists l
    on l.user_id = r.user_id and l.id = r.list_id and l.deleted_at is null
  where r.remind_at <= (extract(epoch from now()) * 1000)::bigint
    and r.remind_at > (extract(epoch from now()) * 1000)::bigint - 3600000
    and not exists (
      select 1 from public.reminder_pushes p
      where p.user_id = r.user_id and p.item_id = r.push_key and p.remind_at = r.remind_at
    );
revoke all on public.my_notes_due_reminders from public, anon, authenticated;

-- Cheap check for the scheduled job: only call the Edge Function when something is due.
create function public.my_notes_has_due_reminders() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.my_notes_due_reminders);
$$;

-- Marks the due reminders as sent and returns them (two runs at once never both get one).
-- step_text is null for an item's own reminder.
create function public.my_notes_claim_due_reminders()
returns table (user_id uuid, item_id text, push_key text, list_id text, title text, body_text text,
               remind_at bigint, kind text, repeat jsonb, step_text text)
language sql security definer set search_path = public as $$
  with due as (select * from public.my_notes_due_reminders),
  claimed as (
    insert into public.reminder_pushes (user_id, item_id, remind_at)
    select d.user_id, d.push_key, d.remind_at from due d
    on conflict do nothing
    returning reminder_pushes.user_id, reminder_pushes.item_id, reminder_pushes.remind_at
  )
  select c.user_id, d.item_id, d.push_key, d.list_id, d.title, left(d.body_text, 200), c.remind_at,
         d.kind, d.repeat, d.step_text
  from claimed c
  join due d on d.user_id = c.user_id and d.push_key = c.item_id and d.remind_at = c.remind_at;
$$;
revoke all on function public.my_notes_has_due_reminders() from public, anon, authenticated;
revoke all on function public.my_notes_claim_due_reminders() from public, anon, authenticated;
grant execute on function public.my_notes_claim_due_reminders() to service_role;

-- ---------------------------------------------------------------- repeating reminders, Today
-- repeat: the rule as JSON ({ every, time, tz, days?, date?, month? }, see src/lib/repeat.ts).
-- planned_on: 'YYYY-MM-DD' (the device's local date) when added to Today.

-- Moves one reminder (server only): a repeating note to its next date after it was pushed,
-- or a snooze from the notification. Only if the reminder is still the one that was pushed
-- (a snooze may also follow the server's own move of a repeating reminder).
create or replace function public.my_notes_move_reminder(
  p_user uuid, p_item text, p_from bigint, p_to bigint, p_snooze boolean default false
) returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.items
     set remind_at = p_to,
         updated_at = greatest(updated_at + 1, (extract(epoch from clock_timestamp()) * 1000)::bigint)
   where user_id = p_user and id = p_item
     and deleted_at is null and not purged and not completed
     and (remind_at = p_from or (p_snooze and repeat is not null and remind_at > p_from));
  get diagnostics n = row_count;
  return n > 0;
end;
$$;
revoke all on function public.my_notes_move_reminder(uuid, text, bigint, bigint, boolean) from public, anon, authenticated;
grant execute on function public.my_notes_move_reminder(uuid, text, bigint, bigint, boolean) to service_role;
