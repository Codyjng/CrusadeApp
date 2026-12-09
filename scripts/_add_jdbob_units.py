import sys
sys.stdout.reconfigure(encoding="utf-8")
from pathlib import Path
sys.path.insert(0, r"C:\Users\komok\Documents\0coding\crusadeApp\CrusadeApp\scripts")
from apply_sql import load_env_file
import psycopg2, uuid

env = load_env_file(Path(r"C:\Users\komok\Documents\0coding\crusadeApp\CrusadeApp\scripts\supabase.env"))
conn = psycopg2.connect(env["DATABASE_URL"])
cur = conn.cursor()

FORCE = "c567c17f-2567-4962-8539-012348ff44fd"

# avoid double-inserting if this script is ever re-run
cur.execute("select name from units where force_id = %s", (FORCE,))
existing = {r[0].lower() for r in cur.fetchall()}

units = [
    # (name, role, points, is_character, composition, enhancements, notes)
    ("Ghazghkull Thraka", "HQ", 290, True,
     "• 1 Ghazghkull Thraka\n• Adamantine ’Eadbutt\n• Gork’s Klaw\n• Mork’s Roar",
     "", "Warlord"),
    ("Mozrog Skragbad", "HQ", 170, True,
     "• 1 Mozrog Skragbad\n• Gutrippa\n• Thump Gun\n• Big Chompa’s Jaws",
     "", ""),
    ("Nazdreg", "HQ", 165, True,
     "• 1 Nazdreg\n• Moonchewa\n• Kustom Blasta X",
     "", "Attached to Meganobz A"),
    ("Big Mek in Mega Armour", "HQ", 110, True,
     "• 1 Big Mek in Mega Armour\n• Power Klaw\n• Kustom Shoota",
     "Tellyporta Boss (+20 pts)", "Attached to Meganobz B"),
    ("Warboss", "HQ", 100, True,
     "• 1 Warboss\n• Kustom Shoota\n• Power Klaw",
     "", "Attached to Nobz"),
    ("Deffkoptas", "Fast Attack", 170, False,
     "• 4 Deffkoptas, each with Choppa, Spinnin’ Blades, Rokkit Launcha and Slugga\n• 2 Deffkoptas, each with Kustom Mega-blasta",
     "", ""),
    ("Meganobz A", "Elites", 200, False,
     "• 5 Meganobz, each with Twin Killsaws",
     "", "Led by Nazdreg"),
    ("Meganobz B", "Elites", 175, False,
     "• 5 Meganobz, each with Kustom Shoota and Power Klaw",
     "", "Led by Big Mek in Mega Armour"),
    ("Nobz", "Elites", 240, False,
     "• 2 Nobz, each with Kustom Shoota and Kustom Krumpa\n• 2 Nobz, each with Big Skorcha\n• 2 Nobz, each with Paired Krumpas\n• 2 Nobz, each with Big Choppa\n• 2 Nobz, each with Kustom Big Shoota",
     "", "Led by Warboss"),
    ("Tankbustas", "Elites", 160, False,
     "• 5 Tankbustas, each with Gitstikka and Busta Rokkit Launcha\n• 2 Tankbustas, each with Rokkit Pistol\n• 1 Tankbusta with Choppa\n• 1 Tankbusta with Pulsa Rokkit (Once per battle, per unit)",
     "", ""),
    ("Trukk", "Dedicated Transport", 60, False,
     "• 1 Trukk\n• Grabbin’ Klaw\n• Dual Big Shoota\n• Spiked Ram",
     "", ""),
    ("Battlewagon", "Heavy Support", 160, False,
     "• 1 Battlewagon\n• Crushin’ Bulk\n• Grabbin’ Klaw\n• 4 Big Shootas\n• Wreckin’ Ball",
     "", ""),
]

added = 0
for name, role, pts, char, comp, enh, notes in units:
    if name.lower() in existing:
        print("skip (already there):", name)
        continue
    cur.execute("""
        insert into units (id, force_id, name, battlefield_role, points, is_active,
                           is_titanic, is_character, is_destroyed, xp, battles_played,
                           battles_survived, units_destroyed_total, tyrannic_war_vet_tally,
                           enhancements, unit_composition, notes)
        values (%s, %s, %s, %s, %s, true, false, %s, false, 0, 0, 0, 0, 0, %s, %s, %s)
    """, (str(uuid.uuid4()), FORCE, name, role, pts, char, enh, comp, notes))
    added += 1
    print("added:", name, f"({pts} pts)")

conn.commit()
cur.execute("select coalesce(sum(points),0) from units where force_id = %s", (FORCE,))
print("force total points now:", cur.fetchone()[0])
conn.close()
