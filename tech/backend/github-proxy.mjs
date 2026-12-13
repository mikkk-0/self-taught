const REPO = 'mikkk-0/self-taught';
const BRANCHES = ['tech-progress', 'tech-qa-progress'];
const uuid = /^[a-f0-9-]{36}$/;

export function allowed(path, method, body) {
  if (typeof path !== 'string' || path.includes('%') || path.includes('\\') || path.includes('..')) return false;
  if (method === 'GET') return path === '' || path === 'actions/workflows/tech-runner.yml' ||
    /^git\/ref\/heads\/(main|tech-progress|tech-qa-progress)$/.test(path) ||
    /^contents\/tech-solutions\/progress\.json\?ref=tech-(qa-)?progress$/.test(path) ||
    /^contents\/tech-runs\/[a-f0-9-]{36}\.json\?ref=tech-(qa-)?progress$/.test(path);
  if (!body || typeof body !== 'object' || Array.isArray(body)) return false;
  if (method === 'POST' && path === 'git/refs') return BRANCHES.some(b => body.ref === `refs/heads/${b}`) && /^[a-f0-9]{40}$/.test(body.sha);
  if (method === 'PUT' && path === 'contents/tech-solutions/progress.json') return BRANCHES.includes(body.branch) &&
    typeof body.content === 'string' && body.content.length <= 4_000_000 &&
    typeof body.message === 'string' && body.message.length <= 200 && (!body.sha || /^[a-f0-9]{40}$/.test(body.sha));
  if (method === 'POST' && path === 'actions/workflows/tech-runner.yml/dispatches') {
    if (body.ref !== 'main' || typeof body.inputs?.submission !== 'string' || new TextEncoder().encode(body.inputs.submission).length > 60000) return false;
    try {
      const job = JSON.parse(body.inputs.submission);
      return uuid.test(job.id) && ['run', 'check', 'review'].includes(job.action) &&
        ['qa', 'rd', 'go'].includes(job.course) && /^(\d{2}|project-[a-z]+)$/.test(job.lesson) &&
        typeof job.qa === 'boolean' && typeof job.task === 'string' && job.files &&
        typeof job.files === 'object' && !Array.isArray(job.files);
    } catch { return false; }
  }
  return false;
}

const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
const json = (value, status = 200) => Response.json(value, { status, headers });

export async function forward(input, token, upstream = fetch) {
  if (!input || !allowed(input.path, input.method, input.body)) return json({error:'Эта операция недоступна через backend.'},403);
  if (!token) return json({error:'На сервере ещё не настроен секрет GITHUB_TOKEN.'},503);
  try {
    const r = await upstream(`https://api.github.com/repos/${REPO}${input.path ? '/'+input.path : ''}`, {
      method:input.method, redirect:'error', signal:AbortSignal.timeout(20000),
      headers:{Accept:'application/vnd.github+json', Authorization:`Bearer ${token}`,
        'X-GitHub-Api-Version':'2022-11-28','User-Agent':'self-taught-backend',...(input.body ? {'Content-Type':'application/json'} : {})},
      ...(input.body ? {body:JSON.stringify(input.body)} : {})});
    if (r.status === 404) return json(null);
    if (!r.ok) return json({error:`GitHub ${r.status}: ${r.status === 401 ? 'Обнови GitHub-токен в секретах backend.' : r.status === 403 ? 'Недостаточно прав или исчерпан лимит.' : 'Запрос не выполнен.'}`},r.status);
    return json(r.status === 204 ? true : await r.json());
  } catch {
    // Unknown write outcomes must not be automatically repeated.
    return json({error:'Backend не получил ответ GitHub. Для запуска проверь Actions перед повторной отправкой.'},502);
  }
}
