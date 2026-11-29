-- Add push delivery counters to public.messages for group push observability.
alter table public.messages
  add column if not exists push_sent_count integer not null default 0,
  add column if not exists push_failed_count integer not null default 0;
