# company-signals

A small suite of Apify tools that turn official public data into company signals:
who is hiring, who raised money, who won government contracts. One shared record
shape, so users can merge them.

| Folder | What it is | Status |
|---|---|---|
| `packages/core` | Shared record schema, HTTP client with retries, only-new memory, contact-detail removal | done, tested |
| `actors/hiring-signals` | Greenhouse, Lever and Ashby job postings and company summaries | done, tested on saved data |
| `actors/funding-signals` | SEC Form D filings | week 3 |
| `actors/contract-winners` | USAspending federal awards | week 4 |
| `tools/store-scan` | Weekly Apify Store competitor table | done |
| `tools/health` | Daily test runs of each published tool | done |
| `tools/deploy` | Bundles each tool into `.deploy/<name>` for `apify push` | done |

## Commands

```bash
pnpm install
pnpm run typecheck
pnpm test
pnpm run stage            # bundle every tool into .deploy/
pnpm run store-scan       # needs network access to api.apify.com
APIFY_TOKEN=... APIFY_USERNAME=... pnpm run health
```

## GitHub setup

- Secret `APIFY_TOKEN`: an Apify API token. Never commit it or paste it in chat.
- Variable `APIFY_USERNAME`: the Apify account's username.
- Workflows: `ci` on every push, `deploy` on main, `health` daily 06:00 PKT, `store-scan` Mondays.

Publishing a tool in the Store, setting its price and accepting Apify's publishing terms are done by hand in the Apify Console. See `docs/pricing.md`.
