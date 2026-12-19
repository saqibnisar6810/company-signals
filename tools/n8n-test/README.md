# n8n template tests

- `prep.py` makes a runnable copy of a simple template (manual start, test credential, small settings, Sheets step removed).
- `prep-mocked.py` makes a copy where every outside service points at a local stand-in (Apify too, unless `LIVE_APIFY=1`).
- `check.py` checks `n8n execute --rawOutput` output for the simple templates; `check-matcher.py` checks an AI job matcher run, including the sheet and the email it sent.
- `google-mock.mjs` is a small in-memory Google Sheets API, Gmail send endpoint and token endpoint. Map `sheets.googleapis.com`, `gmail.googleapis.com`, `www.googleapis.com` and `oauth2.googleapis.com` to 127.0.0.1 in /etc/hosts, serve a cert for those names, set `NODE_EXTRA_CA_CERTS`, and use a Google service-account credential with any RSA key. Remove proxy variables (`HTTPS_PROXY` and the like) from n8n's environment, or requests skip /etc/hosts.
- `openai-mock.mjs` is an OpenAI-compatible chat endpoint (point an OpenAI credential's Base URL at `http://127.0.0.1:8098/v1`). It scores jobs from their title so tests are repeatable.
- `.github/workflows/n8n-templates.yml` runs the templates in the latest n8n against the live tools (manual).

Checked on 2026-12-19 with n8n 2.50.15 and the stand-ins: the AI job matcher scored 5 sample jobs, wrote them with a header row, emailed the 3 that scored 7 or more (best first), updated rows in place on a rerun, sent nothing with a cut-off of 9, and stopped after the Apify step when there were no new jobs.
