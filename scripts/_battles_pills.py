import sys
sys.stdout.reconfigure(encoding="utf-8")
from pathlib import Path

BASE = Path(r"C:\Users\komok\Documents\0coding\crusadeApp\CrusadeApp")
CRLF = b"\r\n"

p = BASE / "docs/js/views/oob.js"
data = p.read_bytes()

start = b"  // queue: battles where one of my forces participates but has no result yet"
end = b"  // ---- order of battle ----"
i = data.find(start)
assert i != -1, "start anchor missing"
j = data.find(end, i)
assert j != -1, "end anchor missing"

block = (BASE / "scripts/_battles_pills_block.js").read_bytes().replace(b"\n", CRLF)
if not block.endswith(CRLF):
    block += CRLF

data = data[:i] + block + data[j:]
p.write_bytes(data)
print("OK oob.js queue block replaced")

css = BASE / "docs/css/style.css"
c = css.read_bytes()
old = b".tag-queued { border-color: var(--brass-dim); color: var(--brass-bright); }" + CRLF
assert c.count(old) == 1, "css anchor not unique"
new = old + b".tag-drawn { border-color: var(--muted); color: var(--muted); }" + CRLF \
        + b".tag-lost { border-color: var(--rust, var(--muted)); color: var(--rust, var(--muted)); }" + CRLF
css.write_bytes(c.replace(old, new))
print("OK css tags added")
