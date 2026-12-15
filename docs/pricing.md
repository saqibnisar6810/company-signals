# Pricing settings (set by hand in Apify Console > tool > Publication > Monetization)

Model: pay per event.

| Tool | Event name | Price | Notes |
|---|---|---|---|
| hiring-signals | `posting` | $0.002 each ($2 / 1,000) | charged per saved posting |
| hiring-signals | `company-summary` | $0.003 each ($3 / 1,000) | one per company per run |
| all | `apify-actor-start` | default | synthetic, set by Apify |

Rules from Apify's terms to keep in mind:
- Price increases need 14 days' notice and at most one per month. Decreases are instant, so start at the planned price, not lower.
- Free-plan users bring no revenue.
- Our profit is 80% of revenue minus platform costs, so keep runs at 256 MB.
