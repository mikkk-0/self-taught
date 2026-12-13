import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage = {getItem:()=>null,setItem:()=>{}};
const workers = [];
globalThis.Worker = class {
  constructor(){workers.push(this);this.terminated=false;}
  terminate(){this.terminated=true;}
  postMessage(data){this.payload=data;}
  emit(data){this.onmessage({data});}
};
const runtime = await import('../runtime.js');
const payload = {lesson:{course:'rd',id:'01',tasks:[{id:'01a',runtime:'browser'}]},task:'01a',action:'check',files:{}};

test('stopped workers cannot resolve or terminate later submissions', async () => {
  const first = runtime.execute(payload,()=>{}); const stopped = assert.rejects(first,/остановлено/);
  runtime.stop(); await stopped;
  assert.equal(workers[0].terminated,true);
  const statuses=[];const second=runtime.execute(payload,text=>statuses.push(text));
  workers[0].emit({type:'result',passed:true,log:'stale'});
  assert.equal(workers[1].terminated,false);
  workers[1].emit({type:'status',text:'loading'});
  workers[1].emit({type:'result',passed:false,status:'checked',log:'actual'});
  assert.equal((await second).log,'actual');
  assert.deepEqual(statuses,['loading']);
});

test('remote-only tasks cannot silently fall back to incomplete browser checks', async () => {
  const task={...payload,lesson:{...payload.lesson,tasks:[{id:'01a',runtime:'server'}]}};
  await assert.rejects(runtime.execute(task,()=>{}),/Подключи GitHub/);
});

test('backend URL validation rejects credential or insecure remote URLs', () => {
  for (const url of ['http://example.org','https://user:password@example.org','https://example.org/?token=value']) assert.throws(()=>runtime.configureRuntime(url,'',true));
  runtime.configureRuntime('https://example.org/','','');
  assert.equal(runtime.runtimeSettings().url,'https://example.org');
  runtime.configureRuntime('','','');
});


test('AI review always uses Actions, resumes an existing request, and never invokes browser or custom backend', async () => {
  const gh = await import('../github.js?v=20261213-backend1');
  gh.configure('example/repo', 'test-token');
  runtime.configureRuntime('https://custom.example', 'backend-secret', true);
  const requests = [], queued = [], statuses = [];
  globalThis.fetch = async (url, options) => {
    requests.push({url, options});
    const result = {passed:false,status:'reviewed',review:{verdict:'revise'}};
    return Response.json({content:Buffer.from(JSON.stringify(result)).toString('base64')});
  };
  const result = await runtime.execute({...payload,action:'review',resumeJob:{id:'saved-request',url:'https://github.com/example/repo/actions'}}, text=>statuses.push(text),job=>queued.push(job));
  assert.equal(result.status,'reviewed');
  assert.equal(result.passed,false);
  assert.equal(requests.length,1);
  assert.match(requests[0].url,/api.github.com.*tech-runs\/saved-request/);
  assert.equal(requests[0].options.method,'GET');
  assert.equal(queued[0].id,'saved-request');
  assert.match(statuses.at(-1),/AI-проверка/);
  runtime.configureRuntime('', '', false);
});


test('GitHub API uses the canonical repository root and preserves subpaths', async () => {
  const gh = await import('../github.js?v=20261213-backend1');
  gh.configure('example/repo', 'test-token');
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({url, options});
    return Response.json({ok:true});
  };
  await gh.api('');
  await gh.api('contents/progress.json?ref=tech-progress');
  await gh.api('git/refs', 'POST', {ref:'refs/heads/test',sha:'test-sha'});
  assert.equal(requests[0].url, 'https://api.github.com/repos/example/repo');
  assert.equal(requests[1].url, 'https://api.github.com/repos/example/repo/contents/progress.json?ref=tech-progress');
  assert.equal(requests[2].url, 'https://api.github.com/repos/example/repo/git/refs');
  assert.equal(requests[0].options.headers.Authorization, 'Bearer test-token');
  assert.equal(requests[2].options.method, 'POST');
  assert.deepEqual(JSON.parse(requests[2].options.body), {ref:'refs/heads/test',sha:'test-sha'});
});

test('GitHub HTTP errors remain distinct from unreadable network responses', async () => {
  const gh = await import('../github.js?v=20261213-backend1');
  gh.configure('example/repo', 'test-token');
  globalThis.fetch = async () => Response.json({message:'Bad credentials'}, {status:401});
  await assert.rejects(gh.api(''), e => e.status===401 && /GitHub 401: Bad credentials/.test(e.message));
  globalThis.fetch = async () => Response.json({message:'Not Found'}, {status:404});
  assert.equal(await gh.api('contents/missing'), null);
  let calls=0;
  globalThis.fetch = async () => { calls++; throw new TypeError('Failed to fetch'); };
  await assert.rejects(gh.api('git/refs','POST',{ref:'test'}), e => {
    assert.equal(e.code, 'GITHUB_NETWORK_ERROR');
    assert.match(e.message, /POST https:\/\/api.github.com\/repos\/example\/repo\/git\/refs/);
    assert.doesNotMatch(e.message, /test-token/);
    return true;
  });
  assert.equal(calls, 1, 'Do not retry writes with an unknown outcome');
});
