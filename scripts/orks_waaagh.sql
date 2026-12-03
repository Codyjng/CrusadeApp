-- Orks: WAAAGH! faction objective + bespoke catalogs
-- Faction currency, requisitions, battle traits, kustom jobs, relics, bestest bossloot.

-- 0. boss_unit_id column for the Waaagh!Boss selection
alter table faction_goal_trackers add column if not exists boss_unit_id uuid;

-- 1. Faction currency so ensureFactionTracking creates the tracker + currency for Orks forces
insert into faction_currencies (faction_id, name, sort)
select f.id, 'Stompin'' Points', 0
from factions f
where f.name = 'Orks'
  and not exists (
    select 1 from faction_currencies fc
    where fc.faction_id = f.id and fc.name = 'Stompin'' Points'
  );

-- 2. Bespoke requisitions
insert into requisitions (name, type, cost, description, faction_id)
select x.name, 'Faction', x.cost, x.description, f.id
from (values
  ('DOK''S ORDERS', 1,
   'Ork physiology is incredibly resilient and even possessed of some regenerative properties. Often, though, the only thing that will make an Ork feel better is to embark on an unremitting rampage. Purchase this Requisition after your WAAAGH!Boss gains a Battle Scar. During the next battle in which your WAAAGH!BOSS is part of your Crusade army, if its unit destroys one or more enemy units, your WAAAGH!BOSS gains 2XP. If one or more of those destroyed enemy units were MONSTER or VEHICLE units, your WAAAGH!BOSS gains an additional 2XP. At the end of that next battle, if you won that battle and your WAAAGH!BOSS gained 4XP from this Requisition, you can do one of the following: Remove the Battle Scar your WAAAGH!BOSS gained just before you purchased this Requisition; or your WAAAGH!BOSS gains an additional 5XP.'),
  ('TIME FOR NEW GEAR', 1,
   'Whether obsessed with new and more impressive wargear or needing to replace weapons and armour that have failed to stand up to the Ork''s more aggressive tendencies, the biggest bosses make sure they have the best gear for the fights to come. Purchase this Requisition when you add a new WARBOSS unit to your Order of Battle. Remove your WAAAGH!BOSS from your Order of Battle. The new WARBOSS unit starts with the same number of XP as that WAAAGH!BOSS, and gains the appropriate number of Battle Honours for its rank. That new WARBOSS unit is now your WAAAGH!BOSS and gains the WAAAGH!BOSS keyword. Using this Requisition does not cause you to lose 20 Stompin'' points for removing your WAAAGH!BOSS from your Order of Battle.'),
  ('KUSTOM JOB', 2,
   'Much of the scrap taken from enemy vehicles brings with it exciting new technology, ready to be adapted into original forms by the Mek. Purchase this Requisition at any time, if your Order of Battle includes one or more MEK units. Select one VEHICLE unit from your Order of Battle that can gain a Battle Trait; that VEHICLE unit gains one Battle Trait from the Kustom Jobs section. If that unit has the maximum number of Battle Honours, you can replace one of its existing Battle Honours with a Kustom Job Battle Trait. Each VEHICLE unit can only have one Kustom Job Battle Trait at the same time.'),
  ('BESTEST BOSSLOOT', 2,
   'With the right threats or bribes - or a bit of both - Mekaniaks can be motivated to invent or improve some tasty bit of kit to make their boss even more dangerous. Purchase this Requisition at any time, if your Order of Battle includes one or more MEK units. Your WAAAGH!Boss gains one Crusade Relic from the Bestest Bossloot section. If that unit has the maximum number of Battle Honours, you can replace one of its existing Battle Honours with a Bestest Bossloot Crusade Relic.')
) as x(name, cost, description)
join factions f on f.name = 'Orks'
where not exists (
  select 1 from requisitions r
  where r.name = x.name and r.faction_id = f.id
);

