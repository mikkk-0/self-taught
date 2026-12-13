/* Private Sites Worker. GITHUB_TOKEN is a runtime secret, never a browser value. */
const REPO = 'mikkk-0/self-taught';
const ORIGIN = 'https://mikkk-0.github.io';
import {allowed, forward} from './github-proxy.mjs';
export {allowed};

const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
const json = (value, status = 200) => Response.json(value, {status, headers});

function bridge(nonce) {
  return `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>self-taught — подключение</title>
<style>body{font:18px/1.6 system-ui;max-width:660px;margin:12vh auto;padding:24px;color:#182029;background:#f5f7fa}h1{font-size:28px}#state{white-space:pre-wrap}</style>
<h1>Подключение self-taught</h1><p id="state">Проверяю подключение…</p><p>Оставь это окно открытым, пока запускаешь задания. GitHub-токен остаётся на сервере.</p>
<script nonce="${nonce}">
const origin=${JSON.stringify(ORIGIN)}, nonce=location.hash.slice(1), state=document.querySelector('#state');
async function api(path,method='GET',body){
  const r=await fetch('/api/github',{method:'POST',headers:{'Content-Type':'application/json','X-Tech-Bridge':'1'},body:JSON.stringify({path,method,body})});
  const result=await r.json(); if(!r.ok) throw Object.assign(Error(result.error||'Ошибка backend'),{status:r.status}); return result;
}
if(!window.opener||!/^[a-f0-9-]{36}$/.test(nonce)) state.textContent='Подключай backend кнопкой «Подключить» в настройках сайта self-taught.';
else {
  window.addEventListener('message',async event=>{
    const m=event.data;
    if(event.source!==window.opener||event.origin!==origin||m?.nonce!==nonce||m?.type!=='tech-backend-request'||typeof m.id!=='string') return;
    let response;
    try {response={result:await api(m.path,m.method,m.body)}}
    catch(e){response={error:e.message,status:e.status||502}}
    event.source.postMessage({type:'tech-backend-response',nonce,id:m.id,...response},origin);
  });
  api('').then(repo=>{
    if(repo.full_name!==${JSON.stringify(REPO)}) throw Error('Backend подключён к другому репозиторию.');
    state.textContent='Подключён '+repo.full_name+'. Можно вернуться к заданиям.';
    const ready=()=>window.opener?.postMessage({type:'tech-backend-ready',nonce,repo:repo.full_name},origin);
    ready(); setInterval(ready,2000);
  }).catch(e=>{state.textContent=e.message;window.opener.postMessage({type:'tech-backend-error',nonce,error:e.message},origin)});
}
</script></html>`;
}

export async function handle(request, env, upstream = fetch) {
  // Dispatch supplies this identity after enforcing the Site's owner-only policy.
  if (!request.headers.get('oai-authenticated-user-id')) return json({error:'Войди в закрытый backend.'}, 401);
  const url = new URL(request.url);
  if (request.method === 'GET' && url.pathname === '/') {
    const nonce = crypto.randomUUID();
    return new Response(bridge(nonce), {headers:{...headers,'Content-Type':'text/html; charset=utf-8',
      'Content-Security-Policy':`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`}});
  }
  if (url.pathname !== '/api/github' || request.method !== 'POST') return json({error:'Not found'},404);
  if (request.headers.get('Origin') !== url.origin || request.headers.get('X-Tech-Bridge') !== '1' ||
      !request.headers.get('Content-Type')?.startsWith('application/json')) return json({error:'Недопустимый источник запроса.'},403);
  let input;
  try {
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength > 4_100_000) return json({error:'Слишком большой запрос.'},413);
    input = JSON.parse(new TextDecoder().decode(bytes));
  } catch { return json({error:'Неверный JSON.'},400); }
  return forward(input, env.GITHUB_TOKEN, upstream);
}

export default { fetch(request, env) { return handle(request, env); } };
