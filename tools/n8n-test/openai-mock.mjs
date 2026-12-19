// Minimal OpenAI-compatible chat completions endpoint for testing n8n AI nodes without a key or cost.
// Point an OpenAI credential's Base URL at http://127.0.0.1:8098/v1. Requests go to DIR/openai.log.
// The reply is a fixed {score, reason} JSON chosen from the job title in the prompt, so a test can
// check that scores, filtering and the email follow from it.
import http from 'node:http'; import fs from 'node:fs';
const DIR = process.env.OPENAI_MOCK_DIR || '.';
const score = (prompt) => {
  const t = (prompt.match(/Title: (.*)/) || [])[1] || '';
  if (/staff|principal|lead|senior/i.test(t) && /backend|platform|software|engineer/i.test(t)) return 8;
  if (/engineer|developer/i.test(t)) return 6;
  return 2;
};
http.createServer((req, res) => {
  let body = ''; req.on('data', c => body += c); req.on('end', () => {
    const url = new URL(req.url, 'http://x');
    let p = {}; try { p = JSON.parse(body || '{}'); } catch {}
    fs.appendFileSync(DIR + '/openai.log', JSON.stringify({ path: url.pathname, auth: (req.headers.authorization || '').slice(0, 10), body: p }) + '\n');
    const send = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (url.pathname.endsWith('/models')) return send(200, { object: 'list', data: [{ id: 'gpt-5-mini', object: 'model' }] });
    if (!url.pathname.endsWith('/chat/completions')) return send(404, { error: { message: 'mock: not implemented ' + url.pathname } });
    const prompt = (p.messages || []).map(m => typeof m.content === 'string' ? m.content : JSON.stringify(m.content)).join('\n');
    const s = score(prompt);
    const answer = { score: s, reason: s >= 8 ? 'Senior backend role that matches the profile.' : s >= 6 ? 'Engineering role, but not the level or stack in the profile.' : 'Not an engineering role.' };
    // n8n's structured output parser asks for the answer wrapped in "output" inside a json code block.
    const wrapped = /"output"/.test(prompt) ? { output: answer } : answer;
    const content = '```json\n' + JSON.stringify(wrapped) + '\n```';
    send(200, { id: 'chatcmpl-mock', object: 'chat.completion', created: Math.floor(Date.now() / 1000), model: p.model || 'gpt-5-mini',
      choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 } });
  });
}).listen(Number(process.env.OPENAI_MOCK_PORT || 8098), '127.0.0.1', () => console.log('openai mock up'));
