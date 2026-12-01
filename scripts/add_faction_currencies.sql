-- Faction currency catalog + open currency value editing.
-- 1) faction_currencies: the default currencies each faction tracks.
-- 2) Seed it from the currencies already in use.
-- 3) Rename existing goal_currencies rows to match the catalog (drop " - Name" suffixes).
-- 4) Any signed-in user may update a currency value (steppers on the OOB page
--    are for everyone); inserts and deletes stay owner-or-leader.

create table if not exists faction_currencies (
  id uuid primary key default gen_random_uuid(),
  faction_id uuid not null references factions(id) on delete cascade,
  name text not null,
  sort int not null default 0,
  created_at timestamptz not null default now()
);

alter table faction_currencies enable row level security;
drop policy if exists "read faction currencies" on faction_currencies;
create policy "read faction currencies" on faction_currencies for select using (true);

insert into faction_currencies (faction_id, name, sort)
select f.id, v.name, v.sort
from (values
  ('Tyranids',         'Tyranid Biomass',               0),
  ('Tyranids',         'Tyranid Battles Played',        1),
  ('Necrons',          'Necron Awakening Points',       0),
  ('Adeptus Custodes', 'Custodes Imperative Turns Left', 0),
  ('Astra Militarum',  'Guard Battles to Play',         0),
  ('Astra Militarum',  'Guard Battles to Win',          1),
  ('Astra Militarum',  'Guard Commendation Points',     2),
  ('T’au Empire',      'Tau Diplomat Points',           0),
  ('T’au Empire',      'Tau Military Points',           1)
) as v(faction, name, sort)
join factions f on f.name = v.faction
where not exists (
  select 1 from faction_currencies fc where fc.faction_id = f.id and fc.name = v.name
);

-- existing rows carry the owner's name as a suffix; the catalog name is enough
update goal_currencies
set name = regexp_replace(name, '\s+-\s+[^-]+$', '')
where name ~ '\s+-\s+';

-- steppers are for every user role: open value updates to any signed-in user
drop policy if exists "owner or leader writes goal currencies" on goal_currencies;
create policy "owner or leader insert goal currencies" on goal_currencies
  for insert with check (can_manage_force(force_id) or can_manage_tracker(tracker_id) or is_organizer());
create policy "owner or leader delete goal currencies" on goal_currencies
  for delete using (can_manage_force(force_id) or can_manage_tracker(tracker_id) or is_organizer());
create policy "anyone updates goal currencies" on goal_currencies
  for update using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
