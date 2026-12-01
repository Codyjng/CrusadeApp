#!/usr/bin/env python3
"""
Seed the Crusade database (Supabase, or any PostgreSQL 14+) from the Notion
CSV exports in ./exports.

Every row keeps its Notion page id as a deterministic UUID
(uuid5 of the page id in a fixed namespace), so:
  - the script is idempotent: re-running it updates nothing / inserts nothing new
  - relation id lists in the CSVs resolve to the same UUIDs everywhere

Usage:
  pip install psycopg2-binary
  export DATABASE_URL="postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres"
  python seed_supabase.py                 # seed
  python seed_supabase.py --dry-run       # parse + validate only, no DB writes
  python seed_supabase.py --leader Cody   # player granted the organizer role
                                          #   and set as leader of every campaign
Run the schema first:  sql/crusade-postgres-schema.sql
"""

import argparse
import csv
import glob
import json
import os
import re
import sys
import uuid

# Fixed namespace so the same Notion page id always maps to the same UUID,
# in every environment, forever.
NAMESPACE = uuid.UUID("d0a0c1ea-5e3d-4b6f-9f2a-4d0e5a1b2c3d")

# Tyrannic War campaign points by battle size (loss / draw / win).
# Per-campaign values live in campaign_scoring and are editable in the app;
# these are the rulebook defaults seeded for each imported campaign.
SCORING_DEFAULTS = {
    "Incursion":    (1, 2, 3),
    "Strike Force": (1, 3, 4),
    "Onslaught":    (1, 4, 5),
}

# Notion agenda type -> campaigns.scoring_type value (catalog scoping)
AGENDA_CRUSADE_TYPES = {
    "Campaign - Tyrannic Wars": "tyrannic_war",
    "Campaign - Pariah Nexus": "pariah_nexus",
    "Campaign - Nachmund Gauntlet": "nachmund_gauntlet",
    "Campaign - Armageddon": "armageddon",
}

RESULT_MAP = {"win": "win", "lose": "loss", "draw": "draw"}


# ---------------------------------------------------------------- helpers

def norm(pid):
    return (pid or "").replace("-", "").strip()


def uid(pid):
    """Deterministic UUID for a Notion page id (None for empty)."""
    pid = norm(pid)
    return uuid.uuid5(NAMESPACE, pid) if pid else None


def uid_extra(*parts):
    """Deterministic UUID for synthetic rows (campaign_scoring, split participants)."""
    return uuid.uuid5(NAMESPACE, "|".join(norm(p) if isinstance(p, str) else str(p)
                                          for p in parts))


def split_ids(s):
    """Notion relation lists: ';'- or ','-separated page ids."""
    return [x for x in re.split(r"[;,]", s or "") if norm(x)]


def first_id(s):
    ids = split_ids(s)
    return ids[0] if ids else None


def txt(v):
    """CSV text -> DB text: unwrap the ~NL~ newline placeholder, '' -> NULL."""
    if v is None:
        return None
    v = v.replace("~NL~", "\n").strip()
    return v or None


def yn(v):
    return (v or "").strip().lower().lstrip("_") in ("yes", "true", "1")


def num(v, cast=int):
    v = (v or "").strip()
    return cast(v) if v else None


