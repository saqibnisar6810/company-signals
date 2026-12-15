# Hiring Signals by Company (Greenhouse, Lever, Ashby)

See who is hiring, for which teams, and where. Give this tool a list of companies and it returns their open job postings from public Greenhouse, Lever and Ashby job boards, in one clean format, plus an optional one-row hiring summary per company.

Use it for sales prospecting ("companies hiring their first data engineer"), recruiting market maps, investor deal flow, and competitor tracking.

## What you get

- **Job postings:** company, role, department or team, location, remote or not, pay range when the board shows it, posting date and link.
- **Company summaries:** open roles, roles posted in the last 7 and 30 days, new roles since your last run, top teams, top locations, remote share.
- **Only new since last run:** schedule it daily and get just the postings you have not seen, ready for Google Sheets, Slack, email or n8n.
- **Company data only:** no names, emails or phone numbers. Contact details found in job descriptions are removed.

## Input

| Field | What it does |
|---|---|
| Companies | Job board links like `https://boards.greenhouse.io/gitlab`, `https://jobs.lever.co/palantir`, `https://jobs.ashbyhq.com/ramp`, or `greenhouse:gitlab`, or just a board name like `gitlab` (the tool tries all three boards). |
| Job title keywords | Keep roles whose title contains any of these words. |
| Departments or teams | Keep roles in matching departments or teams. |
| Locations | Keep roles in matching locations, e.g. `London`, `Remote`. |
| Remote only | Keep only roles the board marks as remote. |
| Posted within (days) | Keep roles published in the last N days. |
| What to return | Job postings, company summaries, or both. |
| Only new since last run | Return only postings not returned before for the same state key. |
| State key | Name for the watchlist, so two schedules keep separate memory. |
| Include job description | Adds plain-text descriptions. Larger results. |

Example:

```json
{
  "companies": ["https://boards.greenhouse.io/gitlab", "palantir", "ashby:ramp"],
  "keywords": ["engineer", "data"],
  "postedWithinDays": 14,
  "output": "both",
  "onlyNew": true,
  "stateKey": "fintech-watchlist"
}
```

## Output

Every record uses the same shape as the other tools in this suite (funding and contract signals), so they merge into one sheet.

```json
{
  "recordId": "3f1c2a9e0b7d4c6e8a1b2c3d",
  "signalType": "hiring",
  "company": { "name": "Acme Corp", "domain": "acme.com", "sourceCompanyId": "greenhouse:acme", "country": null },
  "title": "Senior Backend Engineer",
  "url": "https://acme.com/careers/jobs/7001",
  "eventDate": "2026-12-08T14:00:00.000Z",
  "observedAt": "2026-12-14T06:00:00.000Z",
  "isNew": true,
  "source": { "name": "Greenhouse Job Board API", "url": "https://developers.greenhouse.io/job-board.html" },
  "details": {
    "recordKind": "posting",
    "ats": "greenhouse",
    "department": "Engineering",
    "location": "Remote, US",
    "allLocations": ["Remote, US"],
    "remote": true,
    "employmentType": null,
    "compensation": "$170,000 - $210,000",
    "description": null
  }
}
```

`company.domain` is filled when the board links to the company's own site (common on Greenhouse). Lever and Ashby boards do not say the domain.

A run report with companies not found, invalid inputs and errors is saved as `RUN_REPORT` in the run's key-value store.

## Pricing

Pay per result:

- **$2.00 per 1,000 job postings**
- **$3.00 per 1,000 company summaries**

You set a maximum spend per run in Apify and the tool stops cleanly when it is reached. Higher Apify plans get store discounts.

## Daily alerts in a few minutes

1. Save your input as a task with **Only new since last run** on and a state key.
2. Add a daily schedule to the task.
3. Send new records to Google Sheets, Slack or a webhook with an Apify integration, or connect the task to n8n, Make or Zapier.

## Limits and notes

- Works only with companies that use Greenhouse, Lever or Ashby public job boards. Companies on other systems return "not found" in the run report.
- Data comes from each board's public job API and is as current as the board.
- The tool reads public job listings only. It does not log in anywhere and collects no personal data.

## Help

Open an issue on this tool's Issues tab. Issues get a first reply within 3 days.
