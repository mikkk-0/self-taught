export const QA_MODE = typeof location !== 'undefined' && new URLSearchParams(location.search).has('qa');
export const KEY = 'self-taught.tech.v1' + (QA_MODE ? '.qa' : '');
const empty = () => ({ version: 1, drafts: {}, completed: {}, last: null });
let state;
try { state = JSON.parse(localStorage.getItem(KEY) || 'null') || empty(); } catch { state = empty(); }
if (state.version !== 1 || !state.drafts || !state.completed) state = empty();
export const taskKey = (course, task) => `${course}/${task}`;
export const fileKey = (course, path) => `${course}/${path}`;
export const getState = () => state;
export function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); return true; }
  catch { window.dispatchEvent(new CustomEvent('storage-failed')); return false; }
}
export function draft(course, path, fallback) { return state.drafts[fileKey(course, path)] ?? fallback; }
export function saveDraft(course, path, content) { state.drafts[fileKey(course, path)] = content; return persist(); }
export function remember(route) { state.last = route; persist(); }
export function completed(course, task) { return state.completed[taskKey(course, task)]; }
export function accept(course, task, files, kind, time = new Date().toISOString()) {
  const record = { files, kind, time };
  state.completed[taskKey(course, task)] = record;
  Object.defineProperty(record,'persisted',{value:persist(),enumerable:false});
  return record;
}
export function completionCount(course) { return course.lessons.flatMap(l => l.tasks).filter(t => completed(course.id, t.id)).length; }
export function snapshot(lesson) { return Object.fromEntries(lesson.files.filter(f => f.editable).map(f => [f.path, draft(lesson.course, f.path, f.content)])); }
export function acceptedFiles(lesson, task) { return Object.fromEntries(task.files.filter(p => lesson.files.some(f => f.path === p && f.editable)).map(p => [p, draft(lesson.course, p, lesson.files.find(f => f.path === p).content)])); }
export function validateState(value) {
  if (!value || value.version !== 1 || typeof value.completed !== 'object' || !value.completed || typeof value.drafts !== 'object' || !value.drafts || Array.isArray(value.completed) || Array.isArray(value.drafts)) throw Error('Неверный формат резервной копии.');
  const safe = s => typeof s === 'string' && !s.split('/').some(v => v === '..' || v === '' || v.includes('\\')) && !s.startsWith('/');
  const allowed = s => /^(qa|rd|go)\//.test(s) && safe(s);
  for (const [key, text] of Object.entries(value.drafts)) if (!allowed(key) || typeof text !== 'string' || text.length > 200000) throw Error('Некорректный файл в резервной копии.');
  for (const [key, record] of Object.entries(value.completed)) {
    if (!allowed(key) || !record || typeof record.files !== 'object' || !['manual', 'tests', 'implementation'].includes(record.kind)) throw Error('Некорректное сохранение.');
    for (const [path, content] of Object.entries(record.files)) if (!safe(path) || typeof content !== 'string' || content.length > 200000) throw Error('Некорректный путь или содержимое сохранения.');
  }
  return value;
}
export function mergeState(value) {
  validateState(value);
  // Keep the newest accepted version, and never replace an existing draft.
  for (const [key, record] of Object.entries(value.completed)) {
    if (!state.completed[key] || (record.time || '') > state.completed[key].time) state.completed[key] = record;
    const course = key.split('/')[0];
    for (const [path, content] of Object.entries(state.completed[key].files)) state.drafts[fileKey(course, path)] ??= content;
  }
  for (const [path, content] of Object.entries(value.drafts)) state.drafts[path] ??= content;
  persist();
}
export function downloadBackup() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = Object.assign(document.createElement('a'), { href: url, download: `tech-progress-${new Date().toISOString().slice(0, 10)}.json` });
  anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
let folder = null;
function db() { return new Promise((resolve, reject) => { const r = indexedDB.open('tech-folder', 1); r.onupgradeneeded = () => r.result.createObjectStore('handles'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); }); }
export async function connectFolder() {
  if (!window.showDirectoryPicker) throw Error('В этом браузере нет доступа к папкам. Используй экспорт или GitHub.');
  folder = await window.showDirectoryPicker({ mode: 'readwrite', id: 'tech-solutions' });
  const database = await db();
  await new Promise((resolve, reject) => { const tx = database.transaction('handles', 'readwrite'); tx.objectStore('handles').put(folder, 'repo'); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
  database.close();
  return folder.name;
}
export async function restoreFolder() {
  try {
    const database = await db();
    folder = await new Promise((resolve, reject) => { const r = database.transaction('handles').objectStore('handles').get('repo'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    database.close();
    return folder?.name;
  } catch { return null; }
}
async function writeFile(root, path, content) {
  const parts = path.split('/'); let dir = root;
  for (const part of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(part, { create: true });
  const file = await dir.getFileHandle(parts.at(-1), { create: true });
  const stream = await file.createWritable(); await stream.write(content); await stream.close();
}
export async function syncFolder(course, record) {
  if (!folder) return false;
  if (await folder.queryPermission({ mode: 'readwrite' }) !== 'granted') throw Error('Нужен повторный доступ к папке. Открой настройки и подключи её снова.');
  for (const [path, content] of Object.entries(record.files)) await writeFile(folder, `tech-solutions/${course}/${path}`, content);
  await writeFile(folder, 'tech-solutions/progress.json', JSON.stringify({ version: 1, completed: state.completed, drafts: {} }, null, 2));
  return true;
}
