-- battlefield_role is not used anywhere in the UI; remove it and its check constraint.
-- unit_details and force_details depend on the column, so recreate them without it.
drop view if exists force_details;
drop view if exists unit_details;
alter table units drop column if exists battlefield_role;

create view unit_details as
select u.id,
    u.name,
    u.force_id,
    u.player_id,
    u.faction_id,
    u.points,
    u.is_active,
    u.is_titanic,
    u.is_character,
    u.can_gain_xp,
    u.xp_cap,
    u.is_destroyed,
    u.xp,
    u.battles_played,
    u.battles_survived,
    u.units_destroyed_total,
    u.tyrannic_war_vet_tally,
    u.enhancements,
    u.unit_composition,
    u.imported_from_unit_id,
    u.notes,
    case
        when (u.xp >= 51) then 'Legendary'::text
        when (u.xp >= 31) then 'Heroic'::text
        when (u.xp >= 16) then 'Battle-hardened'::text
        when (u.xp >= 6) then 'Blooded'::text
        else 'Battle-ready'::text
    end as rank,
    coalesce(h.cp, (0)::bigint) as cp_from_honors,
    coalesce(s.cp, (0)::bigint) as cp_from_scars,
    coalesce(h.cnt, (0)::bigint) as honors_count,
    case
        when u.is_character then 6
        else 3
    end as honors_limit,
    coalesce(s.cnt, (0)::bigint) as scar_count,
    3 as scars_limit,
    case
        when (u.xp_cap is not null) then (u.xp_cap - u.xp)
        else null::integer
    end as xp_to_cap,
    (coalesce(h.cp, (0)::bigint) + coalesce(s.cp, (0)::bigint)) as crusade_points,
    case
        when u.is_active then (coalesce(h.cp, (0)::bigint) + coalesce(s.cp, (0)::bigint))
        else null::bigint
    end as active_crusade_points,
    case
        when u.is_active then u.points
        else null::integer
    end as active_point_value
from ((units u
    left join (select ubh.unit_id,
            sum(
                case
                    when tu.is_titanic then bh.crusade_points_titanic
                    else bh.crusade_points
                end) as cp,
            count(*) as cnt
        from ((unit_battle_honors ubh
            join battle_honors bh on ((bh.id = ubh.honor_id)))
            join units tu on ((tu.id = ubh.unit_id)))
        group by ubh.unit_id) h on ((h.unit_id = u.id)))
    left join (select ubs.unit_id,
            sum(
                case
                    when tu.is_titanic then bs.crusade_points_titanic
                    else bs.crusade_points
                end) as cp,
            count(*) as cnt
        from ((unit_battle_scars ubs
            join battle_scars bs on ((bs.id = ubs.scar_id)))
            join units tu on ((tu.id = ubs.unit_id)))
        group by ubs.unit_id) s on ((s.unit_id = u.id)));

create view force_details as
select f.id,
    f.name,
    f.campaign_id,
    f.player_id,
    f.faction_id,
    f.description,
    f.notes,
    f.supply_limit,
    f.requisition_points,
    f.blackstone_fragments,
    f.battles_won,
    f.total_battles,
    f.record_of_achievements,
    coalesce(sum(ud.active_point_value), (0)::bigint) as supply_used,
    coalesce(sum(ud.active_crusade_points), (0)::numeric) as active_crusade_points
from (forces f
    left join unit_details ud on ((ud.force_id = f.id)))
group by f.id;
