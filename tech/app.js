import * as store from './storage.js?v=20261210-ai3';
import { renderMarkdown } from './markdown.js?v=20261211-assert1';
import { openEditor, disposeEditor, replaceValue, currentFile } from './editor.js?v=20261211-assert1';
import * as runtime from './runtime.js?v=20261213-backend1';
import * as gh from './github.js?v=20261213-backend1';
import { getReview, saveReview, isStale, reviewMarkdown } from './ai-review.js?v=20261211-assert1';

const $ = s => document.querySelector(s);
const escape = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const paths = {
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  book: '<path d="M12 5c-3-2-6-2-9-1v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1Zm0 0v15"/>',
  code: '<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-3-14-2 16"/>',
  check: '<path d="m5 12 4 4L19 6"/><path d="M21 12v8H3V3h12"/>',
  settings: '<path d="M4 6h16M4 12h16M4 18h16"/><path d="M8 3v6m8 0v6m-5 0v6"/>',
  expand: '<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',
  play: '<path d="m8 4 12 8-12 8Z"/>',
  github: '<path d="M9 19c-5 1-5-3-7-3m14 6v-4c0-1 .4-2 1-2 3-.4 5-2 5-5 0-2-.5-3-1.5-4 0-1 .2-2-.5-3-2 0-3 1-4 1a13 13 0 0 0-6 0C9 5 8 4 6 4c-.7 1-.5 2-.5 3C4.5 8 4 9 4 11c0 3 2 4.6 5 5 .6 0 1 1 1 2v4"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
  moon: '<path d="M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z"/>',
  save: '<path d="M4 3h13l4 4v14H3V3Zm3 0v6h10V3M7 21v-8h10v8"/>',
};
const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${paths[name] || paths.code}</svg>`;
let catalogue = [], course = null, lesson = null, task = null, tab = 'lecture', busy = false, navHidden = innerWidth <= 850, readerOnly = false, mobileCode = false, viewingAccepted = false, activePath = '', visibleSolution = new Set(), hintLevel = new Map(), routeGeneration = 0;
const cache = new Map();
let log = 'Выбери задание и открой файл.\n\nCtrl/⌘ + Enter — проверить\nShift + Enter — запустить\n\nПервый запуск Python загрузит интерпретатор. Повторные загрузки используют кеш браузера.';
let logKind = '', logStatus = 'ГОТОВ';
let toastTimer;
function toast(text, duration = 5000) { const el = $('#toast'); el.textContent = text; el.classList.add('visible'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('visible'), duration); }
function route(course, lesson, task) { return `#/course/${course}/${lesson}${task ? '/' + task : ''}`; }
function shortTitle(text) { return text.replace(/^\d+\.\s*/, ''); }
function progress(c) { const total = c.lessons.reduce((s, l) => s + l.tasks.length, 0), done = store.completionCount(c); return { total, done, percent: Math.round(100 * done / total) }; }
function topbar() {
  return `<header class="topbar"><button class="icon-btn" id="toggle-nav" title="Список лекций" aria-label="Список лекций" aria-expanded="${!navHidden}">${icon('menu')}</button><a href="#/" class="brand"><span class="brand-mark">[t]</span>практика<small>self-taught</small></a><span class="crumb">/ <b>${course ? escape(course.title) : 'Технологии'}</b>${lesson ? `<span>/ ${escape(lesson.id)}</span>` : ''}</span><div class="spacer"></div><span class="saved-label" id="save-status"><span class="live-dot"></span>${store.QA_MODE ? 'Проверка сайта · прогресс отдельно' : 'Сохранено в браузере'}</span><button class="icon-btn mobile-read-toggle" id="mobile-toggle" title="Текст / код">${icon(mobileCode ? 'book' : 'code')}</button><button class="icon-btn" data-theme-toggle title="Переключить светлую и тёмную тему" aria-label="Переключить светлую и тёмную тему">${icon('moon')}</button><button class="icon-btn" id="settings-button" title="Настройки и сохранения">${icon('settings')}<span class="settings-label">Окружение</span></button></header>`;
}
function sidebar() {
  const c = course || catalogue[0], p = progress(c);
  return `<aside class="sidebar" aria-label="Навигация по курсу"><div class="sidebar-head"><div class="eyebrow">Твоя мастерская</div><select class="course-select" id="course-select" aria-label="Выбрать курс">${catalogue.map(v => `<option value="${v.id}" ${v === c ? 'selected' : ''}>${escape(v.title)}</option>`).join('')}</select><div class="course-progress" role="progressbar" aria-label="Прогресс курса" aria-valuenow="${p.percent}" aria-valuemin="0" aria-valuemax="100"><span style="width:${p.percent}%"></span></div><div class="progress-caption"><span>${p.done} из ${p.total} заданий</span><span>${p.percent}%</span></div><input id="lesson-search" class="lesson-search" placeholder="Найти лекцию…" aria-label="Найти лекцию"></div><nav class="lesson-list">${c.lessons.map(l => { const done = l.tasks.filter(t => store.completed(c.id, t.id)).length; return `<a class="lesson-link ${lesson?.id === l.id && course?.id === c.id ? 'active' : ''}" ${lesson?.id === l.id && course?.id === c.id ? 'aria-current="page"' : ''} href="${route(c.id, l.id)}" data-title="${escape(l.title.toLowerCase())}"><span class="lesson-num">${l.id.startsWith('project-') ? '↳' : escape(l.id)}</span><span class="lesson-name">${escape(shortTitle(l.title))}</span>${done ? `<span class="lesson-check">${done === l.tasks.length ? '✓' : done + '/' + l.tasks.length}</span>` : ''}</a>`; }).join('')}</nav><div class="sidebar-footer"><a href="#/">← Все курсы</a><a href="https://mikkk-0.github.io/self-taught/" title="Библиотека TCS">TCS ↗</a></div></aside>`;
}
function home() {
  return `<main class="home" id="content"><div class="home-inner"><div class="home-intro"><div><div class="eyebrow">Самостоятельно — не значит вслепую</div><h1>Понять. Написать.<br>Проверить.</h1><p>Лекции и код в одном окне. Читай в своём темпе,<br class="wide-only"> разбирайся на практике и возвращайся к своим решениям.</p></div><div class="work-note"><span>WORKSPACE / 01</span>54 лекции, три направления.<br>Никаких дедлайнов.<br>Прогресс — за решённые задачи.</div></div><div class="section-title"><strong>Курсы</strong><span>ВЫБЕРИ НАПРАВЛЕНИЕ ↙</span></div><div class="course-grid">${catalogue.map(c => { const p = progress(c); const last = store.getState().last; const link = last?.startsWith(`#/course/${c.id}/`) ? last : route(c.id, c.lessons[0].id); return `<a class="course-card" href="${escape(link)}"><div class="card-top"><span>${escape(c.label)}</span><span class="course-glyph">${c.id === 'qa' ? '✓' : c.id === 'rd' ? 'ƒ(x)' : 'go'}</span></div><h2>${escape(c.headline)}</h2><p>${escape(c.description)}</p><div class="card-meta"><span>${c.lessons.filter(l => /^\d+$/.test(l.id)).length} лекций · ${c.lessons.filter(l => l.id.startsWith('project-')).length} ${c.lessons.filter(l => l.id.startsWith('project-')).length === 1 ? 'проект' : 'проекта'}</span><span>${p.done}/${p.total}</span></div><div class="course-progress"><span style="width:${p.percent}%"></span></div><div class="card-action"><span>${p.done || last?.startsWith(`#/course/${c.id}/`) ? 'Продолжить курс' : 'Открыть курс'}</span>${icon('arrow')}</div></a>`; }).join('')}</div><div class="home-bottom"><article>${icon('book')}<div><b>Достаточно одной вкладки</b>Конспект, задания и подсказки рядом с редактором.</div></article><article>${icon('check')}<div><b>Проверка по делу</b>Контрактные тесты и проверка тестов на дефектных реализациях.</div></article><article>${icon('save')}<div><b>Работа остаётся твоей</b>Автосохранение, экспорт и история решений в GitHub.</div></article></div><div class="home-footer"><span>self-taught / technical courses</span><span>Python — в браузере · Go и тяжёлые задачи — GitHub Actions</span></div></div></main>`;
}
function workspace() {
  return `<main class="workspace" id="content"><section class="reader" aria-label="Учебные материалы"><div class="reader-toolbar"><div class="reader-tabs" role="tablist" aria-label="Материалы">${[['lecture', 'Лекция'], ['assignment', 'Задание'], ['hint', 'Подсказки'], ['solution', 'Разбор'], ...(task.kind === 'manual' ? [['review', 'AI-разбор']] : [])].map(([id, name]) => `<button role="tab" class="reader-tab ${tab === id ? 'active' : ''}" aria-selected="${tab === id}" data-tab="${id}">${name}</button>`).join('')}</div><button class="icon-btn" id="fullscreen-reader" title="${readerOnly ? 'Вернуть редактор' : 'Текст на весь экран'}" aria-label="${readerOnly ? 'Вернуть редактор' : 'Текст на весь экран'}">${icon(readerOnly ? 'code' : 'expand')}</button></div><div class="task-strip">${lesson.tasks.map(t => `<button class="task-chip ${t.id === task.id ? 'active' : ''} ${store.completed(course.id, t.id) ? 'solved' : ''}" data-task="${escape(t.id)}" title="${escape(t.title)}">${escape(t.id)}</button>`).join('')}<span class="task-kind">${task.kind === 'manual' ? 'Исследование' : task.kind === 'tests' ? 'Напиши тесты' : 'Напиши код'}</span></div><div class="reader-scroll" id="reader-scroll"><article class="reading" id="reading"></article></div><div class="reader-footer"><button id="previous-lesson" ${course.lessons[0].id === lesson.id ? 'disabled' : ''}>← Назад</button><span class="muted">${lesson.id.startsWith('project-') ? 'Проект' : 'Лекция ' + lesson.id} / ${course.lessons.length}</span><span class="spacer"></span><button id="next-lesson" ${course.lessons.at(-1).id === lesson.id ? 'disabled' : ''}>Следующая →</button></div></section><div class="splitter" id="splitter" role="separator" aria-label="Ширина текста" aria-orientation="vertical" aria-valuenow="50" tabindex="0"></div><section class="code-panel" aria-label="Редактор и запуск"><div class="code-toolbar"><label>${icon('code')}<select id="runtime-select" aria-label="Окружение запуска"><option value="auto" ${!runtime.runtimeSettings().preferServer ? 'selected' : ''}>Авто · ${task.runtime === 'browser' ? 'Python WASM' : 'GitHub Actions'}</option><option value="server" ${runtime.runtimeSettings().preferServer ? 'selected' : ''}>${runtime.runtimeSettings().url ? 'Свой сервер' : 'GitHub Actions'}</option></select></label><div class="actions"><button id="run-code" ${busy ? 'disabled' : ''}>${icon('play')} Запустить</button><button id="check-code" class="primary" ${busy ? 'disabled' : ''}>${icon('check')} ${task.kind === 'manual' ? 'Проверить с AI' : 'Проверить'}</button></div></div><div class="editor-area"><nav class="file-tree" aria-label="Файлы задания" id="file-tree"></nav><div class="editor-wrap"><div class="file-tabs"><span id="active-file" class="path"></span><button id="accepted-version" title="Открыть последнюю зачтённую версию">Зачтённая версия</button><button id="reset-file" title="Вернуть стартовый код">↺</button></div><div class="editor-host" id="editor-host"></div></div></div><section class="console" aria-label="Вывод программы"><div class="console-head"><span>КОНСОЛЬ</span><span class="console-state" id="console-state">${escape(logStatus)}</span><span class="spacer"></span><button id="stop-code" ${!busy ? 'hidden' : ''}>■ Стоп</button><button id="clear-console" title="Очистить консоль">Очистить</button></div><pre class="console-output ${logKind}" id="console-output" role="log" aria-live="polite"></pre></section><div class="editor-status"><span id="editor-save">● Автосохранение</span><span class="spacer"></span><span id="cursor">Ln 1, Col 1</span><span>UTF-8</span><span>${course.id === 'go' ? 'Go' : 'Python'}</span></div></section></main>`;
}
function render() {
  disposeEditor();
  $('#app').innerHTML = `${topbar()}<div class="shell ${navHidden ? 'nav-hidden' : ''} ${readerOnly ? 'reader-only' : ''} ${mobileCode ? 'mobile-code' : ''}">${sidebar()}${lesson ? workspace() : home()}</div>`;
  $('#toggle-nav').onclick = () => { navHidden = !navHidden; $('.shell').classList.toggle('nav-hidden', navHidden); $('#toggle-nav').setAttribute('aria-expanded', String(!navHidden)); };
  $('#settings-button').onclick = openSettings;
  $('#mobile-toggle').onclick = () => { mobileCode = !mobileCode; $('.shell').classList.toggle('mobile-code', mobileCode); $('#mobile-toggle').innerHTML = icon(mobileCode ? 'book' : 'code'); };
  $('#course-select').onchange = e => { const c = catalogue.find(c => c.id === e.target.value); location.hash = route(c.id, c.lessons[0].id); };
  $('#lesson-search').oninput = e => document.querySelectorAll('.lesson-link').forEach(a => { a.hidden = !a.dataset.title.includes(e.target.value.toLowerCase()); });
  if (!lesson) return;
  bindWorkspace(); renderReading(); renderFiles(); updateConsole();
}
function toggleReading() { readerOnly = !readerOnly; $('.shell').classList.toggle('reader-only', readerOnly); $('#fullscreen-reader').title = readerOnly ? 'Вернуть редактор' : 'Текст на весь экран'; $('#fullscreen-reader').setAttribute('aria-label', $('#fullscreen-reader').title); $('#fullscreen-reader').innerHTML = icon(readerOnly ? 'code' : 'expand'); }
function bindWorkspace() {
  const preview=document.createElement('button');preview.id='preview-markdown';preview.textContent='Предпросмотр';preview.title='Показать Markdown слева';$('#accepted-version').before(preview);
  preview.onclick=()=>{const file=currentFile();if(!file?.path.endsWith('.md'))return;$('#reading').innerHTML='<div class="eyebrow">Предпросмотр твоего файла</div>'+renderMarkdown(file.editable?store.draft(course.id,file.path,file.content):file.content);$('#reader-scroll').scrollTop=0;};
  $('#reading').onclick = e => {
    const anchor=e.target.closest('a');
    if (!anchor) return;
    const href=anchor.getAttribute('href')||'';
    if (/^https?:/.test(href)) { anchor.target='_blank'; anchor.rel='noopener noreferrer'; return; }
    if (href.startsWith('#')) return;
    e.preventDefault();openMaterial(href);
  };
  document.querySelectorAll('[data-tab]').forEach(button => button.onclick = () => { tab = button.dataset.tab; renderReading(); $('#reader-scroll').scrollTop = 0; });
  document.querySelectorAll('[data-task]').forEach(button => button.onclick = () => { tab = 'assignment'; location.hash = route(course.id, lesson.id, button.dataset.task); });
  $('#fullscreen-reader').onclick = toggleReading;
  $('#run-code').onclick = () => run('run'); $('#check-code').onclick = () => run(task.kind === 'manual' ? 'review' : 'check');
  $('#stop-code').onclick = () => runtime.stop();
  $('#clear-console').onclick = () => { log = ''; logKind = ''; updateConsole(); };
  $('#previous-lesson').onclick = () => moveLesson(-1); $('#next-lesson').onclick = () => moveLesson(1);
  $('#reset-file').onclick = () => { if (currentFile()?.editable) $('#confirm').showModal(); };
  $('#accepted-version').onclick = () => {
    const record = store.completed(course.id, task.id), file = currentFile();
    if (!record || !file || !(file.path in record.files)) { toast('Для этого файла ещё нет зачтённой версии.'); return; }
    viewingAccepted=!viewingAccepted;
    if (!viewingAccepted) {renderFiles();return;}
    openEditor($('#editor-host'),course.id,{...file,editable:false,content:record.files[file.path]},()=>{});
    $('#active-file').textContent='Зачтено '+new Date(record.time).toLocaleString('ru-RU')+' / '+file.path.split('/').at(-1);
    $('#accepted-version').textContent='К черновику';$('#reset-file').disabled=true;updateBusy();
  };
  $('#runtime-select').onchange = e => { const s = runtime.runtimeSettings(); runtime.configureRuntime(s.url, s.token, e.target.value === 'server'); };
  const splitter = $('#splitter'); let dragging = false;
  function resize(clientX) { const bounds = $('.workspace').getBoundingClientRect(); setSplit(Math.max(28, Math.min(72, 100 * (clientX - bounds.left) / bounds.width))); }
  function setSplit(percent) { $('.workspace').style.gridTemplateColumns = `minmax(250px,${percent}fr) 7px minmax(280px,${100 - percent}fr)`; splitter.setAttribute('aria-valuenow', String(Math.round(percent))); }
  splitter.onpointerdown = e => { dragging = true; splitter.setPointerCapture(e.pointerId); document.body.style.userSelect = 'none'; };
  splitter.onpointermove = e => { if (dragging) resize(e.clientX); };
  splitter.onpointerup = splitter.onpointercancel = () => { dragging = false; document.body.style.userSelect = ''; };
  splitter.onkeydown = e => { if (['ArrowLeft', 'ArrowRight'].includes(e.key)) { e.preventDefault(); setSplit(Math.max(28, Math.min(72, Number(splitter.getAttribute('aria-valuenow')) + (e.key === 'ArrowRight' ? 3 : -3)))); } };
}
function moveLesson(delta) { const index = course.lessons.findIndex(l => l.id === lesson.id); const next = course.lessons[index + delta]; if (next) { tab = 'lecture'; location.hash = route(course.id, next.id); } }
function renderReading() {
  document.querySelectorAll('[data-tab]').forEach(b => { b.classList.toggle('active', b.dataset.tab === tab); b.setAttribute('aria-selected', String(b.dataset.tab === tab)); });
  const key = store.taskKey(course.id, task.id);
  if (tab === 'lecture') $('#reading').innerHTML = renderMarkdown(lesson.lecture);
  else if (tab === 'assignment') {
    $('#reading').innerHTML = renderMarkdown(task.assignment) + (task.kind === 'manual' ? `<div class="manual-box"><b>Самопроверка по рубрике</b><p>Заполни отчёт в редакторе и сверь его с критериями задания. Эта отметка означает твою самопроверку.</p><button id="mark-manual" class="primary">${store.completed(course.id, task.id) ? 'Сохранить новую версию отчёта' : 'Отметить выполненным'}</button></div>` : `<div class="notice">${task.runtime === 'server' ? 'Это задание использует полноценное окружение. Подключи GitHub в настройках, чтобы выполнить его через Actions.' : 'Можно выполнить в браузере. Первая загрузка Python может занять до минуты.'}</div>`);
    if ($('#mark-manual')) $('#mark-manual').onclick = () => {
      const files = store.acceptedFiles(lesson, task);
      if (Object.entries(files).every(([p, content]) => content.trim() === lesson.files.find(f => f.path === p).content.trim())) { toast('Сначала заполни отчёт в редакторе.'); return; }
      acceptResult(course.id, task.id, files, 'manual');
    };
  } else if (tab === 'review') {
    const record = getReview(course.id, task.id), files = store.acceptedFiles(lesson, task);
    const stale = record && isStale(record, files);
    $('#reading').innerHTML = (record?.review ? renderMarkdown(reviewMarkdown(record)) : '<h2>Проверка письменного ответа</h2><p>Модель сверит отчёт с условием и рубрикой и предложит конкретные исправления. Для запуска подключи GitHub в «Окружении». Ключ NVIDIA хранится в GitHub Secret AI_REVIEW_API_KEY.</p>') + (record ? `<div class="notice" id="review-stale" ${stale ? '' : 'hidden'}>После отправки ты изменил отчёт. Разбор относится к предыдущей версии.</div>` : '') + (record?.error ? '<div class="notice">' + escape(record.error) + '</div>' : '') + (record?.workflow?.startsWith('https://github.com/') ? `<p><a href="${escape(record.workflow)}" target="_blank" rel="noopener noreferrer">Открыть запуск в Actions ↗</a></p>` : '') + `<div class="manual-box"><p>${record?.job ? 'Проверка отправлена. После перезагрузки подключи GitHub и нажми «Получить результат» — повторный запуск модели не нужен.' : 'Nemotron 3 Ultra проверяет отчёт через GitHub Actions. Обычно нужно несколько минут с учётом очереди. Зачёт ставится вручную.'}</p>${record?.job ? '<button id="resume-review">Получить результат</button>' : ''}<button id="start-review" ${busy ? 'disabled' : ''}>${record?.review ? 'Проверить новую версию' : 'Проверить с AI'}</button></div>`;
    $('#start-review').onclick = () => run('review');
    if ($('#resume-review')) { $('#resume-review').disabled = busy; $('#resume-review').onclick = () => run('review', record); }
  } else if (tab === 'hint') {
    const parts = task.hint.split(/^## /m.test(task.hint)?/(?=^## )/m:/(?=^\d+\. )/m).filter(s => s.trim());
    const visible = hintLevel.get(key) || Math.min(2,parts.length);
    $('#reading').innerHTML = `<div class="eyebrow">${escape(task.id)} / подсказки</div>` + parts.slice(0, visible).map(renderMarkdown).join('') + (visible < parts.length ? '<button id="next-hint">Следующая подсказка →</button>' : '<p class="muted">Все подсказки открыты.</p>');
    if ($('#next-hint')) $('#next-hint').onclick = () => { hintLevel.set(key, visible + 1); renderReading(); };
  } else if (!visibleSolution.has(key)) {
    $('#reading').innerHTML = '<div class="solution-gate"><h2>Свериться с разбором</h2><p>Здесь полное объяснение и авторский код. Твой черновик останется в редакторе.</p><button id="show-solution">Открыть разбор</button></div>';
    $('#show-solution').onclick = () => { visibleSolution.add(key); renderReading(); };
  } else $('#reading').innerHTML = renderMarkdown(task.solution || 'Разбор находится в файлах авторского курса.');
  $('#reading').querySelectorAll('a').forEach(a => {
    const href = a.getAttribute('href') || '';
    if (/^https?:/.test(href)) { a.target = '_blank'; a.rel = 'noopener noreferrer'; return; }
    if (href.startsWith('#')) return;
  });
}
function openMaterial(href) {
  const clean = href.split('#')[0];
  if(clean.split('/').at(-1)==='lecture.md'){tab='lecture';renderReading();$('#reader-scroll').scrollTop=0;return;}
  if(clean.includes('assignments/')&&clean.endsWith('/'+lesson.id+'.md')){tab='assignment';renderReading();$('#reader-scroll').scrollTop=0;return;}
  const file = lesson.files.find(f => f.path.endsWith(clean.replace(/^(\.\.\/)+/, '').replace(/^\.\//, '')) || f.path.endsWith('/' + clean.split('/').at(-1)));
  if (file) { activePath = file.path; renderFiles(); mobileCode = true; $('.shell').classList.add('mobile-code'); return; }
  const targetTask = lesson.tasks.find(t => clean.includes(t.id));
  if (targetTask) { tab = clean.includes('hints') ? 'hint' : clean.includes('solutions') ? 'solution' : 'assignment'; location.hash = route(course.id, lesson.id, targetTask.id); renderReading(); return; }
  const doc = course.documents[clean.split('/').at(-1)];
  if (doc) { $('#reading').innerHTML = renderMarkdown(doc); $('#reader-scroll').scrollTop = 0; return; }
  toast('Материал относится к локальному окружению курса. Основной текст и задания доступны во вкладках кабинета.');
}
function renderFiles() {
  viewingAccepted=false;
  $('#accepted-version').textContent='Зачтённая версия';
  const paths = [...new Set([...task.files, ...lesson.files.filter(f => /\/examples\//.test(f.path) && !f.path.endsWith('go.mod')).map(f => f.path)])];
  if (!lesson.files.some(f => f.path === activePath)) activePath = paths[0];
  // Links from text may open a read-only fixture or contract outside the initial tree.
  if (lesson.files.some(f => f.path === activePath) && !paths.includes(activePath)) paths.push(activePath);
  $('#file-tree').innerHTML = `<div class="file-tree-head">${escape(task.id)} / ФАЙЛЫ</div>${paths.map(path => { const f = lesson.files.find(f => f.path === path); return `<button class="file-link ${path === activePath ? 'active' : ''}" data-file="${escape(path)}" title="${escape(path)}"><span class="file-type">${path.endsWith('.py') ? 'py' : path.endsWith('.go') ? 'go' : '≡'}</span><span>${escape(path.split('/').at(-1))}</span>${!f?.editable ? '<span class="readonly" title="Только чтение">○</span>' : ''}</button>`; }).join('')}`;
  document.querySelectorAll('[data-file]').forEach(b => b.onclick = () => { activePath = b.dataset.file; renderFiles(); });
  const file = lesson.files.find(f => f.path === activePath);
  if (!file) return;
  $('#active-file').textContent = file.path.replace(`lectures/${lesson.id}/`, '');
  $('#reset-file').disabled = !file.editable;
  $('#preview-markdown').hidden = !file.path.endsWith('.md');
  $('#accepted-version').hidden = !store.completed(course.id, task.id)?.files?.[file.path];
  openEditor($('#editor-host'), course.id, file, saved => { $('#editor-save').textContent = saved ? '● Черновик сохранён' : '● Ошибка сохранения'; if ($('#review-stale')) $('#review-stale').hidden = !isStale(getReview(course.id, task.id), store.acceptedFiles(lesson, task)); });
  updateBusy();
}
function updateConsole() { if ($('#console-output')) { $('#console-output').textContent = log; $('#console-output').className = 'console-output ' + logKind; $('#console-state').textContent = logStatus; } }
function updateBusy() { if ($('#run-code')) { $('#run-code').disabled = busy || viewingAccepted; $('#check-code').disabled = busy || viewingAccepted; for (const id of ['start-review', 'resume-review', 'mark-manual']) if ($('#'+id)) $('#'+id).disabled = busy; $('#stop-code').hidden = !busy; } }
async function acceptResult(courseId, taskId, files, kind, savedCommit=null, savedTime=undefined) {
  const record = store.accept(courseId, taskId, files, kind, savedTime);
  toast(!record.persisted ? 'Зачёт получен, но хранилище браузера недоступно. Скачай резервную копию или сохрани в GitHub.' : kind === 'manual' ? 'Отчёт отмечен выполненным. Версия сохранена.' : 'Задание решено. Зачтённая версия сохранена.');
  // Update progress without recreating the editor or losing cursor/undo state.
  const c = catalogue.find(c => c.id === courseId);
  if (course?.id === courseId) {
    const p = progress(c); $('.course-progress span').style.width = p.percent + '%'; $('.course-progress').setAttribute('aria-valuenow', String(p.percent)); $('.progress-caption').innerHTML = `<span>${p.done} из ${p.total} заданий</span><span>${p.percent}%</span>`;
    document.querySelector(`[data-task="${taskId}"]`)?.classList.add('solved');
    if ($('#accepted-version')) $('#accepted-version').hidden = false;
  }
  try { if (!store.QA_MODE && await store.syncFolder(courseId, record)) toast('Решение сохранено в папку репозитория.'); } catch (e) { toast(e.message, 9000); }
  if (store.QA_MODE) return;
  if (savedCommit) {
    toast('Зачтённое решение уже сохранено в GitHub Actions.');
    if ($('#save-status')) $('#save-status').innerHTML = '<span class="live-dot"></span>Сохранено в GitHub';
  } else if (gh.isConnected()) {
    try { await gh.commitProgress(); toast('Зачтённые решения закоммичены в GitHub.'); if ($('#save-status')) $('#save-status').innerHTML = '<span class="live-dot"></span>Сохранено в GitHub'; }
    catch (e) { toast('Код сохранён в браузере. GitHub: ' + e.message, 10000); }
  }
}
async function run(action, resume = null) {
  if (!lesson || busy || (action === 'check' && task.kind === 'manual')) return;
  const originCourse = course.id, originTask = task.id, originKind = task.kind;
  const allFiles = store.snapshot(lesson), files = resume?.files || Object.fromEntries(task.files.filter(p => p in allFiles).map(p => [p, allFiles[p]])), accepted = { ...files };
  const reviewing = action === 'review';
  if (reviewing && task.kind !== 'manual') return;
  if (reviewing && !resume && task.files.filter(p => p.endsWith('.md') && p in files).every(p => files[p].trim() === lesson.files.find(f => f.path === p).content.trim())) { toast('Сначала заполни письменный отчёт в редакторе.'); return; }
  if (reviewing && Object.values(files).reduce((n, text) => n + text.length, 0) > 14000) { toast('Для AI-проверки сократи отчёт и скрипты до 14 000 символов.', 9000); return; }
  if (reviewing && !gh.isConnected()) { toast('Подключи GitHub через «Окружение», затем нажми «Проверить с AI».', 9000); openSettings(); return; }
  if (resume?.repo && resume.repo !== gh.github.repo) { toast('Подключи тот же репозиторий: ' + resume.repo); return; }
  busy = true; log = 'Подготавливаю запуск…'; logKind = ''; logStatus = 'В РАБОТЕ'; updateConsole(); updateBusy();
  try {
    const result = await runtime.execute({ lesson, task: task.id, files, action, active: activePath, ...(resume?.job ? {resumeJob: resume.job} : {}) }, text => { log = text; updateConsole(); }, job => {
      if (reviewing) { saveReview(originCourse, originTask, { job, repo: gh.github.repo, files, time: new Date().toISOString() }); if (course?.id === originCourse && task?.id === originTask) { tab = 'review'; renderReading(); } }
    });
    if (reviewing) {
      const record = result.review ? result : { error: result.log || 'Проверка не завершена.', files };
      saveReview(originCourse, originTask, { ...record, repo: gh.github.repo, workflow: result.workflow });
      if (course?.id === originCourse && task?.id === originTask) { tab = 'review'; renderReading(); }
      log = result.log; logKind = result.review ? '' : 'error'; logStatus = result.review ? 'AI-РАЗБОР ГОТОВ' : 'ОШИБКА AI'; return;
    }
    log = `${originCourse.toUpperCase()} / ${originTask}\n\n` + (result.log || (result.passed ? 'Все проверки пройдены.' : 'Программа завершилась без вывода.')); logKind = result.passed ? 'success' : result.status === 'ran' ? '' : 'error'; logStatus = result.passed ? 'PASS' : result.status === 'ran' ? 'ЗАВЕРШЕНО' : 'НЕ ЗАЧТЕНО';
    if (result.passed && action === 'check') await acceptResult(originCourse, originTask, accepted, originKind, result.commit, result.acceptedAt);
  } catch (error) { log = error.message; logKind = 'error'; logStatus = 'ОСТАНОВЛЕНО'; }
  finally { busy = false; updateConsole(); updateBusy(); }
}
async function navigate() {
  const generation = ++routeGeneration;
  const match = location.hash.match(/^#\/course\/(qa|rd|go)\/(\d{2}|project-[a-z]+)(?:\/([\w-]+))?$/);
  if (!match) { course = lesson = task = null; render(); return; }
  const selectedCourse = catalogue.find(c => c.id === match[1]);
  if (!selectedCourse?.lessons.some(l => l.id === match[2])) { location.hash = '#/'; return; }
  const key = `${match[1]}/${match[2]}`;
  try {
    if (!cache.has(key)) { const response = await fetch(`./data/${key}.json?v=20261211-assert1`); if (!response.ok) throw Error(`Не удалось загрузить лекцию (${response.status}).`); cache.set(key, await response.json()); }
    if (generation !== routeGeneration) return;
    const next = cache.get(key), selectedTask = next.tasks.find(t => t.id === match[3]) || next.tasks[0];
    const changed = lesson?.id !== next.id || course?.id !== selectedCourse.id;
    if (changed) tab = match[3] ? 'assignment' : 'lecture';
    course = selectedCourse; lesson = next; task = selectedTask; activePath = task.files[0];
    store.remember(location.hash); navHidden = innerWidth <= 850 || navHidden; document.title = `${shortTitle(lesson.title)} — Практика`; render();
  } catch (error) { if (generation !== routeGeneration) return; $('#app').innerHTML = `<main class="error-page"><h1>Лекция не загрузилась</h1><p>${escape(error.message)}</p><a href="#/">К списку курсов</a></main>`; }
}
function openSettings() {
  const s = runtime.runtimeSettings(); $('#backend-url').value = s.url; $('#backend-token').value = s.token; $('#prefer-server').checked = s.preferServer; $('#github-repo').value = gh.github.repo; $('#github-token').value = gh.github.token; $('#github-backend-url').value = gh.backendUrl(); $('#settings').showModal();
}
function bindSettings() {
  $('#export-state').onclick = store.downloadBackup;
  $('#import-state').onclick = () => $('#import-file').click();
  $('#import-file').onchange = async e => { try { const file = e.target.files[0]; if (!file || file.size > 6000000) throw Error('Размер копии должен быть меньше 6 МБ.'); store.mergeState(JSON.parse(await file.text())); toast('Сохранения объединены. Существующие черновики сохранены.'); render(); } catch (error) { toast(error.message); } finally { e.target.value = ''; } };
  $('#connect-folder').onclick = async () => { try { $('#folder-status').textContent = 'Подключена папка: ' + await store.connectFolder(); } catch (e) { if (e.name !== 'AbortError') $('#folder-status').textContent = e.message; } };
  $('#save-settings').onclick = () => { try { runtime.configureRuntime($('#backend-url').value.trim(), $('#backend-token').value, $('#prefer-server').checked); toast('Окружение сохранено.'); $('#settings').close(); render(); } catch (e) { $('#backend-status').textContent = e.message; } };
  $('#test-backend').onclick = async () => { try { runtime.configureRuntime($('#backend-url').value.trim(), $('#backend-token').value, $('#prefer-server').checked); $('#backend-status').textContent = 'Подключаюсь…'; await runtime.health(); $('#backend-status').textContent = 'Сервер доступен.'; } catch (e) { $('#backend-status').textContent = e.message; } };
  const githubConfig = () => {
    if (gh.github.backend) {
      if ($('#github-repo').value.trim() !== gh.github.repo) throw Error('Backend подключён к ' + gh.github.repo + '. Для другого репозитория подключи GitHub напрямую.');
      return;
    }
    gh.configure($('#github-repo').value.trim(), $('#github-token').value);
  };
  $('#connect-github-backend').onclick = async () => {
    try {
      $('#github-status').textContent = 'Заверши подключение в открывшемся окне backend…';
      await gh.connectBackend($('#github-backend-url').value.trim());
      $('#github-repo').value = gh.github.repo; $('#github-token').value = '';
      $('#github-status').textContent = 'GitHub подключён через backend. Токен хранится на сервере. Оставь его окно открытым.';
    } catch (e) { $('#github-status').textContent = e.message; }
  };
  $('#disconnect-github-backend').onclick = () => { gh.disconnectBackend(); $('#github-status').textContent = 'Backend отключён.'; };
  $('#connect-github').onclick = async () => { try { gh.configure($('#github-repo').value.trim(), $('#github-token').value); const repo = await gh.api(''); if (!repo) throw Error('Репозиторий не найден или нет доступа к нему. Проверь имя и доступ токена.'); if (!repo.permissions?.push) throw Error('Нужны права на запись Contents и запуск Actions.'); $('#github-status').textContent = `Подключён ${gh.github.repo}. Решения будут сохраняться в ветке tech-progress.`; } catch (e) { $('#github-status').textContent = e.message; } };
  $('#restore-github').onclick = async () => { try { githubConfig(); $('#github-status').textContent = await gh.restoreGithub() ? 'Решения загружены. Текущие черновики сохранены.' : 'Зачтённых решений в репозитории пока нет.'; render(); } catch (e) { $('#github-status').textContent = e.message; } };
  $('#sync-github').onclick = async () => { try { githubConfig(); $('#github-status').textContent = 'Сохраняю…'; const url = await gh.commitProgress(); $('#github-status').replaceChildren(Object.assign(document.createElement('a'), { href: url, textContent: 'Решения сохранены. Открыть коммит ↗', target: '_blank', rel: 'noopener noreferrer' })); } catch (e) { $('#github-status').textContent = e.message; } };
  $('#cancel-reset').onclick = () => $('#confirm').close();
  $('#confirm-reset').onclick = () => { const file = currentFile(); if (file?.editable) replaceValue(file.content); $('#confirm').close(); };
  store.restoreFolder().then(name => { if (name) $('#folder-status').textContent = 'Последняя папка: ' + name; });
}
async function init() {
  bindSettings();
  try { const response = await fetch('./data/catalogue.json?v=20261211-assert1'); if (!response.ok) throw Error('Каталог недоступен.'); catalogue = await response.json(); await navigate(); }
  catch (error) { $('#app').innerHTML = `<main class="error-page"><h1>Не удалось открыть мастерскую</h1><p>${escape(error.message)}</p><button onclick="location.reload()">Повторить</button></main>`; }
  window.addEventListener('hashchange', navigate);
  window.addEventListener('tech-check', () => run(task?.kind === 'manual' ? 'review' : 'check')); window.addEventListener('tech-run', () => run('run'));
  window.addEventListener('storage-failed', () => { toast('Не удалось сохранить в браузере. Скачай резервную копию в настройках.', 15000); if ($('#save-status')) $('#save-status').textContent = 'Ошибка сохранения'; });
  document.addEventListener('keydown', e => {
    if ($('#settings').open || $('#confirm').open) return;
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.defaultPrevented) { e.preventDefault(); run(task?.kind === 'manual' ? 'review' : 'check'); }
    else if (e.shiftKey && e.key === 'Enter' && !e.defaultPrevented && document.activeElement?.tagName !== 'BUTTON') { e.preventDefault(); run('run'); }
    else if (e.key === 'Escape' && readerOnly) toggleReading();
  });
  window.addEventListener('beforeunload', e => { if (busy) { e.preventDefault(); e.returnValue = ''; } });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true }); else init();
