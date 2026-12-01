-- Per-planet assimilation abilities and supply line effect, editable
-- independently of the class template (temperaments and events can change
-- them). Backfills existing planets from their class template.
alter table tau_planets add column if not exists assimilation_abilities text;
alter table tau_planets add column if not exists supply_line_effect text;

update tau_planets p
set assimilation_abilities = t.assimilation_abilities
from tau_planet_templates t
where p.template_id = t.id
  and p.assimilation_abilities is null
  and t.assimilation_abilities is not null;

update tau_planets p
set supply_line_effect = t.supply_line_effect
from tau_planet_templates t
where p.template_id = t.id
  and p.supply_line_effect is null
  and t.supply_line_effect is not null;
