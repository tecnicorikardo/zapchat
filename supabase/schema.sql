-- ============================================================================
-- ZapChat Hybrid Architecture: Supabase PostgreSQL + Realtime + Storage Schema
-- ============================================================================
-- Execute this script in the Supabase SQL Editor.
-- Compatible with Firebase Auth (via Supabase Third-Party Auth JWT `sub` claim)
-- or Supabase Auth (`auth.uid()`).

create extension if not exists "pgcrypto";

-- Helper to resolve the authenticated user's UID from JWT `sub` (supports Firebase UID & Supabase UUID)
create or replace function public.current_user_uid()
returns text
language sql
stable
as $$
  select coalesce(auth.jwt() ->> 'sub', auth.uid()::text);
$$;

-- ============================================================================
-- 1. PROFILES TABLE (Synced with Firebase Auth UID)
-- ============================================================================
create table if not exists public.profiles (
  id text primary key, -- Matches Firebase Auth UID
  email text unique not null,
  display_name text not null check (char_length(display_name) between 1 and 80),
  bio text not null default 'Disponível' check (char_length(bio) <= 200),
  avatar_url text check (avatar_url is null or char_length(avatar_url) <= 1000),
  is_online boolean not null default false,
  show_online_status boolean not null default true,
  last_seen timestamptz not null default now(),
  fcm_token text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_email on public.profiles (lower(email));
create index if not exists idx_profiles_display_name on public.profiles (lower(display_name));

-- ============================================================================
-- 2. CONVERSATIONS TABLE (1:1 Direct Chats)
-- ============================================================================
create table if not exists public.conversations (
  id text primary key, -- Deterministic sorted pair: min(uid1,uid2)_max(uid1,uid2)
  participant_one text not null references public.profiles(id) on delete cascade,
  participant_two text not null references public.profiles(id) on delete cascade,
  last_message text not null default '' check (char_length(last_message) <= 1000),
  last_message_type text not null default 'TEXT' check (last_message_type in ('TEXT', 'IMAGE', 'FILE')),
  last_message_sender_id text,
  last_message_at timestamptz not null default now(),
  typing_user_ids text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint participants_distinct check (participant_one <> participant_two)
);

create index if not exists idx_conversations_p1 on public.conversations (participant_one, last_message_at desc);
create index if not exists idx_conversations_p2 on public.conversations (participant_two, last_message_at desc);

-- ============================================================================
-- 3. MESSAGES TABLE
-- ============================================================================
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id text not null references public.conversations(id) on delete cascade,
  sender_id text not null references public.profiles(id) on delete cascade,
  content text not null default '' check (char_length(content) <= 4000),
  media_url text check (media_url is null or char_length(media_url) <= 1000),
  media_name text check (media_name is null or char_length(media_name) <= 255),
  firebase_message_id text unique,
  push_sent_at timestamptz,
  message_type text not null default 'TEXT' check (message_type in ('TEXT', 'IMAGE', 'FILE')),
  status text not null default 'SENT' check (status in ('SENT', 'DELIVERED', 'READ')),
  is_deleted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_messages_conversation_created
  on public.messages (conversation_id, created_at asc);

-- ============================================================================
-- 4. AUTOMATIC UPDATED_AT & CONVERSATION METADATA TRIGGERS
-- ============================================================================
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_conversations_updated_at on public.conversations;
create trigger trg_conversations_updated_at
  before update on public.conversations
  for each row execute function public.set_updated_at();

drop trigger if exists trg_messages_updated_at on public.messages;
create trigger trg_messages_updated_at
  before update on public.messages
  for each row execute function public.set_updated_at();

create or replace function public.sync_conversation_last_message()
returns trigger
language plpgsql
security definer
as $$
begin
  update public.conversations
  set
    last_message = case
      when new.is_deleted then 'Mensagem apagada'
      when new.message_type = 'IMAGE' then '📷 Foto'
      when new.message_type = 'FILE' then coalesce('📎 ' || new.media_name, '📎 Arquivo')
      else left(new.content, 200)
    end,
    last_message_type = new.message_type,
    last_message_sender_id = new.sender_id,
    last_message_at = new.created_at,
    updated_at = now()
  where id = new.conversation_id;
  return new;
end;
$$;

drop trigger if exists trg_messages_sync_conversation on public.messages;
create trigger trg_messages_sync_conversation
  after insert on public.messages
  for each row execute function public.sync_conversation_last_message();

-- ============================================================================
-- 5. ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================
alter table public.profiles enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;

-- Edge Functions use the service_role key for trusted server-side syncs.
-- RLS bypass does not replace PostgreSQL table privileges, so grant them explicitly.
grant usage on schema public to service_role;
grant select, insert, update, delete on table
  public.profiles,
  public.conversations,
  public.messages
to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Helper: check if caller is a participant of the conversation
create or replace function public.is_conversation_participant(conv_id text)
returns boolean
language sql
stable
security definer
as $$
  select exists (
    select 1 from public.conversations c
    where c.id = conv_id
      and (c.participant_one = public.current_user_uid()
           or c.participant_two = public.current_user_uid())
  );
$$;

-- Profile email is private; only the owner may read the profile row.
drop policy if exists "profiles_select_authenticated" on public.profiles;
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles for select
  to authenticated
  using (id = public.current_user_uid());

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert
  to authenticated
  with check (id = public.current_user_uid());

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using (id = public.current_user_uid())
  with check (id = public.current_user_uid());

-- Conversations: only participants can read, create, or update
drop policy if exists "conversations_select_participants" on public.conversations;
create policy "conversations_select_participants"
  on public.conversations for select
  to authenticated
  using (
    participant_one = public.current_user_uid()
    or participant_two = public.current_user_uid()
  );

drop policy if exists "conversations_insert_participants" on public.conversations;
create policy "conversations_insert_participants"
  on public.conversations for insert
  to authenticated
  with check (
    participant_one = public.current_user_uid()
    or participant_two = public.current_user_uid()
  );

drop policy if exists "conversations_update_participants" on public.conversations;
create policy "conversations_update_participants"
  on public.conversations for update
  to authenticated
  using (
    participant_one = public.current_user_uid()
    or participant_two = public.current_user_uid()
  )
  with check (
    participant_one = public.current_user_uid()
    or participant_two = public.current_user_uid()
  );

-- Messages: only participants of the parent conversation can read/insert; sender can delete/edit, recipient can update status
drop policy if exists "messages_select_participants" on public.messages;
create policy "messages_select_participants"
  on public.messages for select
  to authenticated
  using (public.is_conversation_participant(conversation_id));

drop policy if exists "messages_insert_sender_participant" on public.messages;
create policy "messages_insert_sender_participant"
  on public.messages for insert
  to authenticated
  with check (
    sender_id = public.current_user_uid()
    and public.is_conversation_participant(conversation_id)
  );

drop policy if exists "messages_update_participants" on public.messages;
create policy "messages_update_participants"
  on public.messages for update
  to authenticated
  using (public.is_conversation_participant(conversation_id))
  with check (public.is_conversation_participant(conversation_id));

drop policy if exists "messages_delete_sender" on public.messages;
create policy "messages_delete_sender"
  on public.messages for delete
  to authenticated
  using (
    sender_id = public.current_user_uid()
    and public.is_conversation_participant(conversation_id)
  );

-- ============================================================================
-- 6. REALTIME PUBLICATION
-- ============================================================================
alter publication supabase_realtime add table public.profiles;
alter publication supabase_realtime add table public.conversations;
alter publication supabase_realtime add table public.messages;

-- ============================================================================
-- 7. STORAGE BUCKETS & ACCESS POLICIES
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('chat-media', 'chat-media', false)
on conflict (id) do nothing;

-- Avatars: authenticated users upload/update only in folder `{uid}/...`
drop policy if exists "avatars_public_read" on storage.objects;
create policy "avatars_public_read"
  on storage.objects for select
  using (bucket_id = 'avatars');

drop policy if exists "avatars_owner_write" on storage.objects;
create policy "avatars_owner_write"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = public.current_user_uid()
  );

drop policy if exists "avatars_owner_update" on storage.objects;
create policy "avatars_owner_update"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = public.current_user_uid()
  );

-- Chat media: stored at `{conversation_id}/{filename}`, accessible only to conversation participants
drop policy if exists "chat_media_participant_read" on storage.objects;
create policy "chat_media_participant_read"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'chat-media'
    and public.is_conversation_participant((storage.foldername(name))[1])
  );

drop policy if exists "chat_media_participant_write" on storage.objects;
create policy "chat_media_participant_write"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'chat-media'
    and public.is_conversation_participant((storage.foldername(name))[1])
  );
