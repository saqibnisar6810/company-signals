# n8n templates

Two ready-to-import n8n workflows. Each one runs daily, calls the tool through Apify's API and appends new rows to a Google Sheet.

| File | Tool | What it does |
|---|---|---|
| `jobs-feed-daily-to-sheets.json` | [Career Site Jobs Feed](https://apify.com/company-signals/career-site-jobs-feed) | New jobs matching your titles and locations, from Greenhouse, Lever and Ashby career sites |
| `hiring-signals-watchlist-to-sheets.json` | [Hiring Signals](https://apify.com/company-signals/hiring-signals) | New openings at a list of companies you watch |

## Use one

1. In n8n: **Workflows > Import from File** (or paste the JSON onto the canvas).
2. Follow the yellow Setup note: edit the search, add a Header Auth credential (`Authorization: Bearer <Apify token>`), pick your sheet.
3. Run it once by hand, then turn the workflow on.

They use only core n8n nodes (Schedule, HTTP Request, Edit Fields, Google Sheets), so they work on n8n Cloud and self-hosted without community nodes.

## Submitting to the n8n template gallery

Submissions go through an n8n creator account at https://n8n.io/creators. The workflow JSON, title and the sticky-note text are ready; the submission and its terms are the account owner's.
