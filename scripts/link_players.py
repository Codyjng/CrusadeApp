# Link Supabase auth accounts to their seeded players rows.
#
# The app used to auto-create a players row on first sign-in, so some
# accounts ended up with a duplicate row next to the seeded one. This script:
#   1. reports every auth account and how it would be linked
#      (contact email match first, then name = email local part)
#   2. asks before changing anything
#   3. links the seeded row by setting supabase_user_id
#   4. deletes the account's leftover auto-created duplicate, but only if
#      nothing in the database still references it
#
# Run once from the repo root:
#   python scripts/link_players.py            # report only
#   python scripts/link_players.py --apply    # report, confirm, then apply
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


def get_dsn():
    dsn = os.environ.get("DATABASE_URL")
    if not dsn and os.path.exists(os.path.join(HERE, "supabase.env")):
        dsn = load_env_file(os.path.join(HERE, "supabase.env")).get("DATABASE_URL")
    if not dsn:
        sys.exit("No DATABASE_URL: set it or add it to scripts/supabase.env")
    return dsn


def player_references(cur):
    """Every (table, column) with a foreign key to players(id)."""
    cur.execute(
        """
        select c.conrelid::regclass::text as tbl, a.attname as col
        from pg_constraint c
        cross join lateral unnest(c.conkey) with ordinality as ck(attnum, ord)
        cross join lateral unnest(c.confkey) with ordinality as fk(attnum, ord)
        join pg_attribute a on a.attrelid = c.conrelid and a.attnum = ck.attnum
        where c.confrelid = 'players'::regclass and c.contype = 'f' and ck.ord = fk.ord
        """
    )
    return cur.fetchall()


def reference_count(cur, refs, player_id):
    """How many rows anywhere still point at this player row."""
    total = 0
    for tbl, col in refs:
        cur.execute(f'select count(*) from "{tbl}" where "{col}" = %s', (player_id,))
        total += cur.fetchone()[0]
    return total


def main():
    apply = "--apply" in sys.argv
    conn = psycopg2.connect(get_dsn())
    cur = conn.cursor()

    cur.execute("select id, email from auth.users order by email")
    users = cur.fetchall()
    cur.execute("select id, name, contact, supabase_user_id from players order by name")
    players = cur.fetchall()
    refs = player_references(cur)

    by_id = {p[0]: p for p in players}
    linked_ids = {p[3] for p in players if p[3]}
    unlinked = [p for p in players if not p[3]]

    links = []      # (user_email, seeded_player_row)
    ambiguous = []  # (user_email, candidate rows)
    orphans = []    # accounts with no matching seeded row

    for uid, email in users:
        if uid in linked_ids:
            continue  # already has a linked row
        local = (email or "").split("@")[0].strip().lower()
        matches = [
            p for p in unlinked
            if (p[2] or "").strip().lower() == (email or "").strip().lower()
            or (p[1] or "").strip().lower() == local
        ]
        if len(matches) == 1:
            links.append((email, matches[0]))
        elif len(matches) > 1:
            ambiguous.append((email, matches))
        else:
            orphans.append((email, uid))

    # duplicates: an account attached to more than one players row keeps only
    # the row a proposed link targets. An account with a single attached row
    # and no proposed link is left alone (it may simply not be in a crusade
    # yet, so zero references is normal).
    attached_by_user = {}
    for p_id, name, contact, supa_id in players:
        if supa_id:
            attached_by_user.setdefault(supa_id, []).append((p_id, name))
    proposed_row = {uid: p[0] for uid, email in users for e, p in links if e == email}

    dupes = []
    manual = []
    for uid, rows in attached_by_user.items():
        keep = proposed_row.get(uid)
        if len(rows) == 1 and keep is None:
            continue
        for p_id, name in rows:
            if p_id == keep:
                continue
            if keep is not None:
                dupes.append((p_id, name, uid))
            else:
                manual.append((p_id, name, uid))

    print("=== Auth accounts -> players rows ===")
    for uid, email in users:
        cur.execute("select id, name, contact from players where supabase_user_id = %s", (uid,))
        attached = cur.fetchall()
        print(f"\n{email or uid}")
        if attached:
            for a in attached:
                mark = " (will be replaced by the link below)" \
                    if any(email == e and a[0] != p[0] for e, p in links) else ""
                print(f"  linked row: {a[1]!r} contact={a[2]!r}{mark}")
        else:
            print("  no players row yet (the SQL trigger will create one on next sign-up)")

    print("\n=== Proposed links ===")
    if not links and not ambiguous and not orphans:
        print("Nothing to do: every account is already linked.")
    for email, p in links:
        print(f"  {email}  ->  player '{p[1]}' (contact={p[2]!r})")
    for email, matches in ambiguous:
        names = ", ".join(repr(m[1]) for m in matches)
        print(f"  AMBIGUOUS, skipping: {email} matches {names} - link manually in SQL")
    for email, uid in orphans:
        print(f"  {email}  ->  no seeded row matches; a row was/will be auto-created")

    print("\n=== Duplicate rows that can be deleted ===")
    if not dupes and not manual:
        print("None.")
    for p_id, name, supa_id in dupes:
        n = reference_count(cur, refs, p_id)
        state = "SAFE to delete (nothing references it)" if n == 0 \
            else f"IN USE ({n} reference(s)) - will be kept"
        print(f"  player '{name}' ({p_id}) on account {supa_id}: {state}")
    for p_id, name, supa_id in manual:
        print(f"  player '{name}' ({p_id}) on account {supa_id}: "
              f"multiple rows, no link proposed - clean up manually if needed")

    if not apply:
        print("\nDry run only. Re-run with --apply to make these changes.")
        return

    print()
    ok = input("Apply the proposed links and safe deletions? (y/N) ").strip().lower()
    if ok != "y":
        print("Cancelled, nothing changed.")
        return

    for email, p in links:
        uid = next(u[0] for u in users if u[1] == email)
        cur.execute(
            "update players set supabase_user_id = %s where id = %s and supabase_user_id is null",
            (uid, p[0]),
        )
        print(f"linked {email} -> '{p[1]}'")

    for p_id, name, supa_id in dupes:
        if reference_count(cur, refs, p_id) == 0:
            cur.execute("delete from players where id = %s", (p_id,))
            print(f"deleted duplicate row '{name}'")

    conn.commit()
    cur.close()
    conn.close()
    print("Done.")


if __name__ == "__main__":
    main()
