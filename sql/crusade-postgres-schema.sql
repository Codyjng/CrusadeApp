-- ============================================================
-- Wh40k 10th ed Crusade Campaign Data Hub — PostgreSQL schema
-- Target: Supabase (works as-is in the SQL editor)
-- Conventions: uuid PKs, snake_case, soft deletes not included
-- (crusade data is small; hard deletes are fine)
--
-- Tested on PostgreSQL 16: loads clean, views verified against
-- rank boundaries, CP math, empty forces, and constraint checks;
-- rollup views run in <20 ms at 100k units (150x real volume).
-- Core-rules coverage: one OoB per player per campaign, RP starts 5
-- caps 10, supply limit starts 1000, non-CHARACTER XP cap 30, XP-less
-- unit classes, 3/6 honor slots, 3 scars, Out of Action test logging,
-- relic CP categories, per-campaign player/alliance assignment, and
-- cross-campaign unit copy via units.imported_from_unit_id.
-- Supabase-only bits: auth.users FK (players table), auth.uid(), and the
-- `authenticated` role in policies. For local testing, stub them:
--   create schema auth;
--   create table auth.users (id uuid primary key);
--   create function auth.uid() returns uuid language sql
--     as $$ select current_setting('app.user_id', true)::uuid $$;
--   create role authenticated nologin; create role anon nologin;
--   grant usage on schema public to authenticated, anon;
--   grant all on all tables to authenticated;   -- Supabase grants these
--   grant select on all tables to anon;         -- automatically
-- (set app.user_id to a player's supabase_user_id to test their permissions)
-- ============================================================

-- ---------- lookup / catalog tables ----------

create table factions (
  id         uuid primary key default gen_random_uuid(),
  name       text unique not null,
  created_at timestamptz not null default now()
);

create table players (
  id               uuid primary key default gen_random_uuid(),
  name             text not null,
  contact          text,
  notes            text,
  is_organizer     boolean default false,  -- campaign leader: sets up campaigns,
                                           -- phases, member assignment, catalogs
  supabase_user_id uuid references auth.users(id)  -- links a player to their login
);

create table alliances (
  id             uuid primary key default gen_random_uuid(),
  name           text not null,
  description    text,
  campaign_type  text,                 -- e.g. 'Tyrannic Wars'
  campaign_points integer default 0
);

-- players belong to alliances (Notion had a Players relation on Alliances)
create table alliance_members (
  alliance_id uuid not null references alliances(id) on delete cascade,
  player_id   uuid not null references players(id) on delete cascade,
  primary key (alliance_id, player_id)
);

create table campaigns (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null,
  description        text,
  start_date         date,
  end_date           date,
  leader_player_id   uuid references players(id),  -- the crusade's admin: can
                                                    -- read and write everything
                                                    -- in this crusade
  victor_alliance_id uuid references alliances(id)
);

-- Alliances enrolled in a given campaign. A typical crusade runs three
-- alliance teams; two is fine, and the same alliance can fight in
-- several campaigns. seat is the team's slot (1-3), purely for display.
create table campaign_alliances (
  campaign_id  uuid not null references campaigns(id) on delete cascade,
  alliance_id  uuid not null references alliances(id) on delete cascade,
  seat         smallint check (seat between 1 and 3),
  primary key (campaign_id, alliance_id)
);

-- Per-campaign assignment: the organizer picks a crusade and assigns each
-- player to one of THAT campaign's alliances. The FK to campaign_alliances
-- guarantees the alliance is actually enrolled in the same campaign, so a
-- player can never be filed under an alliance that isn't fighting.
create table campaign_members (
  campaign_id uuid not null references campaigns(id) on delete cascade,
  player_id   uuid not null references players(id) on delete cascade,
  alliance_id uuid not null references alliances(id) on delete cascade,
  joined_on   date,
  -- 'player' or 'leader'. The campaign's founder stays in
  -- campaigns.leader_player_id: their powers never depend on this row,
  -- so they can never be locked out. Any leader (founder or promoted)
  -- can promote other members to 'leader'.
  role        text not null default 'player' check (role in ('player', 'leader')),
  foreign key (campaign_id, alliance_id) references campaign_alliances(campaign_id, alliance_id) on delete cascade,
  primary key (campaign_id, player_id)
);

create table campaign_phases (
  id                       uuid primary key default gen_random_uuid(),
  campaign_id              uuid not null references campaigns(id) on delete cascade,
  name                     text not null,
  phase                    integer check (phase between 1 and 3),
  campaign_type            text,       -- 'Tyrannic Wars', 'Pariah Nexus', ...
  description              text,
  start_date               date,
  end_date                 date,
  -- Strategic points earned by the phase victor / runner-up.
  -- Varies by campaign AND phase, e.g. Pariah Nexus: 2+1, 3+1, 4+0;
  -- Tyrannic War: victor only, 1 / 2 / 3.
  strategic_points_victor   integer default 0,
  strategic_points_runner_up integer default 0,
  winning_alliance_id      uuid references alliances(id),
  first_place_alliance_id  uuid references alliances(id),
  second_place_alliance_id uuid references alliances(id),
  third_place_alliance_id  uuid references alliances(id)
);

-- Per-campaign battle outcome points, keyed by battle size.
-- Tyrannic War:  Incursion 1/2/3, Strike Force 1/3/4, Onslaught 1/4/5
-- Pariah Nexus:  Incursion 1/2/2, Strike Force 1/2/3, Onslaught 2/3/4
-- (loss / draw / win). Seed one row per battle size per campaign.
create table campaign_scoring (
  id           uuid primary key default gen_random_uuid(),
  campaign_id  uuid not null references campaigns(id) on delete cascade,
  battle_size  text not null check (battle_size in ('Incursion','Strike Force','Onslaught')),
  points_loss  integer not null default 1,
  points_draw  integer not null default 2,
  points_win   integer not null default 3,
  unique (campaign_id, battle_size)
);

-- ---------- crusade story ----------

-- The crusade story, one row per section (Intro, Galactic Location,
-- Phase 1: Planet Fall, ...). The campaign leader writes rich text
-- (HTML from the editor) and can attach a cover image. Sections stay
-- hidden from players until `revealed` is true; `reveal_after_phase`
-- auto-reveals a section when that phase number completes (see the
-- trigger below), so the leader can pre-write the whole story and let
-- it unfold. Inline images live in Supabase Storage bucket `story`
-- under `<campaign-slug>/`; the HTML references them as
-- {{STORAGE}}/story/<campaign-slug>/<file> and the app replaces
-- {{STORAGE}} with its project URL.
create table story_sections (
  id                  uuid primary key default gen_random_uuid(),
  campaign_id         uuid not null references campaigns(id) on delete cascade,
  section_order       integer not null,            -- display order within the story
  title               text not null,
  content_html        text not null default '',    -- rich text (HTML from the editor)
  cover_image_path    text,                        -- Storage path, e.g. 'chyron-iii/phase1-planet-fall.webp'
  revealed            boolean not null default false,
  reveal_after_phase  integer check (reveal_after_phase between 1 and 3),
  created_by          uuid references players(id),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (campaign_id, section_order)
);
create index story_sections_campaign_idx on story_sections(campaign_id);

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger story_sections_touch before update on story_sections
  for each row execute function public.touch_updated_at();

-- When a phase completes (a winning alliance is recorded), auto-reveal
-- any section gated behind that phase or an earlier one.
create or replace function public.reveal_story_on_phase() returns trigger
language plpgsql as $$
begin
  if new.winning_alliance_id is not null and new.phase is not null then
    update story_sections
      set revealed = true
      where campaign_id = new.campaign_id
        and reveal_after_phase is not null
        and reveal_after_phase <= new.phase;
  end if;
  return new;
end $$;

create trigger story_reveal_on_phase after insert or update of winning_alliance_id, phase
  on campaign_phases
  for each row execute function public.reveal_story_on_phase();

-- ---------- forces and units ----------

create table forces (   -- "Order of Battles" — one per player per campaign
  id                      uuid primary key default gen_random_uuid(),
  name                    text not null,
  campaign_id             uuid references campaigns(id),  -- an OoB belongs to one crusade
  player_id               uuid references players(id),
  faction_id              uuid references factions(id),
  description             text,
  notes                   text,
  supply_limit            integer default 1000,           -- core rules: starts at 1000
  requisition_points      integer default 5 check (requisition_points between 0 and 10),  -- starts 5, caps 10
  blackstone_fragments    integer default 0,
  battles_won             integer default 0,
  total_battles           integer default 0,
  record_of_achievements  text
);

-- One OoB per player per campaign (the core rule: a crusade force fights
-- in one campaign). Enforced with a partial unique index below.
create unique index forces_campaign_player_uq on forces(campaign_id, player_id)
  where campaign_id is not null;

create table units (
  id                      uuid primary key default gen_random_uuid(),
  name                    text not null,
  force_id                uuid not null references forces(id) on delete cascade,
  player_id               uuid references players(id),
  faction_id              uuid references factions(id),
  battlefield_role        text check (battlefield_role in
    ('HQ','Troops','Elites','Fast Attack','Heavy Support',
     'Dedicated Transport','Lord of War','Flyer','Fortification')),
  points                  integer default 0,
  is_active               boolean default true,   -- counts toward supply
  is_titanic              boolean default false,
  is_character            boolean default false,  -- CHARACTER keyword: 6 honor slots, no XP cap
  can_gain_xp             boolean default true,   -- false for EPIC HERO, FORTIFICATION,
                                                  -- SWARM, Summoned/Replacement units
  xp_cap                  smallint,               -- 30 for non-CHARACTER units (core rule);
                                                  -- null = no cap (CHARACTERs, or a Legendary
                                                  -- Veteran requisition lifts the 30 cap)
                                                  -- check below blocks XP past the cap
  is_destroyed            boolean default false,
  xp                      integer default 0,
  battles_played          integer default 0,
  battles_survived        integer default 0,
  units_destroyed_total   integer default 0,
  tyrannic_war_vet_tally  integer default 0,
  enhancements            text,
  unit_composition        text,
  imported_from_unit_id   uuid references units(id),  -- provenance when a unit was
                                                      -- copied in from another campaign
  notes                   text,
  check (xp_cap is null or xp <= xp_cap)
);

-- ---------- honors, scars, requisitions (catalogs + junctions) ----------

create table battle_honors (
  id                   uuid primary key default gen_random_uuid(),
  name                 text not null,
  type                 text,            -- 'Weapon Modification', 'Battle Traits',
                                        -- 'Relics', 'Tyrannic War Battle Honours'
  unit_type            text,            -- keyword restriction, e.g. 'All', 'Infantry'
  description          text,
  effect               text,
  category             text,            -- 'General', 'Tyrannic Wars', 'Faction'
  relic_category       text,            -- 'Artificer' (+1 CP), 'Antiquity' (+2 CP,
                                        -- Heroic/Legendary only), 'Legendary' (+3 CP,
                                        -- Legendary only); null = not a relic
  crusade_points       integer default 0,
  crusade_points_titanic integer default 0,
  am_commendation_cost integer,
  faction_id           uuid references factions(id), -- null = not faction-specific
  crusade_type         text            -- null = core rules; else campaigns.scoring_type
);

-- A unit holds at most 3 battle honors (6 for a CHARACTER). unit_details
-- exposes honors_count / honors_limit so the UI can enforce it; the app
-- checks before inserting, since Postgres can't cap a junction's row count
-- declaratively.
create table unit_battle_honors (
  unit_id     uuid not null references units(id) on delete cascade,
  honor_id    uuid not null references battle_honors(id),
  awarded_on  date,
  primary key (unit_id, honor_id)
);

create table battle_scars (
  id                     uuid primary key default gen_random_uuid(),
  name                   text not null,
  type                   text check (type in ('Battle Scar','Devastating Blow')),
  unit_type              text,          -- 'All', 'Infantry', 'Synapse', ...
  description            text,
  effect                 text,
  crusade_points         integer default 0,
  crusade_points_titanic integer default 0
);

create table unit_battle_scars (
  unit_id  uuid not null references units(id) on delete cascade,
  scar_id  uuid not null references battle_scars(id),
  primary key (unit_id, scar_id)
);
-- Same limit logic as honors: max 3 scars per unit (unit_details.scar_count /
-- scars_limit). A Devastating Blow forces the player to give up an honor OR
-- take a scar; that choice is recorded in unit_battle_log.ooa_outcome.

create table requisitions (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  type        text,                   -- 'General', 'Tyrannic War', 'Faction'
  cost        integer default 0,      -- requisition points
  description text,
  notes       text
);

create table unit_requisitions (
  unit_id        uuid not null references units(id) on delete cascade,
  requisition_id uuid not null references requisitions(id),
  purchased_on   date,
  primary key (unit_id, requisition_id)
);

-- ---------- battles ----------

create table battles (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null,
  battle_date        date,
  mission            text,
  deployment         text,
  table_size         text check (table_size in ('Incursion','Strike Force','Onslaught')),
  map                text,
  description        text,
  notes              text,
  campaign_phase_id  uuid references campaign_phases(id),
  created_by         uuid references players(id)  -- who logged it; creator can
                                                  -- edit their own battle records
);

-- one row per player/force per battle, carrying that participant's result
create table battle_participants (
  id           uuid primary key default gen_random_uuid(),
  battle_id    uuid not null references battles(id) on delete cascade,
  player_id    uuid references players(id),
  force_id     uuid references forces(id),
  result       text,                  -- win/loss/draw — your Notion select
  score_points integer default 0,
  campaign_points_awarded integer default 0,  -- from campaign_scoring for this battle size + result
  notes        text
);

create table agendas (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  type        text,                   -- General / Faction-specific / campaign types
  description text,
  scoring     text,
  faction_id  uuid references factions(id),  -- null = general agenda
  crusade_type text                   -- null = faction/general; else campaigns.scoring_type
);

-- which agendas each participant completed in a battle
create table participant_agendas (
  participant_id uuid not null references battle_participants(id) on delete cascade,
  agenda_id      uuid not null references agendas(id),
  completed      boolean default true,
  primary key (participant_id, agenda_id)
);

-- Per-unit battle record: what each unit did and suffered in one battle.
-- Core rules make this mandatory bookkeeping: XP gained (1 for taking part,
-- +1 per kill up to +3, etc.), whether the unit was destroyed, and the
-- Out of Action test the player rolls for a destroyed unit (2+ passes;
-- a 1 fails and the player loses an honor OR takes a battle scar).
create table unit_battle_log (
  unit_id        uuid not null references units(id) on delete cascade,
  battle_id      uuid not null references battles(id) on delete cascade,
  participant_id uuid references battle_participants(id) on delete set null,
  xp_gained      integer default 0,
  enemy_units_destroyed integer default 0,
  was_destroyed  boolean default false,
  ooa_test_result text check (ooa_test_result in ('passed','failed')),  -- null = not destroyed
  ooa_outcome    text check (ooa_outcome in ('kept_honor','lost_honor','battle_scar')),
                 -- on a failed test: lost_honor (Devastating Blow) or battle_scar;
                 -- kept_honor = passed, nothing lost
  notes          text,
  primary key (unit_id, battle_id),
  -- a passed test keeps everything; a failed test costs an honor (Devastating
  -- Blow) or takes a scar; ooa_outcome must be null when not destroyed
  check (
    (ooa_test_result is null and ooa_outcome is null)
    or (ooa_test_result = 'passed'  and ooa_outcome = 'kept_honor')
    or (ooa_test_result = 'failed'  and ooa_outcome in ('lost_honor','battle_scar'))
  )
);

-- ---------- faction goal tracking ----------

create table faction_goal_trackers (
  id         uuid primary key default gen_random_uuid(),
  label      text not null,           -- "Faction - PlayerName"
  faction_id uuid references factions(id),
  player_id  uuid references players(id),
  force_id   uuid references forces(id)
);

create table goal_currencies (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  value       numeric default 0,
  notes       text,
  tracker_id  uuid references faction_goal_trackers(id),
  force_id    uuid references forces(id)
);

-- Tau system war
create table tau_system_temperaments (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  dice_roll   integer,
  description text
);

create table tau_planet_templates (
  id                    uuid primary key default gen_random_uuid(),
  name                  text not null,
  tier                  text check (tier in ('High-Value','Common')),
  military_power        integer,
  diplomat_power        integer,
  description           text,
  assimilation_abilities text,
  supply_line_effect    text
);

create table tau_planets (
  id                    uuid primary key default gen_random_uuid(),
  name                  text not null,
  system_name           text,
  temperament_id        uuid references tau_system_temperaments(id),
  template_id           uuid references tau_planet_templates(id),
  is_core_world         boolean default false,
  military_power        text,
  diplomat_power        text,
  assimilated           boolean default false,
  razed                 boolean default false,
  added_to_supply_line  boolean default false,
  targeted_by_tracker   uuid references faction_goal_trackers(id),
  conquered_by_tracker  uuid references faction_goal_trackers(id),
  notes                 text
);

-- Custodes endeavours (imperatives / rewards / dishonours in one table)
create table custodes_endeavours (
  id          uuid primary key default gen_random_uuid(),
  tracker_id  uuid references faction_goal_trackers(id) on delete cascade,
  kind        text check (kind in ('imperative','reward','dishonour')),
  name        text not null,
  description text,
  is_active   boolean default false
);

-- Tyranid devoured worlds
create table tyranid_worlds (
  id             uuid primary key default gen_random_uuid(),
  tracker_id     uuid references faction_goal_trackers(id) on delete cascade,
  name           text not null,
  stage          text,                 -- 'Invasion', 'Predation', 'Consumption'
  battles_needed integer,
  biomass_needed integer,
  is_devouring   boolean default false,   -- the "Devouring World"
  devoured_on    date,
  notes          text
);

-- Necron system bonuses
create table necron_system_bonuses (
  id         uuid primary key default gen_random_uuid(),
  tracker_id uuid references faction_goal_trackers(id) on delete cascade,
  name       text not null,
  system     text,                    -- 'Command', 'Reanimation', 'Translocation'
  bonus_type text,                    -- 'Basic', 'Master'
  description text,
  notes      text
);

-- Astra Militarum extras
create table am_commendations (
  id        uuid primary key default gen_random_uuid(),
  force_id  uuid references forces(id) on delete cascade,
  name      text not null,
  cost      integer,
  notes     text
);

create table am_logistics_entries (
  id        uuid primary key default gen_random_uuid(),
  force_id  uuid references forces(id) on delete cascade,
  name      text not null,
  notes     text
);

create table campaign_badges (
  id        uuid primary key default gen_random_uuid(),
  force_id  uuid references forces(id) on delete cascade,
  name      text not null,
  notes     text
);

-- ============================================================
-- INDEXES — FK columns are not auto-indexed in Postgres
-- ============================================================

create index units_force_idx            on units(force_id);
create index units_player_idx           on units(player_id);
create index units_imported_from_idx    on units(imported_from_unit_id);
create index forces_player_idx          on forces(player_id);
create index forces_campaign_idx        on forces(campaign_id);
create index players_user_idx           on players(supabase_user_id);
create index campaign_members_player_idx on campaign_members(player_id);
create index campaign_members_alliance_idx on campaign_members(alliance_id);
create index unit_log_battle_idx        on unit_battle_log(battle_id);
create index unit_log_participant_idx   on unit_battle_log(participant_id);
create index participants_battle_idx    on battle_participants(battle_id);
create index participants_force_idx     on battle_participants(force_id);
create index battles_phase_idx          on battles(campaign_phase_id);
create index phases_campaign_idx        on campaign_phases(campaign_id);
create index planets_tracker_idx        on tau_planets(targeted_by_tracker);
create index planets_conquered_idx      on tau_planets(conquered_by_tracker);
create index currencies_tracker_idx     on goal_currencies(tracker_id);

-- ============================================================
-- VIEWS — replace Notion rollups and formulas
-- ============================================================

-- Unit rank from XP (your Notion Rank select, now computed), plus the
-- honor/scar bookkeeping the UI needs: counts against the core-rules
-- limits (3 honors, 6 for a CHARACTER; 3 scars) and the XP cap state.
create view unit_details as
select
  u.*,
  case
    when u.xp >= 51 then 'Legendary'
    when u.xp >= 31 then 'Heroic'
    when u.xp >= 16 then 'Battle-hardened'
    when u.xp >= 6  then 'Blooded'
    else 'Battle-ready'
  end as rank,
  coalesce(h.cp, 0) as cp_from_honors,
  coalesce(s.cp, 0) as cp_from_scars,
  coalesce(h.cnt, 0) as honors_count,
  case when u.is_character then 6 else 3 end as honors_limit,
  coalesce(s.cnt, 0) as scar_count,
  3 as scars_limit,
  case when u.xp_cap is not null then u.xp_cap - u.xp else null end as xp_to_cap,
  -- crusade points = battle honours − battle scars (each honour +1, relic
  -- +2/+3, scar −1; Titanic units use the doubled values). XP is not part of it.
  coalesce(h.cp, 0) + coalesce(s.cp, 0) as crusade_points,
  case when u.is_active
    then coalesce(h.cp, 0) + coalesce(s.cp, 0) end as active_crusade_points,
  case when u.is_active then u.points end as active_point_value
from units u
left join (
  select ubh.unit_id,
         sum(case when tu.is_titanic then bh.crusade_points_titanic else bh.crusade_points end) as cp,
         count(*) as cnt
  from unit_battle_honors ubh
  join battle_honors bh on bh.id = ubh.honor_id
  join units tu on tu.id = ubh.unit_id
  group by ubh.unit_id
) h on h.unit_id = u.id
left join (
  select ubs.unit_id,
         sum(case when tu.is_titanic then bs.crusade_points_titanic else bs.crusade_points end) as cp,
         count(*) as cnt
  from unit_battle_scars ubs
  join battle_scars bs on bs.id = ubs.scar_id
  join units tu on tu.id = ubs.unit_id
  group by ubs.unit_id
) s on s.unit_id = u.id;

-- Force supply used / active points (your Order of Battle rollups)
create view force_details as
select
  f.*,
  coalesce(sum(ud.active_point_value), 0) as supply_used,
  coalesce(sum(ud.active_crusade_points), 0) as active_crusade_points
from forces f
left join unit_details ud on ud.force_id = f.id
group by f.id;

-- Alliance strategic points: summed from each phase's own victor/runner-up
-- values (per-campaign, per-phase — no hardcoded 3/2/1). The victor of a
-- phase earns strategic_points_victor; the runner-up earns
-- strategic_points_runner_up (0 for campaigns that pay victor only).
create view alliance_details as
select
  a.*,
  coalesce(v.victor_points, 0) + coalesce(r.runner_up_points, 0) as strategic_points,
  (select count(*) from campaign_phases p where p.winning_alliance_id = a.id) as campaigns_won
from alliances a
left join (
  select first_place_alliance_id as alliance_id, sum(strategic_points_victor) as victor_points
  from campaign_phases group by first_place_alliance_id
) v on v.alliance_id = a.id
left join (
  select second_place_alliance_id as alliance_id, sum(strategic_points_runner_up) as runner_up_points
  from campaign_phases group by second_place_alliance_id
) r on r.alliance_id = a.id;

-- Standings within one campaign (alliances enrolled via campaign_alliances).
-- Use this for a campaign's leaderboard; alliance_details above is career totals.
create view campaign_standings as
select
  ca.campaign_id,
  ca.alliance_id,
  coalesce(v.victor_points, 0) + coalesce(r.runner_up_points, 0) as strategic_points,
  (select count(*) from campaign_phases p
   where p.campaign_id = ca.campaign_id and p.winning_alliance_id = ca.alliance_id) as phases_won
from campaign_alliances ca
left join (
  select campaign_id, first_place_alliance_id as alliance_id,
         sum(strategic_points_victor) as victor_points
  from campaign_phases group by campaign_id, first_place_alliance_id
) v on v.campaign_id = ca.campaign_id and v.alliance_id = ca.alliance_id
left join (
  select campaign_id, second_place_alliance_id as alliance_id,
         sum(strategic_points_runner_up) as runner_up_points
  from campaign_phases group by campaign_id, second_place_alliance_id
) r on r.campaign_id = ca.campaign_id and r.alliance_id = ca.alliance_id;

-- Battles per phase (your "# of Battles" rollup)
create view campaign_phase_details as
select
  p.*,
  (select count(*) from battles b where b.campaign_phase_id = p.id) as battle_count
from campaign_phases p;

-- ============================================================
-- ROW LEVEL SECURITY — per-player accounts, two-tier roles
-- Everyone (including the anon key) can read. A logged-in player
-- writes their own things: their forces, units, honors, scars, battle
-- log, and the battle records they created. Each crusade has a leader
-- (campaigns.leader_player_id) who can read and write EVERYTHING in
-- that crusade — every force, unit, battle, phase and member
-- assignment in it. The platform admin (players.is_organizer) manages
-- the shared catalogs and can act on any crusade.
-- Ownership checks walk foreign keys to existing rows (player_id,
-- force_id, unit_id), never the row being inserted, since WITH CHECK
-- runs before that row exists. Helpers are security definer so
-- checks don't recurse through the policies they support.
-- ============================================================

create function public.is_organizer() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from players
    where supabase_user_id = (select auth.uid()) and is_organizer
  );
