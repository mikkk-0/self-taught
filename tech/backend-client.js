// A same-origin authenticated window owns the GitHub requests. No PAT crosses this channel.
export function backendAddress(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) throw Error('Укажи HTTPS-адрес backend без логина и параметров.');
  return url.origin + url.pathname.replace(/\/$/, '');
}

export class BackendConnection {
  constructor({browser = globalThis.window, onReady = () => {}, requestTimeout = 25000, connectTimeout = 300000} = {}) {
    Object.assign(this, {browser, onReady, requestTimeout, connectTimeout});
    this.pending = new Map(); this.ready = false; this.popup = null;
    this.receive = event => this.message(event);
  }
  get connected() { return this.ready && !!this.popup && !this.popup.closed; }
  listen() { this.browser.addEventListener('message', this.receive); }
  watch() {
    clearInterval(this.watcher);
    this.watcher = setInterval(() => { if (this.popup?.closed) this.disconnect(false); }, 1000);
  }
  resume(record) {
    if (!record || !/^[a-f0-9-]{36}$/.test(record.nonce)) return false;
    try { this.url = backendAddress(record.url); this.origin = new URL(this.url).origin; } catch { return false; }
    this.nonce = record.nonce; this.resuming = true; this.listen();
    return true;
  }
  connect(value) {
    const url = backendAddress(value);
    this.disconnect();
    this.url = url; this.origin = new URL(url).origin; this.nonce = crypto.randomUUID(); this.resuming = false;
    this.listen();
    return new Promise((resolve, reject) => {
      this.handshake = {resolve, reject};
      this.popup = this.browser.open(`${url}/#${this.nonce}`, 'self-taught-actions-backend', 'popup,width=700,height=600');
      if (!this.popup) { this.disconnect(false); return; }
      this.timer = setTimeout(() => this.disconnect(false, 'Подключение backend не завершено. Заверши вход в его окне и подключись снова.'), this.connectTimeout);
      this.watch();
    });
  }
  message(event) {
    const m = event.data;
    if (event.origin !== this.origin || m?.nonce !== this.nonce) return;
    // On reload, a saved per-tab nonce identifies the already authenticated window.
    if (this.resuming && m.type === 'tech-backend-ready' && event.source && m.repo === 'mikkk-0/self-taught') {
      this.popup = event.source; this.resuming = false; this.watch();
    }
    if (!this.popup || event.source !== this.popup) return;
    if (m.type === 'tech-backend-ready' && m.repo === 'mikkk-0/self-taught') {
      this.ready = true; clearTimeout(this.timer);
      const record = {url:this.url, nonce:this.nonce};
      this.onReady(m.repo, record);
      this.handshake?.resolve(m.repo); this.handshake = null;
    } else if (m.type === 'tech-backend-error') {
      this.disconnect(false, typeof m.error === 'string' ? m.error : 'Backend не подключён.');
    } else if (m.type === 'tech-backend-response' && this.ready) {
      const job = this.pending.get(m.id); if (!job) return;
      clearTimeout(job.timer); this.pending.delete(m.id);
      if (typeof m.error === 'string') job.reject(Object.assign(Error(m.error), {status:m.status}));
      else job.resolve(m.result);
    }
  }
  api(path, method = 'GET', body) {
    if (!this.connected) return Promise.reject(Error('Подключи backend в настройках сайта.'));
    return new Promise((resolve, reject) => {
      const id = crypto.randomUUID();
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(Error('Backend не ответил. Если отправлялся запуск, проверь Actions перед повтором.'));
      }, this.requestTimeout);
      this.pending.set(id, {resolve, reject, timer});
      try { this.popup.postMessage({type:'tech-backend-request', nonce:this.nonce, id, path, method, body}, this.origin); }
      catch { clearTimeout(timer); this.pending.delete(id); reject(Error('Окно backend недоступно. Подключись снова.')); }
    });
  }
  disconnect(close = true, reason = 'Подключение backend закрыто. Разреши открытие его окна и подключись снова.') {
    this.ready = false; this.resuming = false;
    clearInterval(this.watcher); clearTimeout(this.timer);
    this.browser?.removeEventListener('message', this.receive);
    this.handshake?.reject(Error(reason)); this.handshake = null;
    for (const job of this.pending.values()) { clearTimeout(job.timer); job.reject(Error(reason)); }
    this.pending.clear();
    if (close && this.popup && !this.popup.closed) this.popup.close();
    this.popup = null;
  }
}
