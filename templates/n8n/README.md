# n8n templates

Two ready-to-import n8n workflows. Each one runs daily, calls the tool through Apify's API and appends new rows to a Google Sheet.

| File | Tool | What it does |
|---|---|---|
| `jobs-feed-daily-to-sheets.json` | [Career Site Jobs Feed](https://apify.com/company-signals/career-site-jobs-feed) | New jobs matching your titles and locations, from Greenhouse, Lever and Ashby career sites |
| `hiring-signals-watchlist-to-sheets.json` | [Hiring Signals](https://apify.com/company-signals/hiring-signals) | New openings at a list of companies you watch |

## Use one

1. In n8n: **Workflows > Import from File** (or paste the JSON onto the canvas).
2. Follow the numbered notes: edit the settings node, add a Header Auth credential (`Authorization: Bearer <Apify token>`), pick your sheet.
3. Run it once by hand, then turn the workflow on.

They use only core n8n nodes (Schedule, Edit Fields, HTTP Request, Google Sheets), so they work on n8n Cloud and self-hosted without community nodes. Rows are matched on the job link, so a job is never added twice.

## Testing

`.github/workflows/n8n-templates.yml` (run by hand) installs the latest n8n, imports both templates and runs them against the live tools with a few records each. The Google Sheets step is left out of that run because it needs a Google sign-in.

## Submitting to the n8n template gallery

Submissions go through an n8n creator account at https://n8n.io/creators. The workflow JSON, title and the sticky-note text are ready; the submission and its terms are the account owner's.
