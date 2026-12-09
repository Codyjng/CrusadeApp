import sys
sys.stdout.reconfigure(encoding="utf-8")
from pathlib import Path

p = Path(r"C:\Users\komok\Documents\0coding\crusadeApp\CrusadeApp\scripts\_add_jdbob_units.py")
data = p.read_bytes()
repl = [
    ('"Mozrog Skragbad", "Epic Hero"'.encode(), '"Mozrog Skragbad", "HQ"'.encode()),
    ('"Nazdreg", "Epic Hero"'.encode(), '"Nazdreg", "HQ"'.encode()),
    ('"Big Mek in Mega Armour", "Leader"'.encode(), '"Big Mek in Mega Armour", "HQ"'.encode()),
    ('"Warboss", "Leader"'.encode(), '"Warboss", "HQ"'.encode()),
    ('"Deffkoptas", "Mounted"'.encode(), '"Deffkoptas", "Fast Attack"'.encode()),
    ('"Meganobz A", "Infantry"'.encode(), '"Meganobz A", "Elites"'.encode()),
    ('"Meganobz B", "Infantry"'.encode(), '"Meganobz B", "Elites"'.encode()),
    ('"Nobz", "Infantry"'.encode(), '"Nobz", "Elites"'.encode()),
    ('"Tankbustas", "Infantry"'.encode(), '"Tankbustas", "Elites"'.encode()),
    ('"Battlewagon", "Vehicles, Monsters"'.encode(), '"Battlewagon", "Heavy Support"'.encode()),
]
for old, new in repl:
    assert data.count(old) == 1, old
    data = data.replace(old, new)
p.write_bytes(data)
print("OK _roles_mapped")
