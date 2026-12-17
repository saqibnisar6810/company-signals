"""Make a runnable test copy of an n8n template.

Keeps the template's own nodes and request, adds a manual start (the n8n CLI needs one),
drops the Google Sheets step (it needs a Google sign-in), points the Apify node at a test
credential and applies small overrides to its settings node so a live run stays tiny.
usage: prep.py <template.json> <out.json> <workflow-id> [base-url] [json-overrides]
"""
import json, sys

src, dst, wid = sys.argv[1:4]
base = sys.argv[4] if len(sys.argv) > 4 else ""
overrides = json.loads(sys.argv[5]) if len(sys.argv) > 5 else {}

wf = json.load(open(src))
wf["id"], wf["active"] = wid, False
http = None
for n in wf["nodes"]:
    if n["type"] == "n8n-nodes-base.httpRequest":
        http = n["name"]
        if base:
            n["parameters"]["url"] = n["parameters"]["url"].replace("https://api.apify.com", base)
        n["credentials"] = {"httpHeaderAuth": {"id": "apifyTest01", "name": "Apify token"}}
assert http, "template has no HTTP Request node"
settings = [n for n in wf["nodes"] if n["type"] == "n8n-nodes-base.set" and n["name"].endswith("settings")]
assert settings, "template has no settings node"
for a in settings[0]["parameters"]["assignments"]["assignments"]:
    if a["name"] in overrides:
        a["value"] = overrides.pop(a["name"])
assert not overrides, f"unknown settings: {list(overrides)}"
sheets = [n["name"] for n in wf["nodes"] if n["type"] == "n8n-nodes-base.googleSheets"]
wf["nodes"] = [n for n in wf["nodes"] if n["name"] not in sheets]
for k in list(wf["connections"]):
    wf["connections"][k]["main"] = [[c for c in out if c["node"] not in sheets] for out in wf["connections"][k]["main"]]
wf["nodes"].append({"parameters": {}, "id": "manual-test", "name": "Test start",
                    "type": "n8n-nodes-base.manualTrigger", "typeVersion": 1, "position": [0, 300]})
# start where the schedule would: at the node the schedule feeds
sched = next(n["name"] for n in wf["nodes"] if n["type"] == "n8n-nodes-base.scheduleTrigger")
first = wf["connections"][sched]["main"][0][0]["node"]
wf["connections"]["Test start"] = {"main": [[{"node": first, "type": "main", "index": 0}]]}
json.dump([wf], open(dst, "w"))
