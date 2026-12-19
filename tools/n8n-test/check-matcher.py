"""Check an AI job matcher run against the stand-in services: every job scored, logged and the good ones emailed.
usage: check-matcher.py <rawOutput file> <google-mock dir> <minScore>"""
import email, json, sys

path, gdir, min_score = sys.argv[1], sys.argv[2], int(sys.argv[3])
s = open(path).read(); dec, i, d = json.JSONDecoder(), s.find("{"), None
while i >= 0:
    try:
        d, _ = dec.raw_decode(s[i:]); break
    except ValueError:
        i = s.find("{", i + 1)
assert d, "no execution output"
res = d["data"]["resultData"]; assert not res.get("error"), res.get("error")
for node, runs in res["runData"].items():
    print(f"{node}: {runs[0].get('executionStatus')}, {[len(o or []) for o in (runs[0].get('data') or {}).get('main', [[]])]}")
    assert runs[0].get("executionStatus") == "success", runs[0].get("error")
rows = [x["json"] for x in res["runData"]["Shape rows for the sheet"][0]["data"]["main"][0]]
assert rows, "no jobs reached the scoring step"
for r in rows:
    assert 1 <= r["score"] <= 10 and r["reason"] and r["url"].startswith("https://") and r["title"], r
sheet = json.load(open(gdir + "/sheet.json"))["values"]
assert sheet[0][:2] == ["score", "title"], sheet[0]
assert {r["url"] for r in rows} <= {row[sheet[0].index("url")] for row in sheet[1:]}, "jobs missing from the sheet"
good = [r for r in rows if r["score"] >= min_score]
mails = [json.loads(l) for l in open(gdir + "/mail.jsonl")] if good else []
if good:
    m = email.message_from_string(mails[-1]["raw"])
    html = next(p.get_payload(decode=True).decode() for p in m.walk() if p.get_content_type() == "text/html")
    assert all(r["url"] in html for r in good), "a good match is missing from the email"
    print("email:", m["Subject"], "to", m["To"])
print(f"{len(rows)} jobs scored, {len(good)} at or above {min_score}; sample:", json.dumps(rows[0])[:300])
