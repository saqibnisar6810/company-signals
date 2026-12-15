/**
 * The suite sells company data only. Job text and filings can contain
 * recruiter emails and phone numbers, so strip them before anything is saved.
 */
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
// Phone-like runs: optional +, then 9+ digits with common separators.
const PHONE = /(?<![\w.])\+?\(?\d[\d\s().-]{7,}\d(?!\w)(?!\.\d)/g;

export function redactContactDetails(text: string): string {
  return text.replace(EMAIL, '[email removed]').replace(PHONE, (m) => {
    const digits = m.replace(/\D/g, '');
    // Leave years, salaries and short numbers alone.
    return digits.length >= 9 && digits.length <= 15 ? '[phone removed]' : m;
  });
}

/** Strip HTML tags and collapse whitespace. Good enough for job descriptions. */
export function htmlToText(html: string): string {
  // Some APIs (Greenhouse) send HTML that is itself entity-escaped ("&lt;p&gt;").
  const raw = /&lt;\/?[a-z]/i.test(html) ? decodeEntities(html) : html;
  return decodeEntities(
    raw
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|li|h\d|div)>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t ]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}

function decodeEntities(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&');
}

export function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}