-- 3. Battle honours: battle traits, kustom jobs, relics, bestest bossloot
insert into battle_honors (name, type, category, relic_category, unit_type, crusade_points, description, effect, faction_id)
select x.name, x.htype, 'Faction', x.relic_cat, x.unit_type, x.pts, x.descr, x.effect, f.id
from (values
  -- Mounted units battle traits
  ('RIDE ''EM DOWN', 'Battle Traits', 'none', 'Mounted', 1,
   'These lunatics have forked out handfuls of hard-earned teef to have their roaring mounts'' speed boosted so as to ensure no cowardly enemies can get away.',
   'Add 1 to Advance and Charge rolls made for this unit.'),
  ('HIGH-SPEED DAKKA', 'Battle Traits', 'none', 'Mounted', 1,
   'Nothing fills these Orks with more of a thrill than unloading storms of shots into the enemy at full pelt.',
   'Each time a model in this unit makes a ranged attack, add 1 to the Hit roll.'),
  ('SMOG-BELCHAS', 'Battle Traits', 'none', 'Mounted', 1,
   'Plumes of exhaust and sprays of dust and chewed up dirt fill the air around these stampeding Orks, obscuring them - and their obscene gestures - from the enemy.',
   'This unit gains the SMOKE keyword and, once per battle, you can target this unit with the Smokescreen Stratagem for 0CP.'),
  -- Mob units battle traits
  ('DED CHOPPY', 'Battle Traits', 'none', 'Mob', 1,
   'These Orks show a great enthusiasm for battle, even above that of their warlike peers.',
   'While the Waaagh! is active for your army, each time a model in this unit makes a melee attack, re-roll a Wound roll of 1.'),
  ('BIONIK TARGETERS', 'Battle Traits', 'none', 'Mob', 1,
   'These ladz have scrounged enough teef together for all manner of rangefinders, optiks, skopes and targetin''squigs that have been stitched, bolted or stapled into place to improve their aim.',
   'Each time a model in this unit makes a ranged attack, add 1 to the Hit roll.'),
  ('DAKKALADZ', 'Battle Traits', 'none', 'Mob', 1,
   'These Orks have learned that if you pour enough firepower into the enemy, it makes the gitz less inclined to start any sneaky nonsense.',
   'Once per battle, in your Shooting phase, when this unit is selected to shoot, it can use this ability. If it does, after it has shot, select one enemy unit hit by one or more of those attacks; that enemy unit must take a Battle-shock test.'),
  ('DED KEEN', 'Battle Traits', 'none', 'Mob', 1,
   'These ladz can''t wait to get stuck into the enemy, leaping on any that come near in a surge of green muscle.',
   'You can target this unit with the Heroic Intervention Stratagem for 0CP.'),
  ('OPPORTUNISTIC', 'Battle Traits', 'none', 'Mob', 1,
   'These ladz have an instinct for spotting valuable bits of loot. They swarm over likely sites, knowing which bits to bash and which bits to leave in one piece.',
   'Once per battle, at the start of your Command phase, this unit can use this ability. If it does, until the end of the turn, add 1 to the Objective Control characteristic of models in that unit.'),
  ('GNARLY SCARS', 'Battle Traits', 'none', 'Mob', 1,
   'The ladz in this mob wear with pride their impressive array of horrific scars.',
   'While an enemy unit is within Engagement Range of one or more units with this ability, worsen that unit''s Leadership characteristic by 1.'),
  -- Mek battle traits
  ('BOSS MEK', 'Battle Traits', 'none', 'Mek and Big Mek', 1,
   'This Mek always makes sure his customers'' vehicles are in full working order, at least when he hands them back.',
   'At the end of the battle, if this model was part of your Crusade army and is not destroyed, you can ignore one failed Out of Action test taken for an ORKS VEHICLE unit from your Crusade army - that test is treated as having been passed instead.'),
  ('MEKANIKAL MEKANIAK', 'Battle Traits', 'none', 'Mek and Big Mek', 1,
   'This Mek has conducted many experiments on his own body.',
   'This model has a 5+ invulnerable save.'),
  -- Painboy battle traits
  ('RECYKLER', 'Battle Traits', 'none', 'Painboy and Painboss', 1,
   'This Dok stalks the battlefield for ''spare parts'' after the battle, ensuring transplants are conducted in a timely manner.',
   'At the end of the battle, if this model was part of your Crusade army and is not destroyed, you can ignore one failed Out of Action test taken for an ORKS unit from your Crusade army (excluding VEHICLES) - that test is treated as having been passed instead.'),
  ('BAD REPUTATION', 'Battle Traits', 'none', 'Painboy and Painboss', 1,
   'This Dok has conducted plenty of surgery on himself, augmenting his body to fend off customers unhappy with the experimental cybork limbs they don''t remember asking for.',
   'This model has a 5+ invulnerable save.'),
  -- Kustom Jobs (count as Battle Traits, vehicles only)
  ('FORTRESS ON WHEELS', 'Kustom Jobs', 'none', 'Trukk or Battlewagon', 1,
   'This vehicle is replete with so much additional armour and non-essential extras that landing a telling blow is almost impossible.',
   'TRUKK or BATTLEWAGON model only. Add 1 to the Toughness characteristic of this model, and this model has a 5+ invulnerable save.'),
  ('SHOOTIER GUNZ', 'Kustom Jobs', 'none', 'Vehicle', 1,
   'Flared ammo feeds, squig-oiled rounds and increased rotary speeds ensure this vehicle''s guns are even shootier than its rivals''.',
   'Each time this unit is selected to shoot, you can roll one D6: on a 1, until the end of the phase, ranged weapons equipped by models in this unit have the [HAZARDOUS] ability; on a 2-5, until the end of the phase, improve the Ballistic Skill characteristic of ranged weapons equipped by models in this unit by 1; on a 6, until the end of the phase, improve the Ballistic Skill characteristic of ranged weapons equipped by models in this unit by 1 and those weapons have the [IGNORES COVER] ability.'),
  ('SHOKKA HULL', 'Kustom Jobs', 'none', 'Vehicle', 1,
   'Rewired batteries ensure that careless enemies get a nasty surprise if they come too close.',
   'In the Fight phase, each time an enemy unit is selected to fight, if this unit was selected as the target of one or more of the attacking unit''s attacks, after those attacks have been resolved, roll one D6: on a 4+, that enemy unit suffers D3 mortal wounds.'),
  ('STOMPAMATIC PISTONS', 'Kustom Jobs', 'none', 'Walker (excluding Killa Kans)', 1,
   'Employing everything from steam-feeds to really big iron springs, these leg upgrades allow walkerz to put on a real burst of speed.',
   'WALKER model only (excluding KILLA KANS). Add 2" to this model''s Move characteristic. Add 1 to Advance and Charge rolls made for this model.'),
  ('FUNGUS-FUEL INJECTA', 'Kustom Jobs', 'none', 'Speed Freeks', 1,
   'Fermented through entirely unstable processes by specialist brewboyz, potent fungal additives are kept in this thickly shielded injecta system. Just a drop can supercharge any Mek-built engine.',
   'SPEED FREEKS unit only. Add 2" to the Move characteristic of models in this unit. Once per battle, you can target this unit with the Smokescreen Stratagem for 0CP.'),
  -- Crusade Relics
  ('BOSSPOLE', 'Relics', 'Artificer', 'Character', 1,
   'Space Marine helmets are the favoured trophy of many an Ork. They proclaim that the bearer has bested one of the finest warriors the Imperium has to offer, and also come in a variety of snazzy colours to collect.',
   'Improve the Leadership characteristic of the bearer by 1. Once the bearer has participated in at least three battles during which its unit destroyed one or more ADEPTUS ASTARTES units, the bearer gains the following ability: ''Elmet Rack: Each time this model''s unit takes a Battle-shock or Leadership test, you can ignore any or all modifiers to that test.'),
  ('DED ''ARD ARMOUR', 'Relics', 'Artificer', 'Infantry or Mounted', 1,
   'These chest plates are crafted from bulkheads salvaged from rugged dropships, and are robust enough to resist orbital descents through the planet''s atmosphere.',
   'INFANTRY or MOUNTED model only. Add 1 to the bearer''s Wounds characteristic. Each time an attack is allocated to the bearer, worsen the Armour Penetration of that attack by 1.'),
  ('GLOWY GIZMO UPGRADE', 'Relics', 'Antiquity', 'Mek', 2,
   'This chunk of mechanisms, wires, switches, buttons and strange pulsing glyphs has found its way onto a variety of guns. It never fails to impart all manner of weird lethality to its host weapon. Almost never.',
   'MEK model only. Add 1 to the Ballistic Skill and Strength characteristics of the bearer''s ranged weapons. Add 6" to the Range characteristic of the bearer''s ranged weapons. Each time the bearer''s unit is selected to shoot, if that unit is not within Engagement Range of one or more enemy units, the bearer can use this Crusade Relic. If it does, roll one D6: on a 1, the bearer''s unit cannot make ranged attacks this phase; on a 2-3, until the end of the phase, the bearer''s ranged weapons have the [HAZARDOUS] ability; on a 4+, until the end of the phase, the bearer''s ranged weapons have the [SUSTAINED HITS 1] ability, and ranged attacks made by the bearer score a Critical Hit on a successful unmodified Hit roll of 5+.'),
  ('WAZGIT''S KOPPER SKULLKAP', 'Relics', 'Antiquity', 'Weirdboy or Wurrboy', 2,
   'Mad Wazgit was an especially unstable Warphead. Razdakka da Finka had this dented bowl-like artefact nailed to Wazgit''s head to try to contain some of his rampant power. Sadly it had the opposite effect, and the skullkap was the only thing found in the crater after a mighty green explosion consumed Razdakka''s planning hut.',
   'WEIRDBOY or WURRBOY model only. Each time the bearer makes a Psychic Attack, add 1 to the Hit roll and if that attack destroys one or more enemy models, the bearer regains up to 2 lost wounds.'),
  ('CHOPPA OF DA GREAT WAAAGH!', 'Relics', 'Legendary', 'Waaagh!Boss', 3,
   'Orkish legend tells of a great choppa - or possibly a massive klaw, Orkish legends aren''t bothered about such details - powerful enough to split mountains with a single blow. Once it is in the hands of its intended bearer - as decided by Gork and Mork - a direct link to those brutish deities will be established, and the choppa''s true power will be unlocked.',
   'INFANTRY WAAAGH!BOSS or MOUNTED WAAAGH!BOSS model only. Select one melee weapon equipped by the bearer (excluding Extra Attacks weapons). Add 1 to the Strength and Armour Penetration characteristics of that weapon. In addition, each time you call a Waaagh!, if the bearer is on the battlefield, melee weapons equipped by friendly ORKS models have the [LETHAL HITS] ability.'),
  -- Bestest Bossloot (Waaagh!Boss-only relics)
  ('REZMEKKA''S REDDER PAINT', 'Relics', 'Bestest Bossloot', 'Waaagh!Boss', 2,
   'Badmek Rezmekka formulated a type of paint so red that staring directly at it for too long caused actual retinal damage. A few pots of this paint have made it onto the open market, so any boss who can afford it can dazzle his underlings and his enemies with eye-bleeding redness.',
   'MOUNTED WAAAGH!BOSS model only. Add 2" to the Move characteristic of models in the bearer''s unit, and models in the bearer''s unit have the Fights First ability.'),
  ('DA IRONGOB', 'Relics', 'Bestest Bossloot', 'Waaagh!Boss', 2,
   'This brutal iron-plated jaw tells all that see it that the wearer is a mighty warlord indeed. If they don''t listen, a single devastating headbutt from the wearer will certainly reinforce the point.',
   'At the start of the Fight phase, you can select one enemy INFANTRY unit within Engagement Range of the bearer and roll one D6: on a 2+, that enemy unit suffers 3 mortal wounds and must take a Battle-shock test.'),
  ('FRAZZLE FIELD GENERATOR', 'Relics', 'Bestest Bossloot', 'Waaagh!Boss', 2,
   'When wired into the boss'' favourite choppa, this happy accident of force field technology wreathes his weapon in a crackling cloud of green lightning.',
   'Select one melee weapon equipped by the bearer. That weapon gains the [DEVASTATING WOUNDS] ability.'),
  ('DA KRUSHIN'' ARMOUR', 'Relics', 'Bestest Bossloot', 'Waaagh!Boss', 2,
   'Crafted from the heaviest Space Marine vehicles and finished with brutal spikes, this huge suit of armour propels its wearer into (and often straight through) the enemy like a living battering ram.',
   'The bearer has a 4+ invulnerable save. Add 1 to the bearer''s Wounds characteristic. Each time the bearer''s unit ends a Charge move, select one enemy unit within Engagement Range of the bearer and roll one D6: on a 2+, that enemy unit suffers D3 mortal wounds.'),
  ('DA SHOOTIEST BLASTA', 'Relics', 'Bestest Bossloot', 'Waaagh!Boss', 2,
   'A mountain of teef is alleged to have gone into procuring all the components that supplement this impressive looking gun. Gyrostabilisers, plasma cores and molecular realignment fields looted from watch fortresses have all been tinkered with through millennia of inventive Orky know-wotz.',
   'Select one ranged weapon equipped by the bearer. That weapon gains the [MELTA 3] ability.')
) as x(name, htype, relic_cat, unit_type, pts, descr, effect)
join factions f on f.name = 'Orks'
where not exists (
  select 1 from battle_honors h
  where h.name = x.name and h.faction_id = f.id
);
