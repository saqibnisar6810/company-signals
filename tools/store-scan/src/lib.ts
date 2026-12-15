/** Shape of the parts of the public Store API we use. Extra fields are ignored. */
export interface StoreItem {
  id: string;
  name: string;
  username: string;
  title?: string;
  url?: string;
  stats?: { totalUsers?: number; totalUsers30Days?: number; totalUsers7Days?: number; totalRuns?: number };
  currentPricingInfo?: { pricingModel?: string; pricePerUnitUsd?: number };
}

export interface ToolVerdict {
  tool: string;
  topCompetitor: { slug: string; monthlyUsers: number; pricing: string } | null;
  copies: number;
  copiesUnder10Users: number;
  verdict: 'keep' | 'swap';
  reason: string;
}

/** Week 1 rule from the plan: swap a tool out if its top rival has under 50 monthly users and we have no outside channel. */
export function judge(tool: string, items: StoreItem[], outsideChannel: boolean, minUsers = 50): ToolVerdict {
  const uniq = [...new Map(items.map((i) => [i.id, i])).values()];
  const monthly = (i: StoreItem) => i.stats?.totalUsers30Days ?? 0;
  uniq.sort((a, b) => monthly(b) - monthly(a));
  const top = uniq[0];
  const topUsers = top ? monthly(top) : 0;
  const lowDemand = topUsers < minUsers;
  const verdict = lowDemand && !outsideChannel ? 'swap' : 'keep';
  const reason = !top
    ? 'No Store results at all: demand unproven on the Store, so it lives on outside traffic.'
    : lowDemand
      ? `Top rival has ${topUsers} monthly users (under ${minUsers}).${outsideChannel ? ' Kept because it has an outside channel.' : ''}`
      : `Top rival has ${topUsers} monthly users: proven demand.`;
  return {
    tool,
    topCompetitor: top
      ? { slug: `${top.username}/${top.name}`, monthlyUsers: topUsers, pricing: pricing(top) }
      : null,
    copies: uniq.length,
    copiesUnder10Users: uniq.filter((i) => monthly(i) < 10).length,
    verdict: !top && !outsideChannel ? 'swap' : verdict,
    reason,
  };
}

export function pricing(i: StoreItem): string {
  const p = i.currentPricingInfo;
  if (!p?.pricingModel) return 'unknown';
  if (p.pricePerUnitUsd != null) return `${p.pricingModel} $${p.pricePerUnitUsd}`;
  return p.pricingModel;
}

export function toMarkdown(rows: ToolVerdict[], date: string): string {
  const lines = [
    `# Apify Store scan, ${date}`,
    '',
    '| Tool | Verdict | Top rival | Monthly users | Rival pricing | Copies (under 10 users) | Why |',
    '|---|---|---|---|---|---|---|',
  ];
  for (const r of rows) {
    lines.push(
      `| ${r.tool} | ${r.verdict} | ${r.topCompetitor?.slug ?? 'none'} | ${r.topCompetitor?.monthlyUsers ?? 0} | ${r.topCompetitor?.pricing ?? '-'} | ${r.copies} (${r.copiesUnder10Users}) | ${r.reason} |`,
    );
  }
  return lines.join('\n') + '\n';
}
