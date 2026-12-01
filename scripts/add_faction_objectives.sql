-- Generic per-force faction objectives: a fillable table any faction can use.
-- Shown on each force's faction page next to the faction-specific tables
-- (tau_planets, tyranid_worlds, ...) so every faction in every crusade gets
-- an objectives table without custom code.
--
-- Run: python scripts/apply_sql.py scripts/add_faction_objectives.sql

create table if not exists faction_objectives (
  id         uuid primary key default gen_random_uuid(),
  tracker_id uuid not null references faction_goal_trackers(id) on delete cascade,
  name       text not null,
  detail     text,              -- target / what counts as done
  progress   text,              -- where it stands now
  notes      text,
  sort       integer not null default 0,
  created_at timestamptz not null default now()
);

alter table faction_objectives enable row level security;

create policy "read faction objectives"
  on faction_objectives for select using (true);

create policy "owner or leader writes faction objectives" on faction_objectives for all to authenticated
  using (can_manage_tracker(tracker_id) or is_organizer())
  with check (can_manage_tracker(tracker_id) or is_organizer());

-- Requisitions of type "Faction" can name the faction they belong to.
alter table requisitions add column if not exists faction_id uuid references factions(id) on delete set null;
