import { QA_MODE } from './storage.js?v=20261210-ai1';
const KEY = 'self-taught.tech.reviews.v1' + (QA_MODE ? '.qa' : '');
let state;
try { state = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { state = {}; }
if (!state || typeof state !== 'object' || Array.isArray(state)) state = {};
export const getReview = (course, task) => state[`${course}/${task}`];
export function saveReview(course, task, record) {
  state[`${course}/${task}`] = record;
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch { window.dispatchEvent(new CustomEvent('storage-failed')); }
}
export function isStale(record, files) { return JSON.stringify(record?.files || {}) !== JSON.stringify(files); }
const inline = text => String(text).replace(/[\\`*_{}\[\]<>#!|]/g, '\\$&').replace(/\n/g, ' ');
function fence(text) { const ticks = '`'.repeat(Math.max(3, ...[...text.matchAll(/`+/g)].map(m => m[0].length + 1))); return `${ticks}\n${text}\n${ticks}`; }
export function reviewMarkdown(record) {
  const r = record.review;
  const verdicts = { ready: 'Существенных недочётов не найдено', revise: 'Есть что исправить', uncertain: 'Нужны дополнительные данные' };
  const statuses = { met: '✓ Выполнено', missing: 'Не хватает', incorrect: 'Ошибка', unverified: 'Не подтверждено' };
  if (!r || !verdicts[r.verdict] || !Array.isArray(r.criteria) || !Array.isArray(r.issues)) return 'Разбор недоступен. Повтори проверку.';
  return `# ${verdicts[r.verdict]}\n\n${inline(r.summary)}\n\n## Критерии\n\n` +
    r.criteria.map(c => `- **${inline(c.criterion)} — ${statuses[c.status] || 'Не подтверждено'}.** ${inline(c.reason)}`).join('\n') +
    (r.issues.length ? '\n\n## Что изменить\n\n' + r.issues.map((v, i) => `### ${i + 1}. ${inline(v.file)}${v.line ? `, строка ${v.line}` : ''}\n\n${v.quote ? fence(v.quote) + '\n\n' : ''}**Проблема:** ${inline(v.problem)}\n\n**Исправление:** ${inline(v.fix)}`).join('\n\n') : '') +
    `\n\n---\n\n${inline(record.model || 'AI')} · ${inline(record.reviewedAt || '')}\n\nЭто оценка текста. Модель не запускала твои программы; зачёт и сохранение решения выполняются кнопкой «Отметить выполненным».`;
}
