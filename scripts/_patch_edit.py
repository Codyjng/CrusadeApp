import io, sys
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
from pathlib import Path

S = Path(r"scripts\_edit_faction.py")
s = S.read_bytes().decode("utf-8")

def splice(old, new):
    global s
    o = old
    n = new
    assert s.count(o) == 1, f"anchor not unique: {old[:60]!r} count={s.count(o)}"
    s = s.replace(o, n)

# 1) normalize to \n for all matching; keep NL for the final write
splice(
'''text = P.read_bytes().decode("utf-8")
crlf = "\\r\\n" in text
NL = "\\r\\n" if crlf else "\\n"

def prep(s):
    return s.replace("\\n", NL) if NL in s or "\\n" in s else s''',
'''raw = P.read_bytes().decode("utf-8")
crlf = "\\r\\n" in raw
NL = "\\r\\n" if crlf else "\\n"
# work in \\n-normalized text (the file has mixed endings); write back with NL
text = raw.replace("\\r\\n", "\\n")

def prep(s):
    return s''')

# 2) E12b split must use \n now
splice(
'''lines = text.split(NL)''',
'''lines = text.split("\\n")''')

# 3) final write converts back to NL
splice(
'''P.write_bytes(text.encode("utf-8"))''',
'''P.write_bytes(text.replace("\\n", NL).encode("utf-8"))''')

S.write_bytes(s.encode("utf-8"))
print("patched OK")
