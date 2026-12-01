# Scope the agenda and battle honor catalogs so the pickers only offer what
# actually applies:
#   - agendas get crusade_type from their Notion type column
#     ("Campaign - Tyrannic Wars" -> tyrannic_war, etc.)
#   - battle honors get faction_id (category "Faction", resolved from the
#     Notion export) and crusade_type (category "Tyrannic Wars")
#     ("General" stays unscoped: everyone sees it)
#
# Run once from the repo root (needs exports/battle_honors.csv and
# exports/factions.csv for the faction resolution):
#   python scripts/scope_catalogs.py
import csv
import os
import sys
import uuid

import psycopg2
from psycopg2.extras import register_uuid

register_uuid()

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
NAMESPACE = uuid.UUID("d0a0c1ea-5e3d-4b6f-9f2a-4d0e5a1b2c3d")

# Notion agenda type -> campaigns.scoring_type value
AGENDA_TYPES = {
    "Campaign - Tyrannic Wars": "tyrannic_war",
    "Campaign - Pariah Nexus": "pariah_nexus",
    "Campaign - Nachmund Gauntlet": "nachmund_gauntlet",
    "Campaign - Armageddon": "armageddon",
}


def load_env_file(path):
    env = {}
    with open(path, encoding="utf-8-sig") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            env[k.strip()] = v.strip().strip('"').strip("'")
    return env


def get_dsn():
    dsn = os.environ.get("DATABASE_URL")
    if not dsn and os.path.exists(os.path.join(HERE, "supabase.env")):
        dsn = load_env_file(os.path.join(HERE, "supabase.env")).get("DATABASE_URL")
    if not dsn:
        sys.exit("No DATABASE_URL: set it or add it to scripts/supabase.env")
    return dsn


def norm(pid):
    return (pid or "").replace("-", "").strip()


def uid(pid):
    pid = norm(pid)
    return uuid.uuid5(NAMESPACE, pid) if pid else None


def first_id(s):
    """First page id from a ';'- or ','-separated relation list."""
    for part in (s or "").replace(";", ",").split(","):
        part = part.strip()
        if part:
            return part
    return None


def main():
    conn = psycopg2.connect(get_dsn())
    cur = conn.cursor()

    # ---- columns -------------------------------------------------------
    cur.execute("""
        alter table agendas add column if not exists crusade_type text;
        alter table battle_honors add column if not exists faction_id uuid references factions(id);
        alter table battle_honors add column if not exists crusade_type text;
    """)
    conn.commit()

    # ---- agendas: crusade_type from the type column ---------------------
    for notion_type, crusade_type in AGENDA_TYPES.items():
        cur.execute("update agendas set crusade_type = %s where type = %s",
                    (crusade_type, notion_type))
        print(f"agendas: {cur.rowcount} -> {crusade_type} ({notion_type})")
    cur.execute("update agendas set crusade_type = null where type is null or type = 'Faction-specific'")
    print(f"agendas: {cur.rowcount} -> unscoped (faction-specific)")
    cur.execute("""select crusade_type, count(*) from agendas
                   where faction_id is null group by crusade_type order by crusade_type""")
    print("  agenda rows with no faction, by crusade_type:",
          cur.fetchall())

    # ---- battle honors: faction_id + crusade_type from the export -------
    honors_path = os.path.join(ROOT, "exports", "battle_honors.csv")
    factions_path = os.path.join(ROOT, "exports", "factions.csv")
    if not os.path.exists(honors_path):
        sys.exit("Missing exports/battle_honors.csv - run from the repo root")
    with open(factions_path, encoding="utf-8-sig") as f:
        faction_ids = {uid(r["notion_page_id"]) for r in csv.DictReader(f)}

    counts = {"general": 0, "tyrannic": 0, "faction": 0}
    unresolved = set()
    with open(honors_path, encoding="utf-8-sig") as f:
        for h in csv.DictReader(f):
            hid = uid(h["notion_page_id"])
            if not hid:
                continue
            category = (h.get("category") or "").strip()
            if category == "General":
                cur.execute("""update battle_honors set faction_id = null,
                               crusade_type = null where id = %s""", (hid,))
                counts["general"] += 1
            elif category == "Tyrannic Wars":
                cur.execute("""update battle_honors set faction_id = null,
                               crusade_type = 'tyrannic_war' where id = %s""", (hid,))
                counts["tyrannic"] += 1
            elif category == "Faction":
                fid = uid(first_id(h.get("faction_ids")))
                if fid and fid in faction_ids:
                    cur.execute("""update battle_honors set faction_id = %s,
                                   crusade_type = null where id = %s""", (fid, hid))
                else:
                    unresolved.add(h.get("name", "?"))
                counts["faction"] += 1
    conn.commit()
    print(f"battle_honors: {counts['general']} general, {counts['tyrannic']} tyrannic_war, "
          f"{counts['faction']} faction-scoped")
    if unresolved:
        print("  faction could not be resolved for:", ", ".join(sorted(unresolved)))

    cur.close()
    conn.close()
    print("Done.")


if __name__ == "__main__":
    main()
