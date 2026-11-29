-- Secret API keys authenticate through the service_role Postgres role.
-- Bypassing RLS does not grant SQL table privileges to that database role.
grant usage on schema public to service_role;
grant select, insert, update, delete on table
  public.profiles,
  public.conversations,
  public.messages
to service_role;
grant usage, select on all sequences in schema public to service_role;
