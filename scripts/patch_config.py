#!/usr/bin/env python3
"""Patch docs/js/config.js with the real Supabase project URL and anon key.

Reads both values from an env file so the secrets never appear in a
terminal, a chat, or a command line. Usage:

    python scripts/patch_config.py --env-file scripts/supabase.env

The env file needs two lines:
    SUPABASE_URL=https://YOUR-PROJECT.supabase.co
    SUPABASE_ANON_KEY=eyJhbGciOi...
"""
import argparse
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
CONFIG = os.path.normpath(os.path.join(HERE, "..", "docs", "js", "config.js"))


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


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--env-file", required=True)
    ap.add_argument("--config", default=CONFIG)
    args = ap.parse_args()

    env = load_env_file(args.env_file)
    url = env.get("SUPABASE_URL", "")
    key = env.get("SUPABASE_ANON_KEY", "")
    if not url or "YOUR-PROJECT" in url:
        sys.exit("env file has no real SUPABASE_URL")
    if not key:
        sys.exit("env file has no SUPABASE_ANON_KEY")

    with open(args.config, encoding="utf-8") as f:
        src = f.read()
    src = re.sub(r'const SUPABASE_URL\s*=\s*"[^"]*";',
                 f'const SUPABASE_URL = "{url}";', src)
    src = re.sub(r'const SUPABASE_ANON_KEY\s*=\s*"[^"]*";',
                 f'const SUPABASE_ANON_KEY = "{key}";', src)
    with open(args.config, "w", encoding="utf-8") as f:
        f.write(src)
    print("config.js updated: SUPABASE_URL and SUPABASE_ANON_KEY set "
          f"({url.count('.')} dots in url). Demo mode is now off.")


if __name__ == "__main__":
    main()
