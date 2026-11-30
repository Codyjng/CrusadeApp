// Demo dataset for mock mode. Shaped exactly like the Supabase tables
// (same column names) so the views can't tell the difference.
const u = (s) => s; // ids stay readable strings in demo mode

export function seedMock() {
  const players = [
    { id: "p-cody", name: "Cody", is_organizer: true, supabase_user_id: "u-cody", email: "cody@demo.army" },
    { id: "p-austin", name: "Austin", is_organizer: false, supabase_user_id: "u-austin", email: "austin@demo.army" },
    { id: "p-miles", name: "Miles", is_organizer: false, supabase_user_id: "u-miles", email: "miles@demo.army" },
    { id: "p-julian", name: "Julian", is_organizer: false, supabase_user_id: "u-julian", email: "julian@demo.army" },
  ];
  const alliances = [
    { id: "a-def", name: "The Defenders" },
    { id: "a-inv", name: "The Invaders" },
    { id: "a-nec", name: "The Silent Harmonics" },
  ];
  const campaigns = [
    { id: "c-tyr", name: "Tyrannic War 1", description: "Defense of Chyron III", start_date: "2025-10-01", end_date: null, leader_player_id: "p-cody", victor_alliance_id: null },
  ];
  const campaign_alliances = [
    { campaign_id: "c-tyr", alliance_id: "a-def", seat: 1 },
    { campaign_id: "c-tyr", alliance_id: "a-inv", seat: 2 },
    { campaign_id: "c-tyr", alliance_id: "a-nec", seat: 3 },
  ];
  const campaign_members = [
    { campaign_id: "c-tyr", player_id: "p-cody", alliance_id: "a-def", joined_on: "2025-10-01", role: "leader" },
    { campaign_id: "c-tyr", player_id: "p-austin", alliance_id: "a-inv", joined_on: "2025-10-01", role: "player" },
    { campaign_id: "c-tyr", player_id: "p-miles", alliance_id: "a-nec", joined_on: "2025-10-02", role: "player" },
    { campaign_id: "c-tyr", player_id: "p-julian", alliance_id: "a-def", joined_on: "2025-10-02", role: "player" },
  ];
  const campaign_scoring = [
    { id: "s1", campaign_id: "c-tyr", battle_size: "Incursion", points_loss: 1, points_draw: 2, points_win: 3 },
    { id: "s2", campaign_id: "c-tyr", battle_size: "Strike Force", points_loss: 1, points_draw: 3, points_win: 4 },
    { id: "s3", campaign_id: "c-tyr", battle_size: "Onslaught", points_loss: 1, points_draw: 4, points_win: 5 },
  ];
  const campaign_phases = [
    { id: "ph1", campaign_id: "c-tyr", name: "Phase 1: Planet Fall", phase: 1, campaign_type: "Tyrannic Wars", start_date: "2025-10-01", end_date: "2025-11-02", strategic_points_victor: 1, strategic_points_runner_up: 0, winning_alliance_id: "a-def", first_place_alliance_id: "a-def", second_place_alliance_id: "a-inv", third_place_alliance_id: "a-nec", description: null },
    { id: "ph2", campaign_id: "c-tyr", name: "Phase 2: The Swarm", phase: 2, campaign_type: "Tyrannic Wars", start_date: "2025-11-03", end_date: null, strategic_points_victor: 2, strategic_points_runner_up: 0, winning_alliance_id: null, first_place_alliance_id: null, second_place_alliance_id: null, third_place_alliance_id: null, description: null },
    { id: "ph3", campaign_id: "c-tyr", name: "Phase 3: Last Stand", phase: 3, campaign_type: "Tyrannic Wars", start_date: null, end_date: null, strategic_points_victor: 3, strategic_points_runner_up: 0, winning_alliance_id: null, first_place_alliance_id: null, second_place_alliance_id: null, third_place_alliance_id: null, description: null },
  ];
  const factions = [
    { id: "f-tau", name: "T'au Empire" },
    { id: "f-tyr", name: "Tyranids" },
    { id: "f-nec", name: "Necrons" },
    { id: "f-guard", name: "Astra Militarum" },
    { id: "f-cust", name: "Adeptus Custodes" },
  ];
  const forces = [
    { id: "fo-tau", name: "Science Fleet Concordia", campaign_id: "c-tyr", player_id: "p-cody", faction_id: "f-tau", supply_limit: 2800, requisition_points: 0, total_battles: 2, battles_won: 2, notes: "", description: "Joint Kor'tal / Bork'an science fleet led by Tautai Ko'Mok." },
    { id: "fo-tyr", name: "Hive Fleet Ophion", campaign_id: "c-tyr", player_id: "p-austin", faction_id: "f-tyr", supply_limit: 2000, requisition_points: 0, total_battles: 3, battles_won: 2, notes: "6 Biomass", description: "The Coiled Hunger: ambush and deception." },
    { id: "fo-nec", name: "Oblique Phalanx", campaign_id: "c-tyr", player_id: "p-miles", faction_id: "f-nec", supply_limit: 2000, requisition_points: 0, total_battles: 4, battles_won: 2, notes: "", description: "Orikan's secret expedition." },
    { id: "fo-cust", name: "Tyrannic Lions", campaign_id: "c-tyr", player_id: "p-julian", faction_id: "f-cust", supply_limit: 1500, requisition_points: 1, total_battles: 1, battles_won: 1, notes: "", description: "The Emperor's Lions have no Brothers, only Competition." },
  ];
  const units = [
    { id: "un1", force_id: "fo-tau", name: "Commander Ko'Mok", battlefield_role: "HQ", points: 145, xp: 22, tyrannic_war_vet_tally: 2, is_titanic: false, is_destroyed: false, is_active: true, unit_composition: "1 Commander in Coldstar Battlesuit", enhancements: "", notes: "", battles_played: 3, battles_survived: 3, units_destroyed_total: 5, player_id: "p-cody", faction_id: "f-tau" },
    { id: "un2", force_id: "fo-tau", name: "XV104 Riptide", battlefield_role: "Heavy Support", points: 190, xp: 9, tyrannic_war_vet_tally: 1, is_titanic: false, is_destroyed: false, is_active: true, unit_composition: "1 Riptide Battlesuit", enhancements: "", notes: "", battles_played: 2, battles_survived: 2, units_destroyed_total: 2, player_id: "p-cody", faction_id: "f-tau" },
    { id: "un3", force_id: "fo-tau", name: "Pathfinder Team", battlefield_role: "Fast Attack", points: 80, xp: 3, tyrannic_war_vet_tally: 0, is_titanic: false, is_destroyed: false, is_active: true, unit_composition: "5 Pathfinders", enhancements: "", notes: "", battles_played: 1, battles_survived: 0, units_destroyed_total: 0, player_id: "p-cody", faction_id: "f-tau" },
    { id: "un4", force_id: "fo-tyr", name: "Ophion's Maw", battlefield_role: "HQ", points: 210, xp: 34, tyrannic_war_vet_tally: 3, is_titanic: false, is_destroyed: false, is_active: true, unit_composition: "1 Winged Hive Tyrant", enhancements: "", notes: "", battles_played: 4, battles_survived: 3, units_destroyed_total: 7, player_id: "p-austin", faction_id: "f-tyr" },
    { id: "un5", force_id: "fo-tyr", name: "Serpent's Descendants", battlefield_role: "Troops", points: 120, xp: 6, tyrannic_war_vet_tally: 1, is_titanic: false, is_destroyed: false, is_active: true, unit_composition: "10 Termagants", enhancements: "", notes: "", battles_played: 2, battles_survived: 1, units_destroyed_total: 1, player_id: "p-austin", faction_id: "f-tyr" },
    { id: "un6", force_id: "fo-nec", name: "Canoptek Scarab Swarms", battlefield_role: "Fast Attack", points: 55, xp: 12, tyrannic_war_vet_tally: 1, is_titanic: false, is_destroyed: false, is_active: true, unit_composition: "3 Swarms", enhancements: "", notes: "", battles_played: 3, battles_survived: 2, units_destroyed_total: 3, player_id: "p-miles", faction_id: "f-nec" },
    { id: "un7", force_id: "fo-nec", name: "Orikan the Diviner", battlefield_role: "HQ", points: 120, xp: 27, tyrannic_war_vet_tally: 2, is_titanic: false, is_destroyed: false, is_active: true, unit_composition: "1 Orikan", enhancements: "", notes: "", battles_played: 4, battles_survived: 4, units_destroyed_total: 4, player_id: "p-miles", faction_id: "f-nec" },
    { id: "un8", force_id: "fo-cust", name: "The Emperor's Charge", battlefield_role: "HQ", points: 160, xp: 18, tyrannic_war_vet_tally: 2, is_titanic: false, is_destroyed: false, is_active: true, unit_composition: "1 Blade Champion", enhancements: "", notes: "", battles_played: 2, battles_survived: 2, units_destroyed_total: 3, player_id: "p-julian", faction_id: "f-cust" },
  ];
  const battle_honors = [
    { id: "bh1", name: "Deathless", type: "Battle Traits", unit_type: null, description: "Add 1 to this unit's Objective Control." },
    { id: "bh2", name: "Lucky", type: "Battle Traits", unit_type: null, description: "Once per battle, ignore one failed save." },
    { id: "bh3", name: "Relic: The Emperor's Judgement", type: "Relics", unit_type: null, description: "The bearer's weapon gains Sustained Hits 1." },
    { id: "bh4", name: "Tyrannic Adaption", type: "Tyrannic War Battle Honours", unit_type: null, description: "While the Tyranid player has the initiative..." },
    { id: "bh5", name: "Weapon Modification: Overcharged", type: "Weapon Modification", unit_type: null, description: "Add 1 to weapon strength." },
  ];
  const battle_scars = [
    { id: "bs1", name: "Fragile", description: "Subtract 1 from this unit's Wounds characteristic." },
    { id: "bs2", name: "Doomed", description: "This unit must accept the first challenge issued." },
    { id: "bs3", name: "Bitter Scholar", description: "The unit gains a 5+ invulnerable save but -1 Movement." },
  ];
  const requisitions = [
    { id: "rq1", name: "Renowned Heroes", type: "General", description: "A Character unit gains 5XP." },
    { id: "rq2", name: "Fresh Recruits", type: "General", description: "Add a new unit to your Order of Battle." },
    { id: "rq3", name: "Emergency Dispensation", type: "Tyrannic War", description: "Gain 1 Requisition point." },
  ];
  const unit_battle_honors = [
    { unit_id: "un1", honor_id: "bh1" }, { unit_id: "un1", honor_id: "bh2" },
    { unit_id: "un4", honor_id: "bh4" }, { unit_id: "un7", honor_id: "bh2" },
    { unit_id: "un8", honor_id: "bh1" }, { unit_id: "un8", honor_id: "bh3" },
    { unit_id: "un8", honor_id: "bh5" }, // 4th honor: UI flags the limit breach
  ];
  const unit_battle_scars = [
    { unit_id: "un3", scar_id: "bs1" },
    { unit_id: "un6", scar_id: "bs3" },
  ];
  const unit_requisitions = [
    { unit_id: "un2", requisition_id: "rq1" },
  ];
  const battles = [
    { id: "b1", campaign_phase_id: "ph1", table_size: "Strike Force", name: "Spores over Terminus Prime", battle_date: "2025-10-12", notes: "Opening engagement", created_by: "p-cody" },
    { id: "b2", campaign_phase_id: "ph1", table_size: "Incursion", name: "Skirmish at the Spoil", battle_date: "2025-10-26", notes: "", created_by: "p-cody" },
    { id: "b3", campaign_phase_id: "ph2", table_size: "Strike Force", name: "The Shield Generators", battle_date: "2025-11-09", notes: "", created_by: "p-cody" },
    { id: "b4", campaign_phase_id: "ph2", table_size: "Incursion", name: "", battle_date: null, notes: "Assigned to Austin and Miles", created_by: "p-cody" }, // queued, unplayed
  ];
  const battle_participants = [
    { id: "bp1", battle_id: "b1", force_id: "fo-tau", alliance_id: "a-def", result: "win", score_points: 48, notes: "" },
    { id: "bp2", battle_id: "b1", force_id: "fo-tyr", alliance_id: "a-inv", result: "loss", score_points: 31, notes: "" },
    { id: "bp3", battle_id: "b2", force_id: "fo-tyr", alliance_id: "a-inv", result: "win", score_points: 33, notes: "" },
    { id: "bp4", battle_id: "b2", force_id: "fo-cust", alliance_id: "a-def", result: "loss", score_points: 12, notes: "" },
    { id: "bp5", battle_id: "b3", force_id: "fo-nec", alliance_id: "a-nec", result: "draw", score_points: 32, notes: "" },
    { id: "bp6", battle_id: "b3", force_id: "fo-tau", alliance_id: "a-def", result: "draw", score_points: 32, notes: "" },
  ];
  const agendas = [
    { id: "ag1", name: "Hold the Line", description: "Keep one objective in your control at game end." },
    { id: "ag2", name: "Slay the Warlord", description: "Destroy the enemy Warlord." },
    { id: "ag3", name: "First Blood", description: "Destroy a unit in the first battle round." },
  ];
  const participant_agendas = [
    { participant_id: "bp1", agenda_id: "ag1" },
    { participant_id: "bp3", agenda_id: "ag2" }, { participant_id: "bp3", agenda_id: "ag3" },
  ];
  const story_sections = [
    { id: "st1", campaign_id: "c-tyr", section_order: 1, title: "Intro", content_html: "<p>In the South West region of the Chalnath Expanse, the Chyron system has become the next target of one of the many tendrils of Tyranid Hive Fleet Leviathan.</p><p>Unbeknownst to the defending forces, the Necron have located a relic of great importance on Chyron III.</p>", cover_image_path: null, revealed: true, reveal_after_phase: null },
    { id: "st2", campaign_id: "c-tyr", section_order: 2, title: "Galactic Location", content_html: "<p>The Chyron system is a gateway to the wider Expanse.</p>", cover_image_path: null, revealed: true, reveal_after_phase: null },
    { id: "st3", campaign_id: "c-tyr", section_order: 3, title: "Hive City Terminus Prime", content_html: "<p>The largest biomass concentration on the planet, and the power source for every shield.</p>", cover_image_path: null, revealed: true, reveal_after_phase: null },
    { id: "st4", campaign_id: "c-tyr", section_order: 4, title: "Missions", content_html: "<p>Tyrannic War campaign missions.</p>", cover_image_path: null, revealed: true, reveal_after_phase: null },
    { id: "st5", campaign_id: "c-tyr", section_order: 5, title: "Phase 1: Planet Fall", content_html: "<p>As spores fall around Hive City Terminus Prime, its defenders mount up for the initial invasion strike.</p><p><strong>Winner's bonus:</strong> 3 CP artillery strike.</p>", cover_image_path: null, revealed: true, reveal_after_phase: null },
    { id: "st6", campaign_id: "c-tyr", section_order: 6, title: "Phase 2: The Swarm", content_html: "<p>The shield generators are now within reach of the invaders.</p>", cover_image_path: null, revealed: false, reveal_after_phase: 1 },
    { id: "st7", campaign_id: "c-tyr", section_order: 7, title: "Phase 3: Last Stand", content_html: "<p>The defenders make ready.</p>", cover_image_path: null, revealed: false, reveal_after_phase: 2 },
  ];
  const faction_goal_trackers = [
    { id: "gt1", force_id: "fo-tau", tracker_type: "Tau System & Planet Conquest", description: "Assimilate the Ides system." },
    { id: "gt2", force_id: "fo-tyr", tracker_type: "Tyranid Devouring Progress", description: "" },
  ];
  const goal_currencies = [
    { id: "gc1", tracker_id: "gt1", name: "Tau Military Points", value: 0, notes: "" },
    { id: "gc2", tracker_id: "gt1", name: "Tau Diplomat Points", value: 5, notes: "" },
    { id: "gc3", tracker_id: "gt2", name: "Tyranid Battles Played", value: 1, notes: "need 12 total" },
    { id: "gc4", tracker_id: "gt2", name: "Tyranid Biomass", value: 0, notes: "need 8" },
  ];

  return {
    players, alliances, campaigns, campaign_alliances, campaign_members,
    campaign_scoring, campaign_phases, factions, forces, units,
    battle_honors, battle_scars, requisitions,
    unit_battle_honors, unit_battle_scars, unit_requisitions,
    battles, battle_participants, agendas, participant_agendas,
    story_sections, faction_goal_trackers, goal_currencies,
  };
}
