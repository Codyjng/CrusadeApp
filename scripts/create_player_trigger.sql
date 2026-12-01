-- Auto-create a players row for every new Supabase auth account, and
-- backfill rows for accounts that already exist.
--
-- Run once in the Supabase dashboard -> SQL Editor. Safe to re-run.
--
-- After this runs, adding a player is: create their account (or have them
-- sign up), then click "+ Add player" in Manage and pick them from the list.

-- 1. Trigger function: fires on every new auth.users row.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.players where supabase_user_id = new.id) then
    insert into public.players (name, contact, supabase_user_id, is_organizer)
    values (
      coalesce(
        nullif(new.raw_user_meta_data->>'name', ''),
        split_part(new.email, '@', 1),
        'New Player'
      ),
      new.email,
      new.id,
      false
    );
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2. Backfill existing accounts, in three passes so existing player rows are
--    claimed instead of duplicated.

-- 2a. Link player rows whose contact email matches an account email.
update public.players p
set supabase_user_id = u.id
from auth.users u
where p.supabase_user_id is null
  and p.contact is not null
  and lower(trim(p.contact)) = lower(u.email)
  and not exists (select 1 from public.players p2 where p2.supabase_user_id = u.id);

-- 2b. Link remaining rows whose name matches the email local part.
update public.players p
set supabase_user_id = u.id
from auth.users u
where p.supabase_user_id is null
  and lower(trim(p.name)) = lower(split_part(u.email, '@', 1))
  and not exists (select 1 from public.players p2 where p2.supabase_user_id = u.id);

-- 2c. Any account still without a row gets a fresh one.
insert into public.players (name, contact, supabase_user_id, is_organizer)
select coalesce(split_part(u.email, '@', 1), 'New Player'), u.email, u.id, false
from auth.users u
where not exists (select 1 from public.players p where p.supabase_user_id = u.id);
