import test from 'node:test';
import assert from 'node:assert/strict';
const memory = new Map();
globalThis.localStorage = { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value) };
globalThis.window = new EventTarget();
const store = await import('../storage.js');

test('accepted version survives later edits and a reload', async () => {
  store.saveDraft('rd', 'lectures/01/student/01a.py', 'first');
  store.accept('rd', '01a', { 'lectures/01/student/01a.py': 'first' }, 'implementation');
  store.saveDraft('rd', 'lectures/01/student/01a.py', 'new draft');
  assert.equal(store.completed('rd', '01a').files['lectures/01/student/01a.py'], 'first');
  const reloaded = await import('../storage.js?reload=1');
  assert.equal(reloaded.draft('rd', 'lectures/01/student/01a.py', ''), 'new draft');
  assert.equal(reloaded.completed('rd', '01a').files['lectures/01/student/01a.py'], 'first');
});

test('remote restore keeps current drafts and newest accepted version', () => {
  const old = '2000-01-01T00:00:00.000Z';
  store.mergeState({ version: 1, drafts: { 'rd/lectures/01/student/01a.py': 'remote draft' }, completed: { 'rd/01a': { time: old, kind: 'implementation', files: { 'lectures/01/student/01a.py': 'old accepted' } } } });
  assert.equal(store.draft('rd', 'lectures/01/student/01a.py', ''), 'new draft');
  assert.equal(store.completed('rd', '01a').files['lectures/01/student/01a.py'], 'first');
});

test('malformed and path traversal backups are rejected before merge', () => {
  for (const value of [{}, {version:1,drafts:{'rd/../escape':'bad'},completed:{}}, {version:1,drafts:{},completed:{'qa/01a':{kind:'tests',files:{'../escape':'bad'}}}}]) assert.throws(() => store.validateState(value));
});

test('storage quota failures produce a visible notification event', () => {
  let called = 0;
  window.addEventListener('storage-failed', () => called++);
  const original = localStorage.setItem;
  localStorage.setItem = () => { throw Error('quota'); };
  assert.equal(store.persist(), false);
  assert.equal(called, 1);
  localStorage.setItem = original;
});

test('GitHub commits keep tokens out of saved solutions and merge conflicts', async () => {
  const requests = []; let writes = 0;
  const remote = {version:1,drafts:{},completed:{'qa/02a':{time:'2020-01-01T00:00:00Z',kind:'tests',files:{'lectures/02/student/02a/test_submission.py':'def test_remote(): pass'}}}};
  globalThis.fetch = async (url, options) => {
    requests.push({url,options});
    if (url.includes('git/ref/heads/tech-progress')) return Response.json({object:{sha:'branch'}});
    if (options.method === 'GET') return Response.json({sha:'state-sha',content:Buffer.from(JSON.stringify(remote)).toString('base64')});
    writes++;
    if (writes === 1) return Response.json({message:'conflict'},{status:409});
    return Response.json({commit:{html_url:'https://github.com/example/repo/commit/abc'}});
  };
  const gh = await import('../github.js');
  gh.configure('example/repo', 'example-test-token');
  const url = await gh.commitProgress();
  assert.match(url,/commit\/abc/);
  assert.equal(writes,2);
  const body = JSON.parse(requests.findLast(r=>r.options.method==='PUT').options.body);
  const decoded = Buffer.from(body.content,'base64').toString('utf8');
  assert.equal(decoded.includes('example-test-token'), false);
  assert.equal(body.branch,'tech-progress');
  assert.equal(JSON.parse(decoded).completed['qa/02a'].files['lectures/02/student/02a/test_submission.py'],'def test_remote(): pass');
  assert.equal(JSON.parse(decoded).drafts && Object.keys(JSON.parse(decoded).drafts).length,0);
  assert.equal(store.draft('rd','lectures/01/student/01a.py',''),'new draft');
});
