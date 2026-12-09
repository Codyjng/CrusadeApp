import sys
sys.stdout.reconfigure(encoding="utf-8")
from pathlib import Path

p = Path(r"C:\Users\komok\Documents\0coding\crusadeApp\CrusadeApp\docs\js\views\oob.js")
data = p.read_bytes()
old = b'            closeModal();\r\n            render(document.querySelector(".view"));\r\n'
new = (b'            closeModal();\r\n'
       b'            // go through the router so the page is cleared and re-rendered,\r\n'
       b'            // not appended to (a direct render() call duplicated the force)\r\n'
       b'            window.dispatchEvent(new HashChangeEvent("hashchange"));\r\n')
if old not in data:
    # try LF endings
    old = old.replace(b"\r\n", b"\n")
    new = new.replace(b"\r\n", b"\n")
if old not in data:
    print("NOT FOUND")
    sys.exit(1)
if data.count(old) != 1:
    print("MULTIPLE MATCHES:", data.count(old))
    sys.exit(1)
p.write_bytes(data.replace(old, new))
print("OK _fix_render")