def load(export_dir, name):
    path = os.path.join(export_dir, name)
    with open(path, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


# ---------------------------------------------------------------- main

def build_rows(export_dir, leader_name):
    """Parse every CSV and return {table: [row dicts]} in insert order."""
    d = {}

    factions    = load(export_dir, "factions.csv")
    players     = load(export_dir, "players.csv")
    alliances   = load(export_dir, "alliances.csv")
    campaigns   = load(export_dir, "campaigns.csv")
    phases      = load(export_dir, "campaign_phases.csv")
    forces      = load(export_dir, "forces.csv")
    units       = load(export_dir, "units.csv")
    battles     = load(export_dir, "battles.csv")
    participants = load(export_dir, "battle_participants.csv")
    scars       = load(export_dir, "battle_scars.csv")
    honors      = load(export_dir, "battle_honors.csv")
    requisitions = load(export_dir, "requisitions.csv")
    agendas     = load(export_dir, "agendas.csv")
    trackers    = load(export_dir, "faction_goal_tracker.csv")
    currencies  = load(export_dir, "goal_currencies.csv")
    temperaments = load(export_dir, "tau_temperaments.csv")
    templates   = load(export_dir, "tau_planet_templates.csv")
    planets     = load(export_dir, "tau_planets.csv")
    imperatives = load(export_dir, "custodes_imperatives.csv")
    rewards     = load(export_dir, "custodes_rewards.csv")
    dishonours  = load(export_dir, "custodes_dishonours.csv")
    necron_bonuses = load(export_dir, "necron_system_bonuses.csv")
    tyranid_worlds = load(export_dir, "tyranid_worlds.csv")

    # ---- lookup maps -------------------------------------------------
    player_campaign = {}   # player notion id -> campaign notion id
    force_player    = {}   # force notion id -> player notion id
    force_campaign  = {}   # force notion id -> campaign notion id
    battle_phase    = {}   # battle notion id -> phase notion id
    phase_campaign  = {}   # phase notion id -> campaign notion id
    for p in players:
        for c in split_ids(p["campaign_ids"]):
            player_campaign[norm(p["notion_page_id"])] = norm(c)
    for f in forces:
        pid = norm(f["player_id"])
        force_player[norm(f["notion_page_id"])] = pid
        force_campaign[norm(f["notion_page_id"])] = player_campaign.get(pid)
    for ph in phases:
        phase_campaign[norm(ph["notion_page_id"])] = norm(ph["campaign_id"])
    for b in battles:
        battle_phase[norm(b["notion_page_id"])] = norm(b["campaign_phase_id"])

    leader_pid = next(
        (norm(p["notion_page_id"]) for p in players
         if p["player_name"].strip().lower() == leader_name.strip().lower()), None)
    if leader_pid is None:
        sys.exit(f"error: --leader '{leader_name}' not found in players.csv "
                 f"(players: {', '.join(p['player_name'] for p in players)})")

    # ---- factions ----------------------------------------------------
    d["factions"] = [{"id": uid(f["notion_page_id"]), "name": f["faction_name"].strip()}
                     for f in factions]

    # ---- players -----------------------------------------------------
    d["players"] = [{
        "id": uid(p["notion_page_id"]),
        "name": p["player_name"].strip(),
        "contact": txt(p["contact"]),
        "notes": txt(p["notes"]),
        "is_organizer": norm(p["notion_page_id"]) == leader_pid,
    } for p in players]

    # ---- alliances + members ----------------------------------------
    d["alliances"] = [{
        "id": uid(a["notion_page_id"]),
        "name": a["alliance_name"].strip(),
        "campaign_type": txt(a["campaign_type"]),
        "description": txt(a["description"]),
    } for a in alliances]

    d["alliance_members"] = [
        {"alliance_id": uid(a["notion_page_id"]), "player_id": uid(pid)}
        for a in alliances for pid in split_ids(a["player_ids"])]

    # ---- campaigns, seats, members, scoring --------------------------
    d["campaigns"] = [{
        "id": uid(c["notion_page_id"]),
        "name": c["campaign_name"].strip(),
        "description": txt(c["description"]),
        "start_date": txt(c["start_date"]),
        "end_date": txt(c["end_date"]),
        "leader_player_id": uid(leader_pid),
        "victor_alliance_id": uid(first_id(c["victor_alliance_id"])),
    } for c in campaigns]

    d["campaign_alliances"] = [
        {"campaign_id": uid(c["notion_page_id"]), "alliance_id": uid(aid), "seat": i + 1}
        for c in campaigns
        for i, aid in enumerate(split_ids(c["alliance_ids"]))]

    d["campaign_members"] = [
        {"campaign_id": uid(cid), "player_id": uid(p["notion_page_id"]),
         "alliance_id": uid(aid)}
        for p in players
        for cid in split_ids(p["campaign_ids"])
        for aid in split_ids(p["alliance_ids"])]

    d["campaign_scoring"] = [
        {"id": uid_extra("scoring", c["notion_page_id"], size),
         "campaign_id": uid(c["notion_page_id"]), "battle_size": size,
         "points_loss": loss, "points_draw": drw, "points_win": win}
        for c in campaigns for size, (loss, drw, win) in SCORING_DEFAULTS.items()]

    # ---- phases ------------------------------------------------------
    d["campaign_phases"] = [{
        "id": uid(ph["notion_page_id"]),
        "campaign_id": uid(ph["campaign_id"]),
        "name": ph["phase_name"].strip(),
        "phase": num(ph["phase_number"]),
        "campaign_type": txt(ph["campaign_type"]),
        "description": txt(ph["description"]),
        "start_date": txt(ph["start_date"]),
        "end_date": txt(ph["end_date"]),
        # Notion records only the winner; it counts as first place so the
        # standings view (which sums strategic_points_victor on
        # first_place_alliance_id) reflects it.
        "winning_alliance_id": uid(first_id(ph["winning_alliance_id"])),
        "first_place_alliance_id": uid(first_id(ph["winning_alliance_id"])),
    } for ph in phases]

    # ---- forces ------------------------------------------------------
    d["forces"] = [{
        "id": uid(f["notion_page_id"]),
        "name": f["force_name"].strip(),
        "campaign_id": uid(force_campaign.get(norm(f["notion_page_id"]))),
        "player_id": uid(f["player_id"]),
        "faction_id": uid(f["faction_id"]),
        "supply_limit": num(f["supply_limit"]),
        "requisition_points": num(f["requisition_points"]),
        "total_battles": num(f["total_battles"]),
        "battles_won": num(f["battles_won"]),
        "notes": txt(f["notes"]),
        "description": txt(f["description"]),
    } for f in forces]

    # ---- units + their junctions -------------------------------------
    d["units"] = []
    d["unit_battle_honors"] = []
    d["unit_battle_scars"] = []
    d["unit_requisitions"] = []
    orphan_units = []
    for u in units:
        if not u["force_id"].strip():
            orphan_units.append(u["unit_name"].strip() or u["notion_page_id"])
            continue
        xp = num(u["xp"]) or 0
        d["units"].append({
            "id": uid(u["notion_page_id"]),
            "name": u["unit_name"].strip(),
            "force_id": uid(u["force_id"]),
            "player_id": uid(u["player_id"]),
            "faction_id": uid(u["faction_id"]),
            "battlefield_role": u["battlefield_role"].strip() or None,
            "points": num(u["points"]),
            "is_active": yn(u["active"]),
            "is_titanic": yn(u["titanic"]),
            "is_destroyed": yn(u["destroyed"]),
            # No CHARACTER flag in Notion; a unit over the 30 XP cap can only
            # be a CHARACTER, so give it no cap. Everyone else caps at 30.
            "is_character": xp > 30,
            "can_gain_xp": True,
            "xp_cap": None if xp > 30 else 30,
            "xp": xp,
            "battles_played": num(u["battles_played"]),
            "battles_survived": num(u["battles_survived"]),
            "units_destroyed_total": num(u["units_destroyed_total"]),
            "tyrannic_war_vet_tally": num(u["vet_tally"]),
            "unit_composition": txt(u["unit_composition"]),
            "enhancements": txt(u["enhancements"]),
            "notes": txt(u["notes"]),
        })
        for h in split_ids(u["honor_ids"]):
            d["unit_battle_honors"].append({"unit_id": uid(u["notion_page_id"]),
                                            "honor_id": uid(h)})
        for s in split_ids(u["scar_ids"]):
            d["unit_battle_scars"].append({"unit_id": uid(u["notion_page_id"]),
                                           "scar_id": uid(s)})
        for r in split_ids(u["requisition_ids"]):
            d["unit_requisitions"].append({"unit_id": uid(u["notion_page_id"]),
                                           "requisition_id": uid(r)})

    # ---- catalogs ----------------------------------------------------
    d["battle_scars"] = [{
        "id": uid(s["notion_page_id"]),
        "name": s["name"].strip(),
        "type": txt(s["type"]),
        "unit_type": txt(s["unit_type"]),
        "description": txt(s["description"]),
        "effect": txt(s["effect"]),
        "crusade_points": num(s["crusade_points"]) or 0,
        "crusade_points_titanic": num(s["crusade_points_titanic"]) or 0,
    } for s in scars]

    # faction name lookup shared by honors and agendas ("none" = crusade-wide)
    faction_name_by_pid = {norm(f["notion_page_id"]): f["faction_name"].strip().lower() for f in factions}

    def honor_scope(h):
        """(faction_id, crusade_type) for a battle_honors export row."""
        category = txt(h["category"])
        if category == "Tyrannic Wars":
            return None, "tyrannic_war"
        if category == "Faction":
            pid = first_id(h.get("faction_ids"))
            if pid and faction_name_by_pid.get(norm(pid)) == "none":
                return None, None
            return uid(pid), None
        return None, None

    d["battle_honors"] = []
    for h in honors:
        fid, ctype = honor_scope(h)
        d["battle_honors"].append({
            "id": uid(h["notion_page_id"]),
            "name": h["name"].strip(),
            "type": txt(h["type"]),
            "category": txt(h["category"]),
            "relic_category": txt(h["relic_category"]),
            "unit_type": txt(h["unit_type"]),
            "description": txt(h["description"]),
            "effect": txt(h["effect"]),
            "crusade_points": num(h["crusade_points"]) or 0,
            "crusade_points_titanic": num(h["crusade_points_titanic"]) or 0,
            "am_commendation_cost": num(h["am_commendation_cost"]),
            "faction_id": fid,
            "crusade_type": ctype,
        })

    d["requisitions"] = [{
        "id": uid(r["notion_page_id"]),
        "name": r["name"].strip(),
        "type": txt(r["type"]),
        "cost": num(r["rp_cost"]) or 0,
        "description": txt(r["description"]),
        "notes": txt(r["effect"]),
    } for r in requisitions]

    # agendas filed under the "None" faction in Notion are crusade-wide:
    # store them with faction_id = null so every force sees them
    def agenda_faction(s):
        pid = first_id(s)
        if pid and faction_name_by_pid.get(norm(pid)) == "none":
            return None
        return uid(pid)

    d["agendas"] = [{
        "id": uid(a["notion_page_id"]),
        "name": a["agenda_name"].strip(),
        "type": txt(a["type"]),
        "description": txt(a["description"]),
        "scoring": txt(a["scoring"]),
        "faction_id": agenda_faction(a["faction_ids"]),
        "crusade_type": AGENDA_CRUSADE_TYPES.get(txt(a["type"])),
    } for a in agendas]

    # ---- battles + participants --------------------------------------
    skipped_battles = []
    d["battles"] = []
    for b in battles:
        if not b["battle_name"].strip():
            skipped_battles.append(b["notion_page_id"])
            continue
        d["battles"].append({
            "id": uid(b["notion_page_id"]),
            "name": b["battle_name"].strip(),
            "battle_date": txt(b["date"]),
            "mission": txt(b["mission"]),
            "deployment": txt(b["deployment"]),
            "table_size": txt(b["table_size"]),
            "map": txt(b["map"]),
            "description": txt(b["description"]),
            "notes": txt(b["notes"]),
            "campaign_phase_id": uid(b["campaign_phase_id"]),
        })

    # A Notion participant row can be a TEAM (several players + forces in one
    # row, e.g. a 3-player alliance battle). Split it into one row per
    # player/force pair; shared fields (result, VP, notes) repeat on each.
    scoring_lookup = {(norm(c["notion_page_id"]), size): (loss, drw, win)
                      for c in campaigns
                      for size, (loss, drw, win) in SCORING_DEFAULTS.items()}
    d["battle_participants"] = []
    d["participant_agendas"] = []
    for p in participants:
        pids = split_ids(p["player_ids"])
        fids = split_ids(p["force_ids"])
        n = max(len(pids), len(fids), 1)
        result = RESULT_MAP.get((p["result"] or "").strip().lower())
        for i in range(n):
            part_id = uid_extra(p["notion_page_id"], "part", i)
            battle_id = uid(p["battle_id"])
            # campaign points for this result at this battle size
            cp = None
            phase_id = battle_phase.get(norm(p["battle_id"]))
            campaign_id = phase_campaign.get(phase_id)
            size = (next((b["table_size"] for b in battles
                          if norm(b["notion_page_id"]) == norm(p["battle_id"])), "") or "").strip()
            if campaign_id and result and (campaign_id, size) in scoring_lookup:
                loss, drw, win = scoring_lookup[(campaign_id, size)]
                cp = {"win": win, "loss": loss, "draw": drw}[result]
            d["battle_participants"].append({
                "id": part_id,
                "battle_id": battle_id,
                "player_id": uid(pids[i]) if i < len(pids) else None,
                "force_id": uid(fids[i]) if i < len(fids) else None,
                "result": result,
                "score_points": num(p["victory_points"]) or 0,
                "campaign_points_awarded": cp or 0,
                "notes": txt(p["notes"]),
            })
            completed = {norm(x) for x in split_ids(p["agenda_completed_ids"])}
            offered = {norm(x) for x in split_ids(p["agenda_ids"])} - completed
            for a in completed:
                d["participant_agendas"].append({"participant_id": part_id,
                                                 "agenda_id": uid(a), "completed": True})
            for a in offered:
                d["participant_agendas"].append({"participant_id": part_id,
                                                 "agenda_id": uid(a), "completed": False})

    # ---- faction goal tracking ---------------------------------------
    tracker_player = {}
    for t in trackers:
        fid = first_id(t["force_ids"])
        pid = force_player.get(norm(fid)) if fid else None
        if pid is None:  # fall back to the name suffix " - <Player>"
            suffix = t["tracker_name"].rsplit(" - ", 1)[-1].strip().lower()
            pid = next((norm(p["notion_page_id"]) for p in players
                        if p["player_name"].strip().lower() == suffix), None)
        tracker_player[norm(t["notion_page_id"])] = pid

    d["faction_goal_trackers"] = [{
        "id": uid(t["notion_page_id"]),
        "label": t["tracker_name"].strip(),
        "faction_id": uid(t["faction_id"]),
        "player_id": uid(tracker_player.get(norm(t["notion_page_id"]))),
        "force_id": uid(first_id(t["force_ids"])),
    } for t in trackers]

    d["goal_currencies"] = [{
        "id": uid(g["notion_page_id"]),
        "name": g["currency_name"].strip(),
        "value": num(g["value"], float) if "." in (g["value"] or "") else num(g["value"]),
        "notes": txt(g["notes_effects"]),
        "tracker_id": uid(first_id(g["tracker_id"])),
        "force_id": uid(first_id(g["force_ids"])),
    } for g in currencies]

    # ---- Tau system war ----------------------------------------------
    d["tau_system_temperaments"] = [{
        "id": uid(t["notion_page_id"]),
        "name": t["temperament_name"].strip(),
        "dice_roll": num(t["dice_roll"]),
        "description": txt(t["description"]),
    } for t in temperaments]

    d["tau_planet_templates"] = [{
        "id": uid(t["notion_page_id"]),
        "name": t["template_name"].strip(),
        "tier": txt(t["tier"]),
        "military_power": num(t["military_power"]),
        "diplomat_power": num(t["diplomat_power"]),
        "description": txt(t["description"]),
        "assimilation_abilities": txt(t["assimilation_abilities"]),
        "supply_line_effect": txt(t["supply_line_effect"]),
    } for t in templates]

    d["tau_planets"] = [{
        "id": uid(p["notion_page_id"]),
        "name": p["planet_name"].strip(),
        "system_name": txt(p["system_name"]),
        "temperament_id": uid(p["temperament_id"]),
        "template_id": uid(first_id(p["planet_template_ids"])),
        "is_core_world": yn(p["core_world"]),
        "military_power": txt(p["current_military_power"]),
        "diplomat_power": txt(p["current_diplomat_power"]),
        "assimilated": yn(p["assimilated"]),
        "razed": yn(p["razed"]),
        "added_to_supply_line": yn(p["added_to_supply_line"]),
        "notes": txt(p["notes"]),
    } for p in planets]

    # targeted_by / conquered_by come from the tracker side
    d["tau_planets_targeted"] = [
        {"planet_id": uid(pid), "tracker_id": uid(t["notion_page_id"])}
        for t in trackers for pid in split_ids(t["tau_planets_targeted_ids"])]
    d["tau_planets_conquered"] = [
        {"planet_id": uid(pid), "tracker_id": uid(t["notion_page_id"])}
        for t in trackers for pid in split_ids(t["tau_conquered_planet_ids"])]

    # ---- Custodes / Necron / Tyranid trackers -------------------------
    d["custodes_endeavours"] = []
    active_imperatives = {norm(x) for t in trackers
                          for x in split_ids(t["custodes_active_imperative_ids"])}
    for t in trackers:
        tid = uid(t["notion_page_id"])
        for e in imperatives:
            if norm(e["notion_page_id"]) in {norm(x) for x in split_ids(t["custodes_imperative_ids"])}:
                d["custodes_endeavours"].append({
                    "id": uid(e["notion_page_id"]), "tracker_id": tid,
                    "kind": "imperative", "name": e["name"].strip(),
                    "description": txt(e["description"]),
                    "is_active": norm(e["notion_page_id"]) in active_imperatives})
        for e in rewards:
            if norm(e["notion_page_id"]) in {norm(x) for x in split_ids(t["custodes_reward_ids"])}:
                d["custodes_endeavours"].append({
                    "id": uid(e["notion_page_id"]), "tracker_id": tid,
                    "kind": "reward", "name": e["name"].strip(),
                    "description": txt(e["description"]), "is_active": False})
        for e in dishonours:
            if norm(e["notion_page_id"]) in {norm(x) for x in split_ids(t["custodes_dishonour_ids"])}:
                d["custodes_endeavours"].append({
                    "id": uid(e["notion_page_id"]), "tracker_id": tid,
                    "kind": "dishonour", "name": e["name"].strip(),
                    "description": txt(e["description"]), "is_active": False})

    devouring = {norm(t["tyranid_devouring_world_id"]) for t in trackers}
    d["necron_system_bonuses"] = [{
        "id": uid(n["notion_page_id"]),
        "tracker_id": uid(next(
            (t["notion_page_id"] for t in trackers
             if norm(n["notion_page_id"]) in {norm(x) for x in split_ids(t["necron_systems_bonus_ids"])}), None)),
        "name": n["name"].strip(),
        "system": txt(n["system"]),
        "bonus_type": txt(n["bonus_type"]),
        "description": txt(n["description"]),
    } for n in necron_bonuses]

    d["tyranid_worlds"] = [{
        "id": uid(w["notion_page_id"]),
        "tracker_id": uid(next(
            (t["notion_page_id"] for t in trackers
             if norm(w["notion_page_id"]) in {norm(x) for x in split_ids(t["tyranid_devoured_world_ids"])}
             or norm(w["notion_page_id"]) == norm(t["tyranid_devouring_world_id"])), None)),
        "name": w["name"].strip(),
        "stage": txt(w["stage"]),
        "battles_needed": num(w["battles_needed"]),
        "biomass_needed": num(w["biomass_needed"]),
        "is_devouring": norm(w["notion_page_id"]) in devouring,
    } for w in tyranid_worlds]

    return d, skipped_battles, orphan_units


# table -> conflict target (PK / unique key)
KEYS = {
    "factions": "id", "players": "id", "alliances": "id", "alliance_members": "alliance_id, player_id",
    "campaigns": "id", "campaign_alliances": "campaign_id, alliance_id",
    "campaign_members": "campaign_id, player_id", "campaign_scoring": "id",
    "campaign_phases": "id", "forces": "id", "units": "id",
    "unit_battle_honors": "unit_id, honor_id", "unit_battle_scars": "unit_id, scar_id",
    "unit_requisitions": "unit_id, requisition_id", "battle_scars": "id",
    "battle_honors": "id", "requisitions": "id", "agendas": "id",
    "battles": "id", "battle_participants": "id", "participant_agendas": "participant_id, agenda_id",
    "faction_goal_trackers": "id", "goal_currencies": "id",
    "tau_system_temperaments": "id", "tau_planet_templates": "id", "tau_planets": "id",
    "custodes_endeavours": "id", "necron_system_bonuses": "id", "tyranid_worlds": "id",
}

# tau_planets_targeted / _conquered are UPDATEs on tau_planets, handled separately


def load_story(path):
    """Load a story export (story-<slug>.json): a campaign name, a Storage
    slug, and a list of sections with rich-text HTML."""
    with open(path, encoding="utf-8") as f:
        s = json.load(f)
    if not s.get("campaign_name") or not s.get("sections"):
        raise SystemExit(f"{path}: missing campaign_name or sections")
    return s


def seed_story(dsn, story, campaign_rows, supabase_url, leader_pid, dry_run=False):
    """Insert story_sections for the campaign named in the story file.
    Idempotent: on conflict (campaign_id, section_order) do nothing."""
    name = story["campaign_name"].strip().lower()
    match = [c for c in campaign_rows if c["name"].strip().lower() == name]
    if not match:  # fall back to a substring match
        match = [c for c in campaign_rows if name in c["name"].strip().lower()]
    if not match:
        print(f"  story '{story['campaign_name']}': no campaign matched, skipped")
        return 0
    campaign_id = match[0]["id"]

    slug = story.get("slug") or "story"
    sections = []
    for sec in sorted(story["sections"], key=lambda s: s.get("order", 0)):
        html = (sec.get("html") or "").replace("{{STORAGE}}", supabase_url.rstrip("/"))
        sections.append({
            "id": uid_extra(campaign_id, "story", sec.get("order", 0)),
            "campaign_id": campaign_id,
            "section_order": sec.get("order", 0),
            "title": sec.get("title") or f"Section {sec.get('order', 0)}",
            "content_html": html,
            "cover_image_path": sec.get("cover_image_path"),
            "revealed": bool(sec.get("revealed", False)),
            "reveal_after_phase": sec.get("reveal_after_phase"),
            "created_by": leader_pid or None,
        })

    print(f"  {'story_sections':26s} {len(sections):4d}  ({story['campaign_name']})")
    if dry_run or not sections:
        return len(sections)
    import psycopg2
    from psycopg2.extras import execute_values, register_uuid
    register_uuid()
    with psycopg2.connect(dsn) as conn, conn.cursor() as cur:
        cols = list(sections[0].keys())
        execute_values(cur,
                       f"insert into story_sections ({', '.join(cols)}) values %s "
                       "on conflict (campaign_id, section_order) do nothing",
                       [tuple(r[c] for c in cols) for r in sections])
        conn.commit()
    return len(sections)
INSERT_ORDER = [
    "factions", "players", "alliances", "alliance_members",
    "campaigns", "campaign_alliances", "campaign_members", "campaign_scoring",
    "campaign_phases", "forces",
    "battle_scars", "battle_honors", "requisitions", "agendas",
    "units", "unit_battle_honors", "unit_battle_scars", "unit_requisitions",
    "battles", "battle_participants", "participant_agendas",
    "faction_goal_trackers", "goal_currencies",
    "tau_system_temperaments", "tau_planet_templates", "tau_planets",
    "custodes_endeavours", "necron_system_bonuses", "tyranid_worlds",
]


def seed(dsn, data, dry_run=False):
    total = 0
    for table in INSERT_ORDER:
        rows = data.get(table, [])
        total += len(rows)
        print(f"  {table:26s} {len(rows):4d}")
        if dry_run or not rows:
            continue
        import psycopg2
        from psycopg2.extras import execute_values, register_uuid
        register_uuid()
        with psycopg2.connect(dsn) as conn, conn.cursor() as cur:
            cols = list(rows[0].keys())
            key = KEYS[table]
            sql = (f"insert into {table} ({', '.join(cols)}) values %s "
                   f"on conflict ({key}) do nothing")
            execute_values(cur, sql, [tuple(r[c] for c in cols) for r in rows])
            conn.commit()

    for upd in ("tau_planets_targeted", "tau_planets_conquered"):
        rows = data.get(upd, [])
        col = "targeted_by_tracker" if upd.endswith("targeted") else "conquered_by_tracker"
        print(f"  {upd:26s} {len(rows):4d}")
        if dry_run:
            continue
        import psycopg2
        with psycopg2.connect(dsn) as conn, conn.cursor() as cur:
            for r in rows:
                cur.execute(f"update tau_planets set {col} = %s where id = %s",
                            (r["tracker_id"], r["planet_id"]))
            conn.commit()

    print(f"\n  total: {total} rows" + (" (dry run)" if dry_run else " seeded"))


def load_env_file(path):
    """Read KEY=VALUE lines from a file; returns dict. Values may be quoted."""
    env = {}
    with open(path, encoding="utf-8-sig") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            env[k.strip()] = v.strip().strip('"').strip("'")
    return env


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[1])
    ap.add_argument("--env-file", default=None,
                    help="file with SUPABASE_URL, SUPABASE_ANON_KEY and DATABASE_URL "
                         "lines; CLI flags and real environment variables win")
    ap.add_argument("--dsn", default=os.environ.get("DATABASE_URL"),
                    help="Postgres connection string (or set DATABASE_URL)")
    ap.add_argument("--exports", default=os.path.join(os.path.dirname(__file__), "..", "exports"),
                    help="folder holding the CSV exports")
    ap.add_argument("--leader", default="Cody",
                    help="player name to mark as organizer and campaign leader")
    ap.add_argument("--story", default=None,
                    help="story JSON file, or a folder of story-*.json files "
                         "(default: <exports>/story-*.json if present)")
    ap.add_argument("--supabase-url", default=os.environ.get("SUPABASE_URL", ""),
                    help="project URL substituted for {{STORAGE}} in story HTML "
                         "(or set SUPABASE_URL)")
    ap.add_argument("--dry-run", action="store_true", help="validate only, no DB writes")
    args = ap.parse_args()

    if args.env_file:
        env = load_env_file(args.env_file)
        args.dsn = args.dsn or env.get("DATABASE_URL")
        args.supabase_url = args.supabase_url or env.get("SUPABASE_URL", "")

    data, skipped, orphans = build_rows(args.exports, args.leader)
    if skipped:
        print(f"skipping {len(skipped)} empty battle page(s): {', '.join(skipped)}")
    if orphans:
        print(f"skipping {len(orphans)} unit(s) with no Order of Battle in Notion "
              f"(re-attach them in the app): {', '.join(orphans)}")
    if not args.dry_run and not args.dsn:
        ap.error("no database: pass --dsn or set DATABASE_URL")
    seed(args.dsn, data, args.dry_run)

    story_paths = []
    if args.story:
        if os.path.isdir(args.story):
            story_paths = sorted(glob.glob(os.path.join(args.story, "story-*.json")))
        else:
            story_paths = [args.story]
    else:
        story_paths = sorted(glob.glob(os.path.join(args.exports, "story-*.json")))
    if story_paths:
        leader_pid = next((p["id"] for p in data["players"]
                           if p["name"].strip().lower() == args.leader.strip().lower()), None)
        print(f"\nstory sections:")
        for sp in story_paths:
            seed_story(args.dsn, load_story(sp), data["campaigns"],
                       args.supabase_url, leader_pid, args.dry_run)


if __name__ == "__main__":
    main()
