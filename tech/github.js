import { getState, mergeState, QA_MODE } from './storage.js?v=20261210-ai3';
import { BackendConnection } from './backend-client.js?v=20261213-backend1';
const BRANCH = QA_MODE ? 'tech-qa-progress' : 'tech-progress';
const STATE_PATH = 'tech-solutions/progress.json';
const savedRepo = localStorage.getItem('tech.github.repo');
export let github = { repo: !savedRepo || savedRepo === 'mikkk-0/tcs-notes' ? 'mikkk-0/self-taught' : savedRepo, token: '' };
const BACKEND_KEY = 'tech.github.backend' + (QA_MODE ? '.qa' : '');
const SESSION_KEY = BACKEND_KEY + '.session';
const backend = new BackendConnection({onReady(repo, record) {
  github = {repo, token:'', backend:true};
  try { localStorage.setItem(BACKEND_KEY, record.url); sessionStorage.setItem(SESSION_KEY, JSON.stringify(record)); } catch {}
}});
try { backend.resume(JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null')); } catch {}
export const isConnected = () => github.backend ? backend.connected : !!github.token;
export const backendUrl = () => localStorage.getItem(BACKEND_KEY) || 'https://self-taught-github-5knygh.v2.appdeploy.ai';
export async function connectBackend(url) { return backend.connect(url); }
export function disconnectBackend() {
  backend.disconnect();
  try { sessionStorage.removeItem(SESSION_KEY); } catch {}
  if (github.backend) github = {repo:github.repo, token:''};
}
let queue = Promise.resolve();
export function configure(repo, token) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw Error('Репозиторий указывается в формате owner/name.');
  disconnectBackend();
  github = { repo, token: token.trim() }; localStorage.setItem('tech.github.repo', repo);
}
export async function api(path, method = 'GET', body) {
  if (github.backend) return backend.api(path, method, body);
  if (!github.token) throw Error('Подключи GitHub в настройках. Токен нужен только в этой вкладке.');
  const url = `https://api.github.com/repos/${github.repo}${path ? `/${path}` : ''}`;
  let response;
  try {
    response = await fetch(url, { method, headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${github.token}`, 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  } catch (cause) {
    throw Object.assign(Error(`Браузер не смог получить ответ GitHub API: ${method} ${url}. Проверь доступ к api.github.com; сеть или CORS могли заблокировать запрос. Это не HTTP-ошибка авторизации.`, { cause }), { code: 'GITHUB_NETWORK_ERROR' });
  }
  if (response.status === 404) return null;
  if (!response.ok) { const data = await response.json().catch(() => ({})); throw Object.assign(Error(`GitHub ${response.status}: ${data.message || response.statusText}`), { status: response.status }); }
  return response.status === 204 ? true : response.json();
}
const encode = value => { const bytes = new TextEncoder().encode(JSON.stringify(value, null, 2)); let text = ''; for (const byte of bytes) text += String.fromCharCode(byte); return btoa(text); };
const decode = value => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(value.replace(/\s/g, '')), c => c.charCodeAt(0))));
export async function ensureBranch() {
  if (await api(`git/ref/heads/${BRANCH}`)) return;
  const repo = await api('');
  if (!repo) throw Error('Репозиторий не найден или нет доступа.');
  const ref = await api(`git/ref/heads/${repo.default_branch}`);
  try { await api('git/refs', 'POST', { ref: `refs/heads/${BRANCH}`, sha: ref.object.sha }); }
  catch (error) { if (error.status !== 422) throw error; }
}
export async function restoreGithub() {
  const file = await api(`contents/${STATE_PATH}?ref=${BRANCH}`);
  if (!file) return false;
  mergeState(decode(file.content)); return true;
}
export function commitProgress() {
  if (QA_MODE) return Promise.reject(Error('В режиме проверки сайта коммиты учебного прогресса отключены.'));
  const job = queue.catch(() => {}).then(async () => {
    await ensureBranch();
    for (let attempt = 0; attempt < 4; attempt++) {
      const current = await api(`contents/${STATE_PATH}?ref=${BRANCH}`);
      if (current) mergeState(decode(current.content));
      const state = { version: 1, drafts: {}, completed: getState().completed };
      try {
        const result = await api(`contents/${STATE_PATH}`, 'PUT', { message: 'Save accepted tech solutions', content: encode(state), branch: BRANCH, ...(current ? { sha: current.sha } : {}) });
        return result.commit.html_url;
      } catch (error) { if (![409, 422].includes(error.status) || attempt === 3) throw error; }
    }
  });
  queue = job; return job;
}
export async function dispatch(payload) {
  const workflow = await api('actions/workflows/tech-runner.yml');
  if (!workflow) throw Error('В этом репозитории ещё не установлен tech-runner.yml. Инструкция есть в README сайта.');
  const id = crypto.randomUUID();
  const job = { ...payload, id, qa: QA_MODE }; delete job.lesson;
  job.course = payload.lesson.course; job.lesson = payload.lesson.id;
  const serialized = JSON.stringify(job);
  if (new TextEncoder().encode(serialized).length > 60000) throw Error('Для GitHub Actions сабмит должен быть меньше 60 КБ. Используй свой backend для большего объёма.');
  const repo = await api('');
  const result = await api('actions/workflows/tech-runner.yml/dispatches', 'POST', { ref: repo.default_branch, inputs: { submission: serialized } });
  if (!result) throw Error('GitHub не принял запуск.');
  return { id, url: `https://github.com/${github.repo}/actions/workflows/tech-runner.yml` };
}
export async function pollRun(id) {
  const file = await api(`contents/tech-runs/${id}.json?ref=${BRANCH}`);
  return file ? decode(file.content) : null;
}
