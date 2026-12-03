-- Custodes "Battles fought" currency, Endeavour-linked Dishonours, and a
-- crusade_badges catalog (UI comes later).
-- Run: python scripts/apply_sql.py scripts/custodes_badges.sql

-- 1) Custodes faction currency: battles fought. The generic OOB currency
--    stepper replaces the special Custodes card, and the faction page stops
--    falling back to the generic Objectives section.
insert into faction_currencies (faction_id, name, sort)
select f.id, 'Battles fought', 0
from factions f
where f.name ilike '%custodes%'
  and not exists (
    select 1 from faction_currencies fc
    where fc.faction_id = f.id and fc.name = 'Battles fought');

-- give every existing Custodes tracker the new currency right away
insert into goal_currencies (tracker_id, force_id, name, value)
select t.id, t.force_id, 'Battles fought', 0
from faction_goal_trackers t
join factions f on f.id = t.faction_id
where f.name ilike '%custodes%'
  and not exists (
    select 1 from goal_currencies g
    where g.tracker_id = t.id and g.name = 'Battles fought');

-- 2) link Dishonours to the Endeavour they came from, so a collapsed
--    Endeavour row can show the lasting Dishonour it carries
alter table custodes_dishonours
  add column if not exists endeavour_id uuid references custodes_endeavours(id) on delete set null;

-- 3) Crusade Badges catalog: long-term faction goals, earned once per force.
create table if not exists crusade_badges (
  id          uuid primary key default gen_random_uuid(),
  faction_id  uuid not null references factions(id) on delete cascade,
  name        text not null,
  description text,
  created_at  timestamptz not null default now()
);

alter table crusade_badges enable row level security;
drop policy if exists "read crusade badges" on crusade_badges;
create policy "read crusade badges" on crusade_badges for select using (true);
drop policy if exists "anyone writes crusade badges" on crusade_badges;
create policy "anyone writes crusade badges" on crusade_badges for all to authenticated
  using (true) with check (true);

-- Orks: the three Crusade Badges from "Launching the Waaagh!"
insert into crusade_badges (faction_id, name, description)
select f.id, v.name, v.description
from (values
  ('Ambitious Boss',
   E'Your infamy as a ferocious fighter brings mobs flooding to your garish banner as your growing Waaagh! stampedes from one thrilling fight to the next. Cities and voidcraft have fallen to your expanding horde, but this is only the beginning. Your eyes now stray to the stars. Your strength and victories have drawn other Orks in your wake, keen to share in the violence. Coteries of Oddboyz in thrall to your ambitions - and scared of your temper - have given you access to the know-wotz needed to realise your visions of bloodshed. Seize your chance, don''t slow down, just get out there and get stompin''!\n\n- Your Waaagh! has reached Stage 2.\n- You have won two or more battles.'),
  ('Rampaging Bigboss',
   E'There seems no stopping the avalanche of slaughter and riotous destruction your Waaagh! visits upon every world your armies reach. What losses and disruptive calamities have occurred among your teeming warbands have been steamrollered into insignificance - where you bother to acknowledge them at all - by your fearsome charisma and timely doses of no-nonsense violence. Roaring tides of Orks, whole blitz brigades of ramshackle war engines, herds of unruly beasts and towering war effigies follow your lead onto new battlefields aplenty, taking up your war cry with each new promise of the best punch-up in the galaxy.\n\n- Your Waaagh! has reached Stage 3.\n- You have won six or more battles.'),
  ('Grand Warlord',
   E'Your Waaagh! is known and feared amongst the greatest of Ork conquests and your name is chanted on more battlefields than even the brainiest Oddboyz can count. You have forged a trail of truly epic destruction, a warpath so grand it has surely distracted Gork and Mork from their eternal brawling. Warbands flock to your bosspole, eager for the privilege of fighting in the best Waaagh!, bulking your huge horde further, with you as the biggest, meanest and greenest Ork of them all, a hulking idol of brutality!\n\n- Your Waaagh! has reached Stage 4.\n- You have won 10 or more battles.\n- You have given five or more VEHICLE units Kustom Jobs.\n- Your Waaagh!Boss has reached Legendary rank.')
) as v(name, description)
join factions f on f.name ilike '%ork%'
where not exists (
  select 1 from crusade_badges cb where cb.faction_id = f.id and cb.name = v.name);
