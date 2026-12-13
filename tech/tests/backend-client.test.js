import test from 'node:test';
import assert from 'node:assert/strict';
import {BackendConnection,backendAddress} from '../backend-client.js';

function browser() {
  const listeners = new Set(), requests = [];
  const popup = {closed:false,close(){this.closed=true},postMessage(message,origin){requests.push({message,origin})}};
  return {popup,requests,addEventListener(_,fn){listeners.add(fn)},removeEventListener(_,fn){listeners.delete(fn)},
    open(url){this.url=url;return this.blocked ? null : popup},
    emit(data,{source=popup,origin='https://backend.example'}={}) {for(const fn of [...listeners]) fn({data,source,origin})}};
}
const ready = connection => ({type:'tech-backend-ready',nonce:connection.nonce,repo:'mikkk-0/self-taught'});

test('backend address cannot contain credentials, query secrets or insecure HTTP; app base paths work',()=>{
  assert.equal(backendAddress('https://backend.example/'),'https://backend.example');
  assert.equal(backendAddress('https://backend.example/apps/private/'),'https://backend.example/apps/private');
  for(const value of ['http://backend.example','https://user:secret@backend.example','https://backend.example/?token=secret','https://backend.example/#secret','not a URL']) assert.throws(()=>backendAddress(value));
});

test('handshake pins origin, window, per-tab nonce and repository before connecting',async t=>{
  const b=browser(), seen=[], c=new BackendConnection({browser:b,onReady:(repo,record)=>seen.push({repo,record})});
  t.after(()=>c.disconnect());
  const pending=c.connect('https://backend.example');
  b.emit(ready(c),{origin:'https://attacker.example'});
  b.emit(ready(c),{source:{}});
  b.emit({...ready(c),nonce:'wrong'});
  b.emit({...ready(c),repo:'other/repo'});
  assert.equal(c.connected,false);
  b.emit(ready(c));assert.equal(await pending,'mikkk-0/self-taught');assert.equal(c.connected,true);
  assert.deepEqual(seen[0].record,{url:'https://backend.example',nonce:c.nonce});
  assert.match(b.url,/^https:\/\/backend.example\/#/);
});

test('reload recovers an existing window via saved per-tab nonce without opening a new window',async t=>{
  const b=browser(), c=new BackendConnection({browser:b}); t.after(()=>c.disconnect());
  const nonce='00000000-0000-4000-8000-000000000001';
  assert.equal(c.resume({url:'https://backend.example',nonce}),true);
  b.emit({type:'tech-backend-ready',nonce,repo:'mikkk-0/self-taught'},{origin:'https://evil.example'});
  assert.equal(c.connected,false);
  b.emit({type:'tech-backend-ready',nonce,repo:'mikkk-0/self-taught'});
  assert.equal(c.connected,true); assert.equal(b.url,undefined);
  const pending=c.api('');
  const sent=b.requests[0];assert.equal(sent.origin,'https://backend.example');
  b.emit({type:'tech-backend-response',nonce,id:sent.message.id,result:{ok:true}});
  assert.deepEqual(await pending,{ok:true});
});

test('replies from another window cannot resolve a request and channel carries no credential',async t=>{
  const b=browser(), c=new BackendConnection({browser:b});t.after(()=>c.disconnect());
  const handshake=c.connect('https://backend.example');b.emit(ready(c));await handshake;
  const pending=c.api('actions/workflows/tech-runner.yml','GET');
  const sent=b.requests[0].message;
  assert.deepEqual(Object.keys(sent).sort(),['body','id','method','nonce','path','type']);
  b.emit({type:'tech-backend-response',nonce:c.nonce,id:sent.id,result:'forged'},{source:{}});
  assert.equal(c.pending.size,1);
  b.emit({type:'tech-backend-response',nonce:c.nonce,id:sent.id,result:'actual'});
  assert.equal(await pending,'actual');
});

test('closed or blocked popup fails clearly instead of falling back to anonymous GitHub',async()=>{
  const b=browser(), c=new BackendConnection({browser:b});
  b.blocked=true;
  await assert.rejects(c.connect('https://backend.example'),/Разреши открытие/);
  await assert.rejects(c.api(''),/Подключи backend/);
  assert.equal(b.requests.length,0);c.disconnect();
});

test('unknown outcome of a POST times out without retrying the write',async t=>{
  const b=browser(), c=new BackendConnection({browser:b,requestTimeout:5});t.after(()=>c.disconnect());
  const handshake=c.connect('https://backend.example');b.emit(ready(c));await handshake;
  await assert.rejects(c.api('actions/workflows/tech-runner.yml/dispatches','POST',{}),/проверь Actions/);
  assert.equal(b.requests.length,1); assert.equal(c.pending.size,0);
});

test('disconnect rejects in-flight work and ignores a stale ready heartbeat',async()=>{
  const b=browser(), c=new BackendConnection({browser:b});
  const handshake=c.connect('https://backend.example');b.emit(ready(c));await handshake;
  const response=assert.rejects(c.api(''),/закрыто/), old=ready(c);
  c.disconnect();await response;
  b.emit(old);assert.equal(c.connected,false);assert.equal(c.pending.size,0);
});

test('server auth errors propagate to the UI without retrying',async t=>{
  const b=browser(), c=new BackendConnection({browser:b});t.after(()=>c.disconnect());
  const handshake=c.connect('https://backend.example');b.emit(ready(c));await handshake;
  const pending=c.api('');const id=b.requests[0].message.id;
  b.emit({type:'tech-backend-response',nonce:c.nonce,id,error:'Обнови токен на сервере.',status:401});
  await assert.rejects(pending,e=>e.status===401&&/на сервере/.test(e.message));assert.equal(b.requests.length,1);
});

test('GitHub API can use the backend with no PAT and saved state contains no token',async()=>{
  const b=browser(), memory=new Map(), session=new Map();
  globalThis.window=b;
  globalThis.localStorage={getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v)};
  globalThis.sessionStorage={getItem:k=>session.get(k)||null,setItem:(k,v)=>session.set(k,v),removeItem:k=>session.delete(k)};
  globalThis.fetch=()=>{throw Error('Browser must not contact GitHub directly')};
  const gh=await import('../github.js');
  const pending=gh.connectBackend('https://backend.example');
  const nonce=new URL(b.url).hash.slice(1);
  b.emit({type:'tech-backend-ready',nonce,repo:'mikkk-0/self-taught'});
  await pending;assert.equal(gh.isConnected(),true);assert.equal(gh.github.token,'');
  const result=gh.api('');const id=b.requests[0].message.id;
  b.emit({type:'tech-backend-response',nonce,id,result:{full_name:'mikkk-0/self-taught'}});
  assert.equal((await result).full_name,'mikkk-0/self-taught');
  assert.deepEqual([...memory.values()],['https://backend.example']);
  assert.deepEqual(Object.keys(JSON.parse([...session.values()][0])).sort(),['nonce','url']);
  gh.disconnectBackend();assert.equal(gh.isConnected(),false);assert.equal(session.size,0);
});
