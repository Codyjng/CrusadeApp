alter table public.tyranid_worlds
  add column if not exists req_used text;