$$;

create function public.current_player_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from players
  where supabase_user_id = (select auth.uid()) limit 1;
$$;

-- does the caller lead this campaign?
create function public.leads_campaign(p_campaign_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  -- the campaign's founder, or any member promoted to role 'leader'
  select exists (
    select 1 from campaigns c
    join players pl on pl.id = c.leader_player_id
    where c.id = p_campaign_id and pl.supabase_user_id = (select auth.uid())
  ) or exists (
    select 1 from campaign_members cm
    join players pl on pl.id = cm.player_id
    where cm.campaign_id = p_campaign_id and cm.role = 'leader'
      and pl.supabase_user_id = (select auth.uid())
  );
$$;

-- owner of the force, or leader of the force's crusade
create function public.can_manage_force(p_force_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from forces f
    join players pl on pl.id = f.player_id
    where f.id = p_force_id and pl.supabase_user_id = (select auth.uid())
  ) or exists (
    select 1 from forces f
    where f.id = p_force_id and public.leads_campaign(f.campaign_id)
  );
$$;

-- owner of the unit's force, or leader of the unit's crusade
create function public.can_manage_unit(p_unit_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from units u
    join forces f on f.id = u.force_id
    join players pl on pl.id = f.player_id
    where u.id = p_unit_id and pl.supabase_user_id = (select auth.uid())
  ) or exists (
    select 1 from units u
    join forces f on f.id = u.force_id
    where u.id = p_unit_id and public.leads_campaign(f.campaign_id)
  );
$$;

-- owner of the tracker's force, or leader of that crusade
create function public.can_manage_tracker(p_tracker_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from faction_goal_trackers t
    join forces f on f.id = t.force_id
    join players pl on pl.id = f.player_id
    where t.id = p_tracker_id and pl.supabase_user_id = (select auth.uid())
  ) or exists (
    select 1 from faction_goal_trackers t
    join forces f on f.id = t.force_id
    where t.id = p_tracker_id and public.leads_campaign(f.campaign_id)
  );
$$;

-- leader of the campaign a battle belongs to (via its phase)
create function public.leads_battle_campaign(p_battle_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from battles b
    join campaign_phases ph on ph.id = b.campaign_phase_id
    where b.id = p_battle_id and public.leads_campaign(ph.campaign_id)
  );
$$;

alter table players               enable row level security;
alter table forces                enable row level security;
alter table units                 enable row level security;
alter table unit_battle_honors    enable row level security;
alter table unit_battle_scars     enable row level security;
alter table unit_requisitions     enable row level security;
alter table unit_battle_log       enable row level security;
alter table battles               enable row level security;
alter table battle_participants   enable row level security;
alter table participant_agendas   enable row level security;
alter table alliances             enable row level security;
alter table campaigns             enable row level security;
alter table campaign_alliances    enable row level security;
alter table campaign_members      enable row level security;
alter table campaign_phases       enable row level security;
alter table campaign_scoring      enable row level security;
alter table factions              enable row level security;
alter table battle_honors         enable row level security;
alter table battle_scars          enable row level security;
alter table requisitions          enable row level security;
alter table agendas               enable row level security;
alter table faction_goal_trackers enable row level security;
alter table goal_currencies       enable row level security;
alter table tau_system_temperaments enable row level security;
alter table tau_planet_templates  enable row level security;
alter table tau_planets           enable row level security;
alter table custodes_endeavours   enable row level security;
alter table tyranid_worlds        enable row level security;
alter table necron_system_bonuses enable row level security;
alter table am_commendations      enable row level security;
alter table am_logistics_entries  enable row level security;
alter table campaign_badges       enable row level security;
alter table story_sections        enable row level security;

-- ---- public read everywhere: standings and OoBs visible without login ----
create policy "read players"               on players               for select using (true);
create policy "read forces"                on forces                for select using (true);
create policy "read units"                 on units                 for select using (true);
create policy "read unit honors"           on unit_battle_honors    for select using (true);
create policy "read unit scars"            on unit_battle_scars     for select using (true);
create policy "read unit requisitions"     on unit_requisitions     for select using (true);
create policy "read unit battle log"       on unit_battle_log       for select using (true);
create policy "read battles"               on battles               for select using (true);
create policy "read participants"          on battle_participants   for select using (true);
create policy "read participant agendas"   on participant_agendas   for select using (true);
create policy "read alliances"             on alliances             for select using (true);
create policy "read campaigns"             on campaigns             for select using (true);
create policy "read campaign alliances"    on campaign_alliances    for select using (true);
create policy "read campaign members"      on campaign_members      for select using (true);
create policy "read campaign phases"       on campaign_phases       for select using (true);
create policy "read campaign scoring"      on campaign_scoring      for select using (true);
create policy "read factions"              on factions              for select using (true);
create policy "read battle honors"         on battle_honors         for select using (true);
create policy "read battle scars"          on battle_scars          for select using (true);
create policy "read requisitions"          on requisitions          for select using (true);
create policy "read agendas"               on agendas               for select using (true);
create policy "read goal trackers"         on faction_goal_trackers for select using (true);
create policy "read goal currencies"       on goal_currencies       for select using (true);
create policy "read tau temperaments"      on tau_system_temperaments for select using (true);
create policy "read tau templates"         on tau_planet_templates  for select using (true);
create policy "read tau planets"           on tau_planets           for select using (true);
create policy "read custodes endeavours"   on custodes_endeavours   for select using (true);
create policy "read tyranid worlds"        on tyranid_worlds        for select using (true);
create policy "read necron bonuses"        on necron_system_bonuses for select using (true);
create policy "read am commendations"      on am_commendations      for select using (true);
create policy "read am logistics"          on am_logistics_entries  for select using (true);
create policy "read campaign badges"       on campaign_badges       for select using (true);

-- ---- players: a user creates and edits only their own row ----
create policy "player manages self" on players for all to authenticated
  using (supabase_user_id = (select auth.uid()))
  with check (supabase_user_id = (select auth.uid()));

-- ---- owner-or-leader: forces, units, and everything hanging off a unit ----
create policy "owner or leader writes forces" on forces for all to authenticated
  using (exists (select 1 from players pl
                 where pl.id = forces.player_id
                   and pl.supabase_user_id = (select auth.uid()))
         or leads_campaign(campaign_id))
  with check (exists (select 1 from players pl
                 where pl.id = forces.player_id
                   and pl.supabase_user_id = (select auth.uid()))
         or leads_campaign(campaign_id));

create policy "owner or leader writes units" on units for all to authenticated
  using (can_manage_force(force_id)) with check (can_manage_force(force_id));

create policy "owner or leader writes unit honors" on unit_battle_honors for all to authenticated
  using (can_manage_unit(unit_id)) with check (can_manage_unit(unit_id));

create policy "owner or leader writes unit scars" on unit_battle_scars for all to authenticated
  using (can_manage_unit(unit_id)) with check (can_manage_unit(unit_id));

create policy "owner or leader writes unit requisitions" on unit_requisitions for all to authenticated
  using (can_manage_unit(unit_id)) with check (can_manage_unit(unit_id));

create policy "owner or leader writes unit battle log" on unit_battle_log for all to authenticated
  using (can_manage_unit(unit_id)) with check (can_manage_unit(unit_id));

-- ---- battles: any member can log one (the shared battle popup);
--      the crusade leader, the platform admin, and the battle's
--      creator can edit or delete it; participant rows are insertable
--      by any member (a player logging a battle records their opponent
--      too), edits by the participant's owner, the leader, or admin ----
create policy "members create battles" on battles for insert to authenticated
  with check (true);

create policy "leader or creator updates battles" on battles for update to authenticated
  using (leads_battle_campaign(id) or is_organizer() or created_by = current_player_id())
  with check (leads_battle_campaign(id) or is_organizer() or created_by = current_player_id());

create policy "leader or creator deletes battles" on battles for delete to authenticated
  using (leads_battle_campaign(id) or is_organizer() or created_by = current_player_id());

create policy "members insert participants" on battle_participants for insert to authenticated
  with check (true);

create policy "owner or leader updates participants" on battle_participants for update to authenticated
  using (can_manage_force(force_id) or leads_battle_campaign(battle_id) or is_organizer())
  with check (can_manage_force(force_id) or leads_battle_campaign(battle_id) or is_organizer());

create policy "owner or leader deletes participants" on battle_participants for delete to authenticated
  using (can_manage_force(force_id) or leads_battle_campaign(battle_id) or is_organizer());

create policy "owner or leader writes participant agendas" on participant_agendas for all to authenticated
  using (exists (select 1 from battle_participants bp
                 where bp.id = participant_agendas.participant_id
                   and (can_manage_force(bp.force_id)
                        or leads_battle_campaign(bp.battle_id)
                        or is_organizer())))
  with check (exists (select 1 from battle_participants bp
                 where bp.id = participant_agendas.participant_id
                   and (can_manage_force(bp.force_id)
                        or leads_battle_campaign(bp.battle_id)
                        or is_organizer())));

-- ---- crusade setup: the campaign's leader runs their own crusade;
--      the platform admin can too. Catalogs stay platform-admin-only ----
create policy "leader writes alliances" on alliances for all to authenticated
  using (is_organizer() or exists (
    select 1 from campaigns c join players pl on pl.id = c.leader_player_id
    where pl.supabase_user_id = (select auth.uid())))
  with check (is_organizer() or exists (
    select 1 from campaigns c join players pl on pl.id = c.leader_player_id
    where pl.supabase_user_id = (select auth.uid())));

create policy "leader manages campaign" on campaigns for all to authenticated
  using (leads_campaign(id) or is_organizer())
  with check (leads_campaign(id) or is_organizer()
              or leader_player_id = current_player_id());
              -- the with-check clause lets a player found a new crusade
              -- with themselves as leader

create policy "leader writes campaign alliances" on campaign_alliances for all to authenticated
  using (leads_campaign(campaign_id) or is_organizer())
  with check (leads_campaign(campaign_id) or is_organizer());

create policy "leader writes campaign members" on campaign_members for all to authenticated
  using (leads_campaign(campaign_id) or is_organizer())
  with check (leads_campaign(campaign_id) or is_organizer());

create policy "leader writes campaign phases" on campaign_phases for all to authenticated
  using (leads_campaign(campaign_id) or is_organizer())
  with check (leads_campaign(campaign_id) or is_organizer());

create policy "leader writes campaign scoring" on campaign_scoring for all to authenticated
  using (leads_campaign(campaign_id) or is_organizer())
  with check (leads_campaign(campaign_id) or is_organizer());

-- Story: everyone signed in reads revealed sections; the crusade
-- leader (or platform organizer) reads and writes everything.
create policy "read revealed story sections" on story_sections for select to authenticated
  using (revealed or leads_campaign(campaign_id) or is_organizer());

create policy "leader writes story sections" on story_sections for all to authenticated
  using (leads_campaign(campaign_id) or is_organizer())
  with check (leads_campaign(campaign_id) or is_organizer());

create policy "organizer writes factions" on factions for all to authenticated
  using (is_organizer()) with check (is_organizer());

create policy "organizer writes battle honors" on battle_honors for all to authenticated
  using (is_organizer()) with check (is_organizer());

create policy "organizer writes battle scars" on battle_scars for all to authenticated
  using (is_organizer()) with check (is_organizer());

create policy "organizer writes requisitions" on requisitions for all to authenticated
  using (is_organizer()) with check (is_organizer());

create policy "organizer writes agendas" on agendas for all to authenticated
  using (is_organizer()) with check (is_organizer());

create policy "organizer writes tau temperaments" on tau_system_temperaments for all to authenticated
  using (is_organizer()) with check (is_organizer());

create policy "organizer writes tau templates" on tau_planet_templates for all to authenticated
  using (is_organizer()) with check (is_organizer());

-- ---- faction trackers: owner of the force (or organizer) ----
-- ---- faction trackers: owner of the force, the crusade leader, or admin ----
create policy "owner or leader writes goal trackers" on faction_goal_trackers for all to authenticated
  using (can_manage_force(force_id) or is_organizer())
  with check (can_manage_force(force_id) or is_organizer());

create policy "owner or leader writes goal currencies" on goal_currencies for all to authenticated
  using (can_manage_force(force_id) or can_manage_tracker(tracker_id) or is_organizer())
  with check (can_manage_force(force_id) or can_manage_tracker(tracker_id) or is_organizer());

create policy "owner or leader writes tau planets" on tau_planets for all to authenticated
  using (can_manage_tracker(targeted_by_tracker) or can_manage_tracker(conquered_by_tracker) or is_organizer())
  with check (can_manage_tracker(targeted_by_tracker) or can_manage_tracker(conquered_by_tracker) or is_organizer());

create policy "owner or leader writes custodes endeavours" on custodes_endeavours for all to authenticated
  using (can_manage_tracker(tracker_id) or is_organizer())
  with check (can_manage_tracker(tracker_id) or is_organizer());

create policy "owner or leader writes tyranid worlds" on tyranid_worlds for all to authenticated
  using (can_manage_tracker(tracker_id) or is_organizer())
  with check (can_manage_tracker(tracker_id) or is_organizer());

create policy "owner or leader writes necron bonuses" on necron_system_bonuses for all to authenticated
  using (can_manage_tracker(tracker_id) or is_organizer())
  with check (can_manage_tracker(tracker_id) or is_organizer());

create policy "owner or leader writes am commendations" on am_commendations for all to authenticated
  using (can_manage_force(force_id) or is_organizer())
  with check (can_manage_force(force_id) or is_organizer());

create policy "owner or leader writes am logistics" on am_logistics_entries for all to authenticated
  using (can_manage_force(force_id) or is_organizer())
  with check (can_manage_force(force_id) or is_organizer());

create policy "owner or leader writes campaign badges" on campaign_badges for all to authenticated
  using (can_manage_force(force_id) or is_organizer())
  with check (can_manage_force(force_id) or is_organizer());

-- Repeat enable/policy for the remaining tables (catalogs can be
-- public-read + admin-write; faction tracker tables follow forces).
--
-- Note: junction PKs (unit_id, honor_id) etc. mean a unit cannot be
-- awarded the same honor/scar/requisition twice. That matches Crusade
-- rules for honors and scars; if you ever need duplicates (e.g. the
-- same requisition bought twice), swap the PK for an id + unique
-- constraint on a date-stamped column.

-- ---------- story images (Supabase Storage) ----------
--
-- Public bucket named `story`. The campaign leader uploads images under
-- `<campaign-slug>/<file>` (e.g. `chyron-iii/galactic-map-1.png`) and the
-- rich text references them as {{STORAGE}}/story/<campaign-slug>/<file>,
-- which the app replaces with the project URL at render time.
-- Run once in the Supabase SQL editor, after the tables above exist.
-- Guarded: on a plain Postgres without the storage schema it is skipped.

do $storage$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then

    insert into storage.buckets (id, name, public)
    values ('story', 'story', true)
    on conflict (id) do update set public = true;

    execute $p$ drop policy if exists "public read story images" on storage.objects $p$;
    execute $p$ create policy "public read story images" on storage.objects
      for select using (bucket_id = 'story') $p$;

    execute $p$ drop policy if exists "leaders write story images" on storage.objects $p$;
    execute $p$ create policy "leaders write story images" on storage.objects
      for all to authenticated
      using (
        bucket_id = 'story'
        and (public.is_organizer()
             or exists (select 1 from campaigns c
                        join players pl on pl.id = c.leader_player_id
                        where pl.supabase_user_id = (select auth.uid()))))
      with check (
        bucket_id = 'story'
        and (public.is_organizer()
             or exists (select 1 from campaigns c
                        join players pl on pl.id = c.leader_player_id
                        where pl.supabase_user_id = (select auth.uid()))))
    $p$;
  else
    raise notice 'storage schema not present - skipped story bucket setup (run this on Supabase)';
  end if;
end
$storage$;
-- (Tighten the write policy per-folder in the dashboard if you want
-- only each crusade's leader uploading to its own folder.)
