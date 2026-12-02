-- Tyranid "Devouring Worlds": world type, status and per-stage targets on
-- tyranid_worlds. Biomass targets are cumulative across stages (biomass
-- carries over); Battles Played targets are per stage (the tally resets).
alter table public.tyranid_worlds
  add column if not exists world_type text,
  add column if not exists status text not null default 'active',
  add column if not exists inv_biomass integer,
  add column if not exists inv_battles integer,
  add column if not exists pred_biomass integer,
  add column if not exists pred_battles integer,
  add column if not exists cons_biomass integer,
  add column if not exists cons_battles integer,
  add column if not exists biogenesis text;

-- Backfill the existing world row from the old single-target columns.
-- "Indus" is on the Predation stage: its old biomass_needed (7) and
-- battles_needed (4) become the Predation targets; Consumption follows the
-- Industrial table (+3 biomass, 5 battles); Invasion uses the Industrial
-- base (3 biomass) with a 2D3 battles roll of 3.
update public.tyranid_worlds
set world_type = coalesce(world_type, 'Industrial'),
    status = case when devoured_on is not null then 'devoured' else 'active' end,
    inv_biomass = coalesce(inv_biomass, 3),
    inv_battles = coalesce(inv_battles, 3),
    pred_biomass = coalesce(pred_biomass, biomass_needed),
    pred_battles = coalesce(pred_battles, battles_needed),
    cons_biomass = coalesce(cons_biomass, coalesce(biomass_needed, 0) + 3),
    cons_battles = coalesce(cons_battles, 5)
where world_type is null;

-- The old single-target columns are replaced by the per-stage targets.
alter table public.tyranid_worlds
  drop column if exists battles_needed,
  drop column if exists biomass_needed,
  drop column if exists is_devouring;
