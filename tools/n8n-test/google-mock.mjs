// Minimal in-memory Google Sheets API v4, Gmail send and OAuth token endpoint, for testing n8n's Google nodes.
import https from 'node:https'; import fs from 'node:fs';
// Map sheets.googleapis.com, gmail.googleapis.com, www.googleapis.com and oauth2.googleapis.com to 127.0.0.1 and trust DIR/ca.crt (NODE_EXTRA_CA_CERTS).
// DIR holds srv.key/srv.crt (cert for those hosts), sheet.json (the sheet), mail.jsonl (sent mail) and requests.log.
const DIR = process.env.GMOCK_DIR || '.';
const LOG = DIR + '/requests.log';
const STATE = DIR + '/sheet.json';
const load = () => fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE)) : { title: 'Sheet1', sheetId: 0, values: [] };
const save = (s) => fs.writeFileSync(STATE, JSON.stringify(s, null, 1));
const colToNum = (c) => [...c].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
const numToCol = (n) => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
function parseRange(r) {
  r = decodeURIComponent(r); let sheet = null; let a1 = r;
  const i = r.lastIndexOf('!'); if (i >= 0) { sheet = r.slice(0, i).replace(/^'|'$/g, ''); a1 = r.slice(i + 1); } else if (!/^[A-Z]+\d*(:[A-Z]+\d*)?$/.test(r)) { sheet = r; a1 = ''; }
  const m = a1.match(/^([A-Z]*)(\d*)(?::([A-Z]*)(\d*))?$/) || [];
  return { sheet, c1: m[1] ? colToNum(m[1]) : 1, r1: m[2] ? +m[2] : 1, c2: m[3] ? colToNum(m[3]) : null, r2: m[4] ? +m[4] : null };
}
function setRange(s, range, rows) {
  const p = parseRange(range);
  rows.forEach((row, i) => { const r = p.r1 - 1 + i; while (s.values.length <= r) s.values.push([]);
    row.forEach((v, j) => { const c = p.c1 - 1 + j; while (s.values[r].length <= c) s.values[r].push(''); s.values[r][c] = v == null ? '' : String(v); }); });
}
function getRange(s, range) {
  const p = parseRange(range);
  return s.values.slice(p.r1 - 1, p.r2 ?? undefined).map(r => r.slice(p.c1 - 1, p.c2 ?? undefined));
}
https.createServer({ key: fs.readFileSync(DIR + '/srv.key'), cert: fs.readFileSync(DIR + '/srv.crt') }, (req, res) => {
  let body = ''; req.on('data', c => body += c); req.on('end', () => {
    const url = new URL(req.url, 'https://' + req.headers.host); const s = load();
    let parsed = null; try { parsed = JSON.parse(body); } catch {}
    fs.appendFileSync(LOG, JSON.stringify({ host: req.headers.host, method: req.method, path: url.pathname, q: url.search, auth: (req.headers.authorization||'').slice(0, 12), body: parsed ?? body.slice(0, 200) }) + '\n');
    const send = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
    if (req.headers.host.startsWith('oauth2')) return send(200, { access_token: 'mock-access-token', expires_in: 3600, token_type: 'Bearer' });
    if (req.headers.authorization !== 'Bearer mock-access-token') return send(401, { error: { code: 401, message: 'bad token' } });
    let m;
    if ((m = url.pathname.match(/^\/v4\/spreadsheets\/([^/]+)$/)) && req.method === 'GET')
      return send(200, { spreadsheetId: m[1], properties: { title: 'Jobs' }, sheets: [{ properties: { sheetId: s.sheetId, title: s.title, index: 0, gridProperties: { rowCount: 1000, columnCount: 26 } } }] });
    if ((m = url.pathname.match(/^\/v4\/spreadsheets\/([^/]+)\/values\/(.+):append$/)) && req.method === 'POST') {
      const start = s.values.length + 1; const p = parseRange(m[2]);
      const rows = parsed.values; setRange(s, `${numToCol(p.c1)}${start}`, rows); save(s);
      return send(200, { spreadsheetId: m[1], updates: { updatedRange: `${s.title}!A${start}`, updatedRows: rows.length } });
    }
    if ((m = url.pathname.match(/^\/v4\/spreadsheets\/([^/:]+):batchUpdate$/)) && req.method === 'POST')
      return send(200, { spreadsheetId: m[1], replies: (parsed.requests || []).map(() => ({})) });
    if ((m = url.pathname.match(/^\/v4\/spreadsheets\/([^/]+)\/values:batchUpdate$/)) && req.method === 'POST') {
      for (const d of parsed.data) setRange(s, d.range, d.values); save(s);
      return send(200, { spreadsheetId: m[1], totalUpdatedRows: parsed.data.length });
    }
    if ((m = url.pathname.match(/^\/v4\/spreadsheets\/([^/]+)\/values\/(.+)$/)) && req.method === 'PUT') {
      setRange(s, m[2], parsed.values); save(s); return send(200, { updatedRange: decodeURIComponent(m[2]) });
    }
    if ((m = url.pathname.match(/^\/v4\/spreadsheets\/([^/]+)\/values\/(.+)$/)) && req.method === 'GET')
      return send(200, { range: decodeURIComponent(m[2]), majorDimension: 'ROWS', values: getRange(s, m[2]).filter((r, i, a) => true) });
    if ((m = url.pathname.match(/^\/v4\/spreadsheets\/([^/]+)\/values:batchGet$/)) && req.method === 'GET') {
      const ranges = url.searchParams.getAll('ranges');
      return send(200, { valueRanges: ranges.map(r => ({ range: r, majorDimension: 'ROWS', values: getRange(s, r) })) });
    }
    if ((m = url.pathname.match(/^\/gmail\/v1\/users\/([^/]+)\/messages\/send$/)) && req.method === 'POST') {
      const raw = Buffer.from(String(parsed?.raw || ''), 'base64url').toString('utf8');
      fs.appendFileSync(DIR + '/mail.jsonl', JSON.stringify({ user: m[1], raw }) + '\n');
      return send(200, { id: 'mock-msg-' + Date.now(), threadId: 'mock-thread', labelIds: ['SENT'] });
    }
    if (url.pathname.match(/^\/gmail\/v1\/users\/[^/]+\/(labels|profile)$/) && req.method === 'GET')
      return send(200, { labels: [], emailAddress: 'me@example.com' });
    return send(404, { error: { code: 404, message: 'mock: not implemented ' + req.method + ' ' + url.pathname } });
  });
}).listen(443, '127.0.0.1', () => console.log('gmock up'));
