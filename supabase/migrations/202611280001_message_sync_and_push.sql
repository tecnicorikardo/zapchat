alter table public.messages
  add column if not exists firebase_message_id text,
  add column if not exists push_sent_at timestamptz;

create unique index if not exists messages_firebase_message_id_unique
  on public.messages (firebase_message_id);
