"""Read `n8n execute --rawOutput` output and check every node ran and the last one has rows."""
import json, sys

path, expect_cols = sys.argv[1], sys.argv[2].split(",")
s = open(path).read()
dec, i, d = json.JSONDecoder(), s.find("{"), None
while i >= 0:
    try:
        d, _ = dec.raw_decode(s[i:]); break
    except ValueError:
        i = s.find("{", i + 1)
assert d, "no execution output"
res = d["data"]["resultData"]
assert not res.get("error"), res.get("error")
last_rows = []
for node, runs in res["runData"].items():
    r = runs[0]
    rows = (r.get("data") or {}).get("main", [[]])[0]
    print(f"{node}: {r.get('executionStatus')}, {len(rows)} items")
    assert r.get("executionStatus") == "success", r.get("error")
    if node == "Shape rows for the sheet":
        last_rows = [x["json"] for x in rows]
assert last_rows, "no rows reached the sheet step"
for row in last_rows:
    missing = [c for c in expect_cols if c not in row]
    assert not missing, f"missing columns {missing}"
    assert row["url"].startswith("https://"), row
print("sample row:", json.dumps(last_rows[0])[:400])
