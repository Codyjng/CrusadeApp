const acorn = require("acorn");
const fs = require("fs");
const src = fs.readFileSync("docs/js/views/faction.js", "utf8");
try {
  acorn.parse(src, { ecmaVersion: "latest", sourceType: "module" });
  console.log("PARSE OK");
} catch (e) {
  console.log("PARSE ERROR:", e.message);
  console.log("at line", e.loc && e.loc.line, "col", e.loc && e.loc.column, "pos", e.pos);
  if (e.pos != null) {
    const ls = src.lastIndexOf("\n", e.pos - 1) + 1;
    const le = src.indexOf("\n", e.pos);
    console.log("line text:", JSON.stringify(src.slice(ls, le)));
    console.log("around:", JSON.stringify(src.slice(Math.max(0, e.pos - 120), e.pos + 40)));
  }
}
