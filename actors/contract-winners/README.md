# US Federal Contract Winners (USAspending)

See which companies just won US federal contracts. This tool reads the official USAspending.gov API and returns each new contract award with the winner, the amount, the agency, industry codes and where the work happens.

Use it to find sales leads among companies that just got government money, to track competitors' wins, or to map who wins work in your industry.

## What you get

- **One row per new award:** winner, amount in USD, award type, agency and sub-agency, NAICS and PSC codes with names, a short description, start and end dates, the winner's city and state, the place of work, and a link to the award on USAspending.
- **Filters:** industry (NAICS), keywords, agency, state where the work happens, minimum and maximum amount, award type.
- **Only new since last run:** schedule it daily and get just the awards you have not seen, ready for Google Sheets, Slack, email or n8n.
- **Company data only:** awards to sole traders who trade under their own name are left out, and street addresses are not returned.

## Input

| Field | What it does |
|---|---|
| Awarded in the last (days) | New awards first signed in the last N days (1 to 365). |
| Industry (NAICS codes) | 2 to 6 digit codes; a short code includes everything under it, e.g. `5415` for IT services. |
| Keywords | Words found in the award, e.g. `cybersecurity`. |
| Awarding agencies | Full agency names, e.g. `Department of Veterans Affairs`. |
| Place of work (states) | 2-letter codes, e.g. `TX`, `VA`. |
| Minimum / maximum amount | In USD. 0 means no limit. |
| Award types | Definitive contracts, purchase orders, delivery or task orders, BPA calls. |
| Maximum results | Newest first, up to 5,000 per run. |
| Only new since last run | Return only awards not returned before for the same state key. |
| State key | Name for the watchlist, so two schedules keep separate memory. |

Example: IT contracts over $250,000 in Virginia and Maryland from the last week, new ones only.

```json
{
  "daysBack": 7,
  "naicsCodes": ["5415"],
  "states": ["VA", "MD"],
  "minAmount": 250000,
  "onlyNew": true,
  "stateKey": "it-va-md"
}
```

## Sample output

```json
{
  "signalType": "contract",
  "company": { "name": "MINBURN TECHNOLOGY GROUP, LLC", "domain": null, "sourceCompanyId": "uei:JCBMLGPE6Z71", "country": "USA" },
  "title": "MINBURN TECHNOLOGY GROUP, LLC won $1.2M from Department of State",
  "url": "https://www.usaspending.gov/award/CONT_AWD_19AQMM24F0570_1900_NNG15SD34B_8000",
  "eventDate": "2026-12-14T00:00:00.000Z",
  "isNew": true,
  "details": {
    "amountUsd": 1215000.5,
    "awardType": "DELIVERY ORDER",
    "awardingAgency": "Department of State",
    "naicsCode": "541512",
    "naicsDescription": "Computer Systems Design Services",
    "workState": "VA"
  }
}
```

Every tool in this suite (Hiring Signals, Contract Winners and more) returns this same record shape, so you can merge them into one sheet.

## Pricing

Pay per result: **$2 per 1,000 contract awards** ($0.002 each). A daily run that finds 30 new awards in your niche costs about 6 cents, plus a small Apify platform fee for the run time.

## Send results to Sheets, Slack or n8n

- **Google Sheets:** schedule a daily run with "Only new since last run" on, then use Apify's Google Sheets integration to append each run's dataset.
- **Slack:** add the Slack integration on the schedule, or call the tool from n8n and post each new award's title and link.
- **Webhook:** add a webhook on "run succeeded" and fetch `.../datasets/{defaultDatasetId}/items?view=awards`.
- **n8n:** use the official Apify node: "Run an Actor and get dataset items", then filter or post as you like.

## Data source

- USAspending.gov, run by the US Department of the Treasury. Federal spending data is public. This tool calls the public API politely and caches nothing between runs except the ids it has already sent you (only-new mode).
- Defense Department awards can appear in USAspending up to 90 days after they are signed, so a short window shows mostly civilian awards.
- The award amount is the total obligated on the award so far, as USAspending reports it.

## What this tool does not collect

No personal names, emails or phone numbers. Awards that USAspending files under sole proprietors trading under a person's name are dropped, and the winner's street address is not returned (city, state and ZIP only).

## FAQ

**Why do some winners have no website domain?** USAspending does not publish one. Use the UEI to match companies in SAM.gov or your CRM.

**Can I get older awards?** Yes, up to 365 days back. For bulk history, USAspending offers free download files.

**Something broke or a field is wrong?** Open an issue on the tool's Issues tab and it gets fixed, usually within a few days.
