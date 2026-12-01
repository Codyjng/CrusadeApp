# One-off repair: agendas seeded under the Notion "None" faction are
# crusade-wide, so their faction_id must be null for every force to see
# them in the battle agenda picker.
#
# Run once from the repo root:
#   python scripts/fix_none_faction_agendas.py
import os
import sys

import psycopg2

HERE = os.path.dirname(os.path.abspath(__file__))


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
    env_path = os.path.join(HERE, "supabase.env")
    dsn = os.environ.get("DATABASE_URL")
    if not dsn and os.path.exists(env_path):
        dsn = load_env_file(env_path).get("DATABASE_URL")
    if not dsn:
        sys.exit("No DATABASE_URL: set it or add it to scripts/supabase.env")

    conn = psycopg2.connect(dsn)
    cur = conn.cursor()
    cur.execute("select id from factions where lower(trim(name)) = 'none'")
    ids = [r[0] for r in cur.fetchall()]
    if not ids:
        print("No faction named 'None' found; nothing to do.")
        return
    cur.execute("select count(*) from forces where faction_id = any(%s::uuid[])", (ids,))
    forces = cur.fetchone()[0]
    cur.execute("select count(*) from agendas where faction_id = any(%s::uuid[])", (ids,))
    agendas = cur.fetchone()[0]
    print(f"'None' faction(s): {len(ids)} | forces using it: {forces} | agendas under it: {agendas}")
    cur.execute("update agendas set faction_id = null where faction_id = any(%s::uuid[])", (ids,))
    conn.commit()
    print(f"Moved {cur.rowcount} agenda(s) to faction_id = null (crusade-wide).")
    cur.close()
    conn.close()


if __name__ == "__main__":
    main()
