-- The Edge Function uses the service_role key for trusted profile, conversation,
-- and message synchronization. Bypassing RLS does not grant SQL table privileges.
grant usage on schema public to service_role;
grant select, insert, update, delete on table
  public.profiles,
  public.conversations,
  public.messages
to service_role;
grant usage, select on all sequences in schema public to service_role;
