import { isConnected, dispatch, pollRun } from './github.js?v=20261213-backend1';
let worker = null, controller = null, cancelJob = null;
let settings = { url: localStorage.getItem('tech.backend.url') || '', token: '', preferServer: localStorage.getItem('tech.backend.prefer') === 'true' };
export const runtimeSettings = () => settings;
export function configureRuntime(url, token, preferServer) {
  if (url) {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(parsed.hostname))) throw Error('Backend должен использовать HTTPS.');
    if (parsed.username || parsed.password || parsed.search || parsed.hash) throw Error('Укажи адрес backend без пароля и параметров.');
    url = parsed.href.replace(/\/$/, '');
  }
  settings = { url, token, preferServer };
  localStorage.setItem('tech.backend.url', url); localStorage.setItem('tech.backend.prefer', String(preferServer));
}
export async function health() {
  if (!settings.url) throw Error('Укажи адрес сервера.');
  const response = await fetch(`${settings.url}/health`, { headers: { Authorization: `Bearer ${settings.token}` }, signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw Error(`Сервер ответил ${response.status}`);
  return response.json();
}
export function stop() {
  if (cancelJob) cancelJob();
  cancelJob = null;
}
export function execute(payload, onStatus, onQueued = () => {}) {
  stop();
  return new Promise((resolve, reject) => {
    let settled = false;
    const task = payload.lesson.tasks.find(t => t.id === payload.task);
    const reviewing = payload.action === 'review';
    const remote = reviewing || settings.preferServer || task.runtime === 'server' || payload.lesson.course === 'go';
    const cleanup = () => { settled = true; clearTimeout(timer); worker?.terminate(); worker = null; controller?.abort(); controller = null; cancelJob = null; };
    const finish = result => { if (settled) return; cleanup(); resolve(result); };
    const fail = error => { if (settled) return; cleanup(); reject(error); };
    cancelJob = () => fail(Error('Выполнение остановлено. Уже поставленный GitHub job можно отменить на странице Actions.'));
    const timer = setTimeout(() => { controller?.abort(); fail(Error(remote && (reviewing || !settings.url) ? 'Время ожидания GitHub Actions истекло. Проверь журнал workflow; решение сохранено в черновике.' : 'Лимит времени превышен. Проверь циклы и ожидания; решение осталось в черновике.')); }, reviewing ? 10 * 60 * 1000 : remote && !settings.url ? 15 * 60 * 1000 : 180000);
    if (remote && settings.url && !reviewing) {
      controller = new AbortController(); onStatus('Запускаю в изолированном окружении сервера…');
      const body = { course: payload.lesson.course, lesson: payload.lesson.id, task: payload.task, files: payload.files, action: payload.action, active: payload.active };
      fetch(`${settings.url}/execute`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settings.token}` }, body: JSON.stringify(body), signal: controller.signal }).then(async response => { const result = await response.json(); if (!response.ok) throw Error(result.error || `Backend ${response.status}`); finish(result); }).catch(fail);
    } else if (remote) {
      controller = new AbortController(); const signal = controller.signal;
      if (!isConnected()) { fail(Error('Для этого задания нужен полноценный runtime. Подключи GitHub в настройках: проверка выполнится через Actions, без VPS.')); return; }
      onStatus('Передаю задание в GitHub Actions…');
      (payload.resumeJob ? Promise.resolve(payload.resumeJob) : dispatch(payload)).then(async job => {
        if (signal.aborted || settled) return;
        onQueued(job);
        onStatus(`${reviewing ? 'AI-проверка в GitHub Actions: NVIDIA Nemotron 3 Ultra читает отчёт. Обычно нужно несколько минут с учётом очереди.' : 'Ожидаю GitHub Actions (обычно 1–3 минуты; первый запуск дольше).' }\nЖурнал: ${job.url}\nЗапрос: ${job.id}`);
        while (!signal.aborted && !settled) {
          const result = await pollRun(job.id);
          if (signal.aborted) return;
          if (result) { finish(result); return; }
          await new Promise(r => { const timeout = setTimeout(r, 5000); signal.addEventListener('abort', () => { clearTimeout(timeout); r(); }, { once: true }); });
        }
      }).catch(fail);
    } else {
      worker = new Worker(new URL('./python-worker.js?v=20261211-assert1', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => data.type === 'status' ? onStatus(data.text) : finish(data);
      worker.onerror = event => fail(Error(event.message || 'Не удалось запустить Python. Проверь доступ к CDN или подключи GitHub и включи серверный режим.'));
      worker.postMessage(payload);
    }
  });
}
