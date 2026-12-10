import test from 'node:test';
import assert from 'node:assert/strict';
const memory = new Map();
globalThis.localStorage = {getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value)};
globalThis.window = new EventTarget();
const ai = await import('../ai-review.js');

test('review stores submitted snapshot separately from credit and drafts; survives reload', async () => {
  const record = {files: {'report.md': 'submitted'}, review: {verdict: 'revise', summary: 'Ошибка', criteria: [], issues: []}};
  ai.saveReview('qa', '01d', record);
  const reloaded = await import('../ai-review.js?reload=1');
  assert.deepEqual(reloaded.getReview('qa', '01d'), record);
  assert.equal(ai.isStale(record, {'report.md': 'submitted'}), false);
  assert.equal(ai.isStale(record, {'report.md': 'edited'}), true);
  assert.equal(memory.has('self-taught.tech.v1'), false);
});

test('feedback contains specific fixes and cannot escape its quote fence', () => {
  const text = ai.reviewMarkdown({model:'Qwen',review:{verdict:'revise', summary:'Ошибка', criteria:[{criterion:'Копирование',status:'incorrect',reason:'Список общий'}],issues:[{file:'report.md',line:2,quote:'```\n<script>alert(1)</script>',problem:'Список общий',fix:'Измените вложенный список и проверьте исходный словарь.'}]}});
  assert.match(text,/Исправление/);
  assert.match(text,/````\n```/);
  assert.match(text,/строка 2/);
  assert.match(text,/не запускала/);
});
