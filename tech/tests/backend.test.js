import test from 'node:test';
import assert from 'node:assert/strict';
import {Script} from 'node:vm';
import {allowed,handle} from '../backend/worker.mjs';
const env={GITHUB_TOKEN:'test-server-secret'};
const request=(input,overrides={})=>new Request('https://backend.example/api/github',{method:'POST',
  headers:{Origin:'https://backend.example','Content-Type':'application/json','X-Tech-Bridge':'1','oai-authenticated-user-id':'owner',...overrides},body:JSON.stringify(input)});

test('anonymous callers cannot trigger GitHub, even with a spoofed allowed browser origin',async()=>{
  let calls=0;
  const r=await handle(request({path:'',method:'GET'},{'oai-authenticated-user-id':''}),env,()=>{calls++});
  assert.equal(r.status,401); assert.equal(calls,0);
});
test('cross-origin requests cannot use the private session as a GitHub proxy',async()=>{
  for(const origin of ['https://mikkk-0.github.io','https://attacker.example','null','']) {
    const r=await handle(request({path:'',method:'GET'},{Origin:origin}),env,()=>{throw Error('must not fetch')});
    assert.equal(r.status,403);
  }
});
test('only fixed repo operations, workflow, branch and content paths are allowed',()=>{
  for(const path of ['https://attacker.example','../secret','%2e%2e/secret','hooks','actions/secrets','contents/README.md','contents/tech-solutions/progress.json?ref=main']) assert.equal(allowed(path,'GET'),false,path);
  assert.equal(allowed('contents/tech-runs/00000000-0000-4000-8000-000000000001.json?ref=tech-qa-progress','GET'),true);
  assert.equal(allowed('git/refs','POST',{ref:'refs/heads/main',sha:'a'.repeat(40)}),false);
  assert.equal(allowed('git/refs','POST',{ref:'refs/heads/tech-progress',sha:'a'.repeat(40)}),true);
});
test('dispatch rejects arbitrary workflows, refs and oversized submissions',()=>{
  const job={id:'00000000-0000-4000-8000-000000000001',action:'review',course:'rd',lesson:'01',task:'01d',qa:true,files:{}};
  const body={ref:'main',inputs:{submission:JSON.stringify(job)}};
  const path='actions/workflows/tech-runner.yml/dispatches';
  assert.equal(allowed(path,'POST',body),true);
  assert.equal(allowed(path,'POST',{...body,ref:'other'}),false);
  assert.equal(allowed(path,'POST',{...body,inputs:{submission:'x'.repeat(60001)}}),false);
  assert.equal(allowed('actions/workflows/evil.yml/dispatches','POST',body),false);
});
test('PAT is added only server-side and never returned, logged or put in a body',async()=>{
  const r=await handle(request({path:'',method:'GET'}),env,async(url,options)=>{
    assert.equal(url,'https://api.github.com/repos/mikkk-0/self-taught');
    assert.equal(options.headers.Authorization,'Bearer test-server-secret');
    assert.equal(options.body,undefined);
    assert.equal(options.redirect,'error');
    return Response.json({full_name:'mikkk-0/self-taught'});
  });
  assert.equal(r.status,200); assert.equal(r.headers.get('Cache-Control'),'no-store');
  assert.doesNotMatch(await r.text(),/test-server-secret/);
});
test('upstream errors never echo raw responses or secret-bearing exception text',async()=>{
  for(const status of [401,403,429,500]) {
    const r=await handle(request({path:'',method:'GET'}),env,async()=>Response.json({message:'test-server-secret'},{status}));
    assert.equal(r.status,status);assert.doesNotMatch(await r.text(),/test-server-secret/);
  }
  let calls=0;
  const r=await handle(request({path:'git/refs',method:'POST',body:{ref:'refs/heads/tech-progress',sha:'a'.repeat(40)}}),env,()=>{calls++;throw Error('test-server-secret')});
  assert.equal(r.status,502);assert.equal(calls,1);assert.doesNotMatch(await r.text(),/test-server-secret/);
});
test('missing secret is a configuration error, never an anonymous upstream request',async()=>{
  const r=await handle(request({path:'',method:'GET'}),{},()=>{throw Error('must not fetch')});
  assert.equal(r.status,503);
});
test('bridge HTML is not cacheable, contains no PAT and pins opener origin',async()=>{
  const r=await handle(new Request('https://backend.example/',{headers:{'oai-authenticated-user-id':'owner'}}),env);
  const html=await r.text();
  assert.doesNotThrow(()=>new Script(html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/)[1]));
  assert.match(html,/event.source!==window.opener/);assert.match(html,/https:\/\/mikkk-0.github.io/);
  assert.doesNotMatch(html,/test-server-secret/);assert.match(r.headers.get('Content-Security-Policy'),/frame-ancestors 'none'/);
  assert.equal(r.headers.get('Cache-Control'),'no-store');
});
