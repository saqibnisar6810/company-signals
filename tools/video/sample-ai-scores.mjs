import http from 'node:http';
const S = {
 'Senior Backend Engineer (Go)': [9, 'Remote in Europe, senior backend role using Go and PostgreSQL.'],
 'Staff Platform Engineer': [8, 'Senior platform role open to EMEA with an AWS-heavy stack.'],
 'Senior Software Engineer, Payments': [6, 'Strong stack match, but hybrid in Berlin rather than remote.'],
 'Senior Mobile Engineer (React Native)': [2, 'Crypto wallet company, which the profile rules out.'],
 'Backend Engineer': [3, 'US-only role; the profile needs roles open to Europe.'],
};
http.createServer((req, res) => { let b=''; req.on('data',c=>b+=c); req.on('end',()=>{
  const p = JSON.parse(b||'{}'); const prompt=(p.messages||[]).map(m=>typeof m.content==='string'?m.content:'').join('\n');
  const t=(prompt.match(/Title: (.*)/)||[])[1]||''; const [score,reason]=S[t]||[1,'Unknown'];
  const content='```json\n'+JSON.stringify({output:{score,reason}})+'\n```';
  res.writeHead(200,{'content-type':'application/json'}); res.end(JSON.stringify({id:'x',object:'chat.completion',created:0,model:'gpt-5-mini',choices:[{index:0,message:{role:'assistant',content},finish_reason:'stop'}],usage:{prompt_tokens:1,completion_tokens:1,total_tokens:2}}));
});}).listen(8098,'127.0.0.1');
