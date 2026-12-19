# n8n templates

Ready-to-import n8n workflows for the Company Signals tools on Apify.

| File | Tool | What it does |
|---|---|---|
| `jobs-feed-ai-job-matcher.json` | [Career Site Jobs Feed](https://apify.com/company-signals/career-site-jobs-feed) | Daily new jobs from Greenhouse, Lever and Ashby career sites, scored 1 to 10 against your profile by an AI model, logged to Google Sheets, with the best ones emailed through Gmail |
| `jobs-feed-daily-to-sheets.json` | Career Site Jobs Feed | Daily new jobs matching your titles and locations, added to a Google Sheet (simple version; n8n's gallery declined it on 2026-12-18 as too basic) |
| `hiring-signals-watchlist-to-sheets.json` | [Hiring Signals](https://apify.com/company-signals/hiring-signals) | New openings at a list of companies you watch, added to a Google Sheet |

## Use one

1. In n8n: **Workflows > Import from File** (or paste the JSON onto the canvas).
2. Follow the numbered notes: edit the settings node, add a Header Auth credential (`Authorization: Bearer <Apify token>`), connect the other services and pick your sheet.
3. Run it once by hand, then turn the workflow on.

They use built-in n8n nodes only (no community nodes), so they work on n8n Cloud and self-hosted. Rows are matched on the job link, so a job is never added twice, and the tools only return jobs they haven't returned before for the same `stateKey`.

The AI job matcher uses the OpenAI chat model node by default; any chat model node can replace it. `maxResults` caps both the Apify cost and the number of AI calls per run.

## Testing

`.github/workflows/n8n-templates.yml` (run by hand) installs the latest n8n, imports the templates and runs them against the live tools with a few records each. The AI job matcher run uses local stand-ins for OpenAI, Google Sheets and Gmail (see `tools/n8n-test`), so it needs no keys or accounts.

## Submitting to the n8n template gallery

Submissions go through an n8n creator account at https://creators.n8n.io. New creators have one template in review at a time. The submission and its terms are the account owner's.
