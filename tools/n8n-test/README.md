# n8n template tests

- `prep.py` makes a runnable copy of a template (manual start, test credential, small settings, Sheets step removed).
- `check.py` checks `n8n execute --rawOutput` output.
- `.github/workflows/n8n-templates.yml` runs both templates in the latest n8n against the live tools (manual).
- `gsheets-mock.mjs` is a small in-memory Google Sheets API used locally to exercise the Sheets step without a Google account: map `sheets.googleapis.com` and `oauth2.googleapis.com` to 127.0.0.1 in /etc/hosts, serve a cert for both names, set `NODE_EXTRA_CA_CERTS`, and use a Google service-account credential with any RSA key. Checked on 2026-12-18 with n8n 2.50.15: an empty sheet gets its header row on the first run, and a second run with the same jobs updates rows in place (no duplicates).
