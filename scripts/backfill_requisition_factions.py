"""Backfill requisitions.faction_id for the existing "Faction" type rows.

Maps each requisition to its faction by name (verified against the row's
description text). COMMIT EVERYTHING stays unassigned: its text names no
faction, so the leader can set it in the UI.

Run: python scripts/backfill_requisition_factions.py
"""
from pathlib import Path

from apply_sql import load_env_file
import psycopg2

MAP = {
    "Astra Militarum": [
        "ABOVE AND BEYOND THE CALL OF DUTY",
        "DECORATED OFFICER",
        "LAST-MINUTE TRANSFER",
        "UPLIFTING PRIMERS",
    ],
    "Tyranids": [
        "ADAPTED PHYSIOLOGY",
        "AN INTELLECT VAST AND COLD",
        "GUARD AND CONSUME",
        "INFESTATION",
        "RESPAWN WARRIOR ORGANISMS",
        "SYNAPTIC BIOREGENESIS",
        "VANGUARD ADAPTATION",
    ],
    "Adeptus Custodes": [
        "ARTEFACTS OF THE VAULTS",
        "EARNING OF A NAME",
        "PROVEN METTLE",
        "SUPERHUMAN FOCUS",
    ],
    "Necrons": [
        "CUNNING ADVISORS",
        "POWER RESERVES REALLOCATED",
        "THE SLOW DECAY OF THE SELF",
        "VIRAL VECTORS",
    ],
    "T'au Empire": [
        "PROTOTYPE SYSTEM",
        "SET UP SUPPLY LINES (Core World)",
        "SET UP SUPPLY LINES (Not Core World)",
        "SHOW OF FORCE",
        "SHOW OF FORCE (2)",
        "SHOW OF FORCE (3)",
        "TOTEMIC INFUSIONS",
    ],
}


def norm(name: str) -> str:
    return name.replace("\u2019", "'").strip().lower()


def main() -> None:
    env = load_env_file(Path("scripts/supabase.env"))
    conn = psycopg2.connect(env["DATABASE_URL"])
    cur = conn.cursor()
    cur.execute("select id, name from factions")
    by_norm = {norm(n): i for i, n in cur.fetchall()}
    cur.execute("select id, name from requisitions")
    reqs = {n: i for i, n in cur.fetchall()}
    done = 0
    for faction_name, names in MAP.items():
        fid = by_norm.get(norm(faction_name))
        if not fid:
            print(f"!! faction not found: {faction_name}")
            continue
        for req_name in names:
            rid = reqs.get(req_name)
            if not rid:
                print(f"!! requisition not found: {req_name}")
                continue
            cur.execute(
                "update requisitions set faction_id = %s where id = %s",
                (fid, rid),
            )
            done += cur.rowcount
    conn.commit()
    cur.execute(
        "select count(*) from requisitions where type = 'Faction' and faction_id is null"
    )
    print(f"updated {done} rows; unassigned Faction rows left: {cur.fetchone()[0]}")
    conn.close()


if __name__ == "__main__":
    main()
