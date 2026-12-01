"""Run a .sql file against the Supabase database.

Usage: python scripts/apply_sql.py <file.sql>

Reads DATABASE_URL from scripts/supabase.env; the URL is never printed.
"""
import sys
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


def main() -> None:
    if len(sys.argv) != 2:
        print("usage: python scripts/apply_sql.py <file.sql>")
        sys.exit(1)
    sql_path = ROOT / sys.argv[1]
    if not sql_path.exists():
        print(f"not found: {sql_path}")
        sys.exit(1)
    env = load_env_file(ROOT / "scripts" / "supabase.env")
    url = env.get("DATABASE_URL")
    if not url:
        print("DATABASE_URL missing from scripts/supabase.env")
        sys.exit(1)
    sql = sql_path.read_text(encoding="utf-8")
    with psycopg2.connect(url) as conn:
        with conn.cursor() as cur:
            cur.execute(sql)
    print(f"applied {sql_path.name} OK")


if __name__ == "__main__":
    main()
