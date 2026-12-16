# Career Site Jobs Feed (Greenhouse, Lever, Ashby)

Search fresh jobs straight from company career sites. This tool reads a daily-updated index of public job boards hosted on **Greenhouse**, **Lever** and **Ashby**, the platforms most tech and venture-backed companies use for hiring, and returns the jobs that match your filters as clean JSON, CSV or Excel.

**$3 per 1,000 jobs.** No proxies, no browser, no login. A run that returns 200 jobs costs $0.60.

## Why career sites instead of job boards

- **First-hand.** Each job comes from the company's own career site, with its own apply link. No reposts, no recruiters, no expired copies.
- **Early.** Companies post on their own site before the job spreads to aggregators.
- **Pay ranges** when the company shows them, which many now do by law.

## What you can filter

| Filter | Example |
|---|---|
| Job title keywords (whole words) | `backend engineer`, `data scientist` |
| Exclude title keywords | `senior`, `intern` |
| Locations | `London`, `Germany`, `Remote` |
| Remote only | on or off |
| Posted within (days) | `7` (default), `1` for today, `0` for any date |
| Companies | `Stripe`, `greenhouse:stripe`, `https://jobs.lever.co/acme` |
| Platforms | Greenhouse, Lever, Ashby |
| Max jobs | caps the number of jobs and the cost |

## Output

One record per job:

```json
{
  "id": "greenhouse:acme:7123456",
  "title": "Backend Engineer, Payments",
  "company": "Acme",
  "ats": "greenhouse",
  "companyBoardUrl": "https://job-boards.greenhouse.io/acme",
  "url": "https://job-boards.greenhouse.io/acme/jobs/7123456",
  "locations": ["Toronto, Canada", "Remote in Canada"],
  "remote": true,
  "workplaceType": "remote",
  "employmentType": "Full-time",
  "department": "Engineering",
  "team": null,
  "compensation": "CA$180,000 - CA$270,000",
  "postedAt": "2026-12-15T14:00:00.000Z",
  "postedDate": "2026-12-15",
  "firstSeenDate": "2026-12-15",
  "isNew": null,
  "indexUpdatedAt": "2026-12-16T01:20:00.000Z"
}
```

Turn on **Include job description** to add the full plain-text description, read live from the career site. Email addresses and phone numbers are removed.

## Daily job alerts

1. Set your filters and turn on **Only new since last run**.
2. Save it as a task and add a daily schedule in Apify.
3. Send new jobs to Google Sheets, Slack, email, Zapier, Make or n8n with Apify's integrations.

Each run returns only jobs you have not received before for that **state key**. Use a different state key for each saved search.

## How fresh is it?

The index is rebuilt every day from each company's public job board, and new companies are added every week. Each record has `indexUpdatedAt`, and the run report (`RUN_REPORT` in the key-value store) shows how old the index was and how many jobs were scanned and matched.

Coverage is the companies whose career sites run on Greenhouse, Lever or Ashby. Jobs on Workday, LinkedIn, Indeed and other platforms are not included.

## Watching specific companies

If you track a fixed list of companies, for sales or investing, use **[Hiring Signals](https://apify.com/company-signals/hiring-signals)**. It reads each company's board live and adds per-company hiring summaries: open roles, roles posted in the last 7 and 30 days, top teams and locations.

## Pricing

You pay $3 per 1,000 jobs returned (pay per event, `job`). Filters cost nothing, so narrow searches are cheap. Set **Max jobs** or a spend limit on the run to cap the cost.

## Use it via API

```bash
curl -X POST "https://api.apify.com/v2/acts/company-signals~career-site-jobs-feed/run-sync-get-dataset-items?token=YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"keywords":["data engineer"],"locations":["Remote"],"postedWithinDays":3,"maxResults":200}'
```

## Data and fair use

The tool reads only public job listings that companies publish through their career site platforms' public job board APIs. It does not log in anywhere and does not collect applicant or personal data; contact details in descriptions are removed. You are responsible for how you use the data, including your local laws and the platforms' terms.

## Support

Found a problem or want a field added? Open an issue on the tool's **Issues** tab. Fixes usually ship within a few days.
