const SHARED_HOSTS = [
  'greenhouse.io',
  'lever.co',
  'ashbyhq.com',
  'workable.com',
  'linkedin.com',
  'google.com',
  'github.io',
];

/**
 * Turn a URL or host into a bare company domain ("https://www.acme.com/jobs" -> "acme.com").
 * Returns null for job-board and other shared hosts, which say nothing about the company.
 */
export function toCompanyDomain(input: string | null | undefined): string | null {
  if (!input) return null;
  let host: string;
  try {
    host = new URL(input.includes('://') ? input : `https://${input}`).hostname;
  } catch {
    return null;
  }
  host = host.toLowerCase().replace(/^www\d?\./, '');
  if (!host.includes('.')) return null;
  if (SHARED_HOSTS.some((s) => host === s || host.endsWith(`.${s}`))) return null;
  return host;
}
