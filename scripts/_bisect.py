import sys
sys.stdout.reconfigure(encoding="utf-8")
lines = open("docs/js/views/faction.js", "rb").read().split(b"\n")
for i in range(276, 294):
    print(f"{i+1}: {lines[i]!r}")
