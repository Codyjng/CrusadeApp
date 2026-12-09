import sys, re
sys.stdout.reconfigure(encoding="utf-8")
lines = open("docs/js/views/faction.js", "r", encoding="utf-8").read().split("\n")

depth = 0
# rough tokenizer: strips strings, template literals, comments, regex-ish
def strip_line(s):
    out = []
    i = 0
    n = len(s)
    while i < n:
        c = s[i]
        if c in "\"'`":
            q = c
            i += 1
            while i < n:
                if s[i] == "\\":
                    i += 2
                    continue
                if s[i] == q:
                    i += 1
                    break
                i += 1
            out.append(" ")
        elif c == "/" and i + 1 < n and s[i+1] == "/":
            break
        else:
            out.append(c)
            i += 1
    return "".join(out)

for ln, raw in enumerate(lines, 1):
    s = strip_line(raw)
    d0 = depth
    depth += s.count("(") - s.count(")")
    if ln <= 320 and (s.count("(") or s.count(")")):
        pass
    if depth < 0:
        print(f"NEGATIVE depth at line {ln}: {raw.strip()[:80]}")
        break
    if ln in (110, 187, 240, 260, 263, 264, 274, 288, 292, 305, 306, 307):
        print(f"line {ln}: depth {d0} -> {depth}  | {raw.strip()[:70]}")
