-- Teams within a battle.
--
-- Participants are filed under a numbered team (1-3, matching the
-- campaign's alliance seats), and Crusade Blessings are granted to the
-- whole team rather than to individual participants.
--
-- Run: python scripts/apply_sql.py scripts/add_battle_teams.sql

alter table battle_participants
  add column if not exists team smallint check (team between 1 and 3);

-- Backfill existing participants from the seat of the alliance their
-- force's player fights for in that battle's campaign.
update battle_participants bp
set team = x.seat
from (
  select bp2.id, ca.seat
  from battle_participants bp2
  join battles b on b.id = bp2.battle_id
  join campaign_phases cp on cp.id = b.campaign_phase_id
  join forces f on f.id = bp2.force_id
  join campaign_members cm
    on cm.campaign_id = cp.campaign_id and cm.player_id = f.player_id
  join campaign_alliances ca
    on ca.campaign_id = cp.campaign_id and ca.alliance_id = cm.alliance_id
  where bp2.team is null
) x
where bp.id = x.id;

create table if not exists battle_team_blessings (
  battle_id   uuid not null references battles(id) on delete cascade,
  team        smallint not null check (team between 1 and 3),
  blessing_id uuid not null references blessings(id) on delete cascade,
  primary key (battle_id, team, blessing_id)
);

alter table battle_team_blessings enable row level security;

create policy "battle_team_blessings read"
  on battle_team_blessings for select using (true);

-- The crusade leader or organizer can set any team's blessings; a player
-- who manages a force fighting on that team can set its blessings too.
create policy "battle_team_blessings insert"
  on battle_team_blessings for insert with check (
    is_organizer()
    or leads_battle_campaign(battle_id)
    or exists (
      select 1
      from battle_participants bp
      join forces f on f.id = bp.force_id
      where bp.battle_id = battle_team_blessings.battle_id
        and bp.team = battle_team_blessings.team
        and can_manage_force(f.id)
    ));

create policy "battle_team_blessings update"
  on battle_team_blessings for update using (
    is_organizer()
    or leads_battle_campaign(battle_id)
    or exists (
      select 1
      from battle_participants bp
      join forces f on f.id = bp.force_id
      where bp.battle_id = battle_team_blessings.battle_id
        and bp.team = battle_team_blessings.team
        and can_manage_force(f.id)
    ));

create policy "battle_team_blessings delete"
  on battle_team_blessings for delete using (
    is_organizer()
    or leads_battle_campaign(battle_id)
    or exists (
      select 1
      from battle_participants bp
      join forces f on f.id = bp.force_id
      where bp.battle_id = battle_team_blessings.battle_id
        and bp.team = battle_team_blessings.team
        and can_manage_force(f.id)
    ));
