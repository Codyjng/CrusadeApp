-- Crusade Badges for all factions, taken from each faction's Crusade Rules
-- document. Idempotent: re-running adds nothing new.
-- Run: python scripts/apply_sql.py scripts/badges_seed.sql

insert into crusade_badges (faction_id, name, description)
select f.id, v.name, v.description
from (values

  -- ---- T'au Empire ----
  ('Devotee Of The T''au''va',
   E'Through the measured and determined application of means both martial and diplomatic, you have proven your dedication to the advancement of the Greater Good. Entire worlds that once languished in darkness and ignorance now bathe in the enlightenment that you bring. By your efforts a new outpost of the T''au Empire has been established, one that can be used as the jumping off point for further altruistic conquests. As for you, your star is rising. The Ethereals know your name now. They watch with interest. See that you do not disappoint them...\n\n- You have taken over four or more planets and used the Set Up Supply Lines Requisition once.\n- You have won two or more battles.'),
  ('Champion Of The T''au''va',
   E'Your reputation grows with every fresh conquest. Your likeness is used in repeating inspirational broadcasts across swathes of the T''au Empire, while famed diplomats, engineers, pilots and military commanders petition to join your expeditionary forces. Though personal glory is of little interest to such a dedicated servant of the Greater Good, the knowledge that you have brought entire planetary systems into the light of the Empire inspires you to yet greater deeds.\n\n- You have taken over twelve or more planets.\n- You have won six or more battles.\n- At least one CHARACTER unit from your Order of Battle has reached the Heroic rank.'),
  ('Hero Of The T''au''va',
   E'Humble though you remain, it is stirring to hear some whisper that you are an echo of Commander Puretide''s genius. Your battle strategies have become required study in Fire caste academies across the T''au Empire, while the masterful methods of your Water caste diplomats serve as an example to all of their peers. An entire sept has been established from the worlds you have liberated, a new stronghold of the T''au''va that will stand eternal as testament to your achievements!\n\n- You have taken over twenty or more planets.\n- You have won ten or more battles.\n- At least one CHARACTER unit from your Order of Battle has reached the Legendary rank.'),

  -- ---- Necrons ----
  ('Awakened Tomb',
   E'You have reached out your enduring will from the cold and sterile heart of your tomb world and reasserted your right to the stars. At your command, awakened legions march to reclaim the tomb world''s territory where it lies scattered, ruined or invaded. With every harrowing purge and each ruthless repossession, the remnants of your realm are remade and revived to regal superiority. With every victory is this new age revealed: the opportunities for expansion and prestige; the verminous species to be crushed. The galaxy has changed much, but conquest is an eternal concept. The galaxy will learn once more to fear your dominion.\n\n- You have used a Master System ability once.\n- You have won at least two battles.'),
  ('Conquering Tomb',
   E'The ancient stasis-crypts and darkened cities of your tomb world actuate with increasing frequency. Your dynastic legions enlarge day by day, fresh phalanxes of metallic soldiery awoken to serve your ambitions. Pulses of esoteric energy surge through newly activated systems that empower greater campaigns of conquest. None can resist your inexorable rise, not savage hordes, nor youthful and naive empires, nor dishonourable thieves and assassins. All will cower in obeisance, or be cast into oblivion.\n\n- You have used a Master System ability three or more times.\n- At least one CHARACTER from your Order of Battle has reached the Heroic rank.\n- You have won at least six battles.'),
  ('Subjugating Tomb',
   E'Your dominion has moved far beyond the reclamation of lost power as your legions seize new worlds and entire planetary systems. Your nobles and Crypteks lead armies on unending campaigns of systematic conquest, eradication and enslavement, and your tomb world stands as a linchpin of the wider dynasty''s expansion. The stars themselves will be shackled to your will as you eclipse your dynastic rivals in an immortal reign of subjugation!\n\n- You have used a Master System ability ten or more times.\n- At least one CHARACTER from your Order of Battle has reached the Legendary rank.\n- You have won at least ten battles.'),

  -- ---- Tyranids ----
  ('Vanguard Tendril',
   E'Stretching out across the dark void, your swarms spread the soul-crushing Shadow in the Warp to sow dismay amongst the foe. With every successful act of predation, every prey bastion broken open and its defenders devoured, every massed clash won by means both insidious and monstrous, the power of your tendril grows. You have amassed much biomass and driven vanguard organisms like talons into the yielding flesh of yet more bounteous hunting grounds. Now is the time to push forward at the Hive Mind''s urging and let the true feast begin.\n\n- You have successfully devoured one world.\n- You have won at least two battles.'),
  ('Monstrous Tendril',
   E'One after another the prey worlds fall to the rapacious hunger of your swarms. Whether teeming wildernesses of ferocious flora and fauna, populous megalopolis worlds covered in mountainous cities, or indomitable fortress worlds clad in plasteel and ferrocrete from pole to pole, none can resist your hunger. With each fresh victory your bioforms harvest more and varied quantities of biomass, opening up new options for adaptation and increasingly efficient consumption of the prey. Yet more worlds still lie before you. All must fall. All must be devoured.\n\n- You have successfully devoured three different types of world.\n- You have won at least six battles.'),
  ('All-consuming Tendril',
   E'Immense swarms flood entire star systems at your urging. An unending torrent of biomass pours back into your tendril, fortifying it further with every world devoured. You are the will of the Hive Mind made manifest. You are the death of worlds, and you are unstoppable!\n\n- You have successfully devoured five worlds, including at least one of each type.\n- You have won at least ten battles.\n- A CHARACTER from your Crusade force has reached the Legendary rank.\n- A CHARACTER from your Crusade force possesses The Norn Crown Crusade Relic.'),

  -- ---- Adeptus Custodes ----
  ('Trusted Sentinel',
   E'Your victories have earned the approbation of your peers within the Ten Thousand. They have also seen you awarded with several new names to add to your tally, and opened new opportunities for you to advance within the esoteric subsocieties of your order. All of this is as it should be, for with every plaudit or advancement your ability to serve the Emperor and defend the Golden Throne increases. Yet there are myriad threats still to be met. There are countless challenges for you to rise to, and your duties remain endless. Continue your watch with honour...\n\n- You have completed three Imperatives or more and earned one Endeavour Reward.\n- You have won two or more battles.'),
  ('Champion of The Throne',
   E'The tale of your names winds across the inner surfaces of your armour, an indisputable record of your valiant and merciless deeds. Many amongst the ranks of the Adeptus Custodes know of you. Your reputation as an exemplary warrior, battlefield commander and living implement of the Emperor''s vengeance grows with every victory.\n\n- You have completed nine Imperatives and earned three Endeavour Rewards.\n- You have won six or more battles.\n- You have used the Artefacts of the Vaults Requisition at least once, and won one or more battles while a model from your Crusade army has an Artefact of the Vaults.'),
  ('Auric Exemplar',
   E'Your name has become a byword for terror amongst the enemies of the Emperor, while across the Throne world you are celebrated in statue, tapestry and song.\n\n- You have completed 15 Imperatives and earned five Endeavour Rewards.\n- You have won ten or more battles.\n- You have used the Artefacts of the Vaults Requisition at least three times, and won three or more battles while a model from your Crusade army has an Artefact of the Vaults.\n- An ADEPTUS CUSTODES CHARACTER model has reached the Legendary rank.'),

  -- ---- Astra Militarum ----
  ('Junior Officer',
   E'You have not only survived your first fifteen minutes of combat but endured an entire tour of duty. By your gifted command have the forces of the Astra Militarum achieved victories over xenos and heretic, defending the sanctity of the Imperium and earning glory for your regiment.\n\n- You have completed one Tour of Duty.\n- Three or more ASTRA MILITARUM units in your Crusade force have at least one Personal Commendation each.\n- You have won two or more battles.'),
  ('Senior Officer',
   E'You have wielded the resources entrusted to you by high command with intelligence and precision. Your loyal troops count amongst their ranks many grizzled veterans and your record of victories continues to grow with each passing campaign.\n\n- You have completed three Tours of Duty.\n- Five or more ASTRA MILITARUM units in your Crusade force have at least one Personal Commendation each, and one or more OFFICER units in your Crusade force have two or more Personal Commendations each.\n- You have gained one or more Regimental Commendations.\n- You have won six or more battles.'),
  ('Regimental Commander',
   E'Your list of commendations is beyond compare. Segmentum Command now counts you as amongst its most valuable assets.\n\n- You have completed five Tours of Duty.\n- Five or more ASTRA MILITARUM units in your Crusade force have at least one Personal Commendation each, and three or more OFFICER units in your Crusade force have two or more Personal Commendations each.\n- You have gained two Regimental Commendations.\n- You have won ten or more battles.\n- One or more OFFICER units from your Crusade force have an Antiquity or Legendary Relic from this publication.'),

  -- ---- Orks ----
  ('Ambitious Boss',
   E'Your infamy as a ferocious fighter brings mobs flooding to your garish banner as your growing Waaagh! stampedes from one thrilling fight to the next. Cities and voidcraft have fallen to your expanding horde, but this is only the beginning. Your eyes now stray to the stars. Your strength and victories have drawn other Orks in your wake, keen to share in the violence. Coteries of Oddboyz in thrall to your ambitions - and scared of your temper - have given you access to the know-wotz needed to realise your visions of bloodshed. Seize your chance, don''t slow down, just get out there and get stompin''!\n\n- Your Waaagh! has reached Stage 2.\n- You have won two or more battles.'),
  ('Rampaging Bigboss',
   E'There seems no stopping the avalanche of slaughter and riotous destruction your Waaagh! visits upon every world your armies reach. What losses and disruptive calamities have occurred among your teeming warbands have been steamrollered into insignificance - where you bother to acknowledge them at all - by your fearsome charisma and timely doses of no-nonsense violence. Roaring tides of Orks, whole blitz brigades of ramshackle war engines, herds of unruly beasts and towering war effigies follow your lead onto new battlefields aplenty, taking up your war cry with each new promise of the best punch-up in the galaxy.\n\n- Your Waaagh! has reached Stage 3.\n- You have won six or more battles.'),
  ('Grand Warlord',
   E'Your Waaagh! is known and feared amongst the greatest of Ork conquests and your name is chanted on more battlefields than even the brainiest Oddboyz can count. You have forged a trail of truly epic destruction, a warpath so grand it has surely distracted Gork and Mork from their eternal brawling. Warbands flock to your bosspole, eager for the privilege of fighting in the best Waaagh!, bulking your huge horde further, with you as the biggest, meanest and greenest Ork of them all, a hulking idol of brutality!\n\n- Your Waaagh! has reached Stage 4.\n- You have won 10 or more battles.\n- You have given five or more VEHICLE units Kustom Jobs.\n- Your Waaagh!Boss has reached Legendary rank.')

) as v(name, description)
join factions f on
  (v.name like 'Devotee%' or v.name like 'Champion Of%' or v.name like 'Hero Of%') and f.name ilike 't%au%'
  or (v.name like '%Tomb') and f.name ilike '%necron%'
  or (v.name like '%Tendril') and f.name ilike '%tyranid%'
  or (v.name like '%Sentinel' or v.name like 'Champion of%' or v.name like 'Auric%') and f.name ilike '%custodes%'
  or (v.name like '%Officer' or v.name like '%Commander') and f.name ilike '%astra militarum%'
  or (v.name like '%Boss' or v.name like '%Warlord') and f.name ilike '%ork%'
where not exists (
  select 1 from crusade_badges cb where cb.faction_id = f.id and cb.name = v.name);
