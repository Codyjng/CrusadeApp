"""One-off check: Jack's account, player rows and crusade membership."""
from pathlib import Path

import psycopg2

ROOT = Path(__file__).resolve().parent.parent


def load_env_file(path: Path) -> dict:
    env = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        env[key.strip()] = value.strip().strip('"').strip("'")
    return env


env = load_env_file(ROOT / "scripts" / "supabase.env")
with psycopg2.connect(env["DATABASE_URL"]) as conn:
    with conn.cursor() as cur:
        cur.execute("""select id, email from auth.users
                       where email = 'jdbobiek@gmail.com'""")
        user = cur.fetchone()
        print("auth account:", user)
        if not user:
            raise SystemExit("no account found")
        cur.execute("""select id, name, contact, supabase_user_id
                       from players
                       where supabase_user_id = %s
                          or lower(contact) = 'jdbobiek@gmail.com'
                          or lower(name) = 'jdbobiek'""", (user[0],))
        rows = cur.fetchall()
        print("player rows:")
        for r in rows:
            print("  ", r)
        for r in rows:
            cur.execute("""select cm.campaign_id, c.name, cm.role
                           from campaign_members cm
                           join campaigns c on c.id = cm.campaign_id
                           where cm.player_id = %s""", (r[0],))
            mem = cur.fetchall()
            print(f"  row {r[0]} memberships:", mem or "none")
