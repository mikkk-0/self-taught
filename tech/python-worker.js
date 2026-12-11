// A disposable worker per job isolates globals and makes Stop unconditional.
import { loadPyodide } from 'https://cdn.jsdelivr.net/pyodide/v0.29.3/full/pyodide.mjs';
self.onmessage = async ({ data }) => {
  try {
    self.postMessage({ type: 'status', text: 'Загружаю Python и библиотеки… Первый запуск займёт немного времени.' });
    const py = await loadPyodide();
    const source = data.lesson.files.map(f => f.content).join('\n') + '\n' + Object.values(data.files).join('\n');
    const packages = ['pytest'];
    for (const name of ['numpy', 'pandas', 'scipy', 'statsmodels', 'httpx']) {
      if (new RegExp(`(?:from|import)\\s+${name}\\b`).test(source)) packages.push(name);
    }
    await py.loadPackage(packages, { messageCallback: text => self.postMessage({type:'status',text:'Загрузка Python: '+text}), errorCallback: text => self.postMessage({type:'status',text:'Библиотеки Python: '+text}) });
    const engine = await fetch('./runner/engine.py?v=20261211-assert1');
    if (!engine.ok) throw new Error('Не удалось загрузить проверяющий модуль');
    py.FS.writeFile('/home/pyodide/engine.py', await engine.text());
    py.globals.set('payload_json', JSON.stringify(data));
    self.postMessage({ type: 'status', text: 'Выполняю проверки…' });
    const result = py.runPython('import json,sys\nsys.path.insert(0,"/home/pyodide")\nfrom engine import run\njson.dumps(run(json.loads(payload_json)),ensure_ascii=False)');
    self.postMessage({ type: 'result', ...JSON.parse(result) });
  } catch (error) {
    self.postMessage({ type: 'result', passed: false, status: 'error', log: String(error.stack || error) });
  }
};
