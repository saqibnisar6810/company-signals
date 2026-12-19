"""Make a fully mocked test copy of an n8n template: every outside service points at a local stand-in.

Apify -> http://127.0.0.1:8099 (credential apifyTest01), OpenAI chat models -> credential openAiTest01
(its Base URL is the OpenAI mock), Google Sheets and Gmail -> service-account credential gsaTest01
(hosts mapped to google-mock.mjs). Adds a manual start where the schedule feeds, as the n8n CLI needs one.
usage: prep-mocked.py <template.json> <out.json> <workflow-id> [json-overrides-for-the-settings-node]
Set LIVE_APIFY=1 to keep the real Apify URL (for a live run with the apifyTest01 token).
"""
import json, os, sys

src, dst, wid = sys.argv[1:4]
overrides = json.loads(sys.argv[4]) if len(sys.argv) > 4 else {}
SHEET = "https://docs.google.com/spreadsheets/d/1MockSheetIdAbCdEfGhIjKlMnOpQrStUvWxYz0123456/edit"
wf = json.load(open(src))
wf["id"], wf["active"] = wid, False
for n in wf["nodes"]:
    t, p = n["type"], n["parameters"]
    if t == "n8n-nodes-base.httpRequest" and "api.apify.com" in p.get("url", ""):
        if os.environ.get("LIVE_APIFY") != "1":
            p["url"] = p["url"].replace("https://api.apify.com", "http://127.0.0.1:8099")
        n["credentials"] = {"httpHeaderAuth": {"id": "apifyTest01", "name": "Apify token"}}
    elif t == "@n8n/n8n-nodes-langchain.lmChatOpenAi":
        n["credentials"] = {"openAiApi": {"id": "openAiTest01", "name": "OpenAI test"}}
    elif t == "n8n-nodes-base.googleSheets":
        p["authentication"] = "serviceAccount"
        p["documentId"]["value"] = SHEET
        p["sheetName"] = {"__rl": True, "mode": "list", "value": 0, "cachedResultName": "Sheet1"}
        n["credentials"] = {"googleApi": {"id": "gsaTest01", "name": "Google test"}}
    elif t == "n8n-nodes-base.gmail":
        p["authentication"] = "serviceAccount"
        n["credentials"] = {"googleApi": {"id": "gsaTest01", "name": "Google test"}}
settings = [n for n in wf["nodes"] if n["type"] == "n8n-nodes-base.set" and n["name"].lower().endswith("settings")]
assert settings, "template has no settings node"
for a in settings[0]["parameters"]["assignments"]["assignments"]:
    if a["name"] in overrides:
        a["value"] = overrides.pop(a["name"])
assert not overrides, f"unknown settings: {list(overrides)}"
wf["nodes"].append({"parameters": {}, "id": "manual-test", "name": "Test start",
                    "type": "n8n-nodes-base.manualTrigger", "typeVersion": 1, "position": [0, 300]})
sched = next(n["name"] for n in wf["nodes"] if n["type"] == "n8n-nodes-base.scheduleTrigger")
first = wf["connections"][sched]["main"][0][0]["node"]
wf["connections"]["Test start"] = {"main": [[{"node": first, "type": "main", "index": 0}]]}
json.dump([wf], open(dst, "w"))
