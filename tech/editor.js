import { draft, saveDraft } from './storage.js?v=20261210-final';
let editor, model, active, course, currentHost;
let onChange = () => {};
let serial = 0;
function language(path) { return path.endsWith('.py') ? 'python' : path.endsWith('.go') ? 'go' : path.endsWith('.md') ? 'markdown' : path.endsWith('.json') ? 'json' : path.endsWith('.sql') ? 'sql' : path.endsWith('.html') ? 'html' : 'plaintext'; }
function monacoReady() {
  return new Promise((resolve, reject) => {
    if (window.monaco?.editor) return resolve(window.monaco);
    if (!window.require?.config) return reject(Error('Monaco недоступен'));
    window.MonacoEnvironment = { getWorkerUrl: () => URL.createObjectURL(new Blob([`self.MonacoEnvironment={baseUrl:'https://cdn.jsdelivr.net/npm/monaco-editor@0.52.2/min/'};importScripts('https://cdn.jsdelivr.net/npm/monaco-editor@0.52.2/min/vs/base/worker/workerMain.js');`], { type: 'text/javascript' })) };
    window.require.config({ paths: { vs: 'https://cdn.jsdelivr.net/npm/monaco-editor@0.52.2/min/vs' } });
    const timer = setTimeout(() => reject(Error('Monaco долго загружается')), 18000);
    window.require(['vs/editor/editor.main'], () => { clearTimeout(timer); resolve(window.monaco); }, error => { clearTimeout(timer); reject(error); });
  });
}
export function disposeEditor() { serial++; editor?.dispose(); model?.dispose(); editor = model = null; active = null; currentHost = null; }
export async function openEditor(host, selectedCourse, file, change) {
  disposeEditor();
  const ticket = serial;
  active = file; course = selectedCourse; currentHost = host; onChange = change;
  const fallback = document.createElement('textarea'); fallback.spellcheck = false; fallback.setAttribute('aria-label', `Редактор ${file.path}`); fallback.value = file.editable ? draft(course, file.path, file.content) : file.content; fallback.readOnly = !file.editable;
  fallback.addEventListener('input', () => { if (file.editable) { change(saveDraft(selectedCourse, file.path, fallback.value)); } });
  fallback.addEventListener('keydown', e => {
    if (e.key === 'Tab' && !e.shiftKey && file.editable) { e.preventDefault(); const pos = fallback.selectionStart; fallback.setRangeText('    ', pos, fallback.selectionEnd, 'end'); fallback.dispatchEvent(new Event('input')); }
  });
  host.replaceChildren(fallback);
  try {
    const m = await monacoReady();
    if (serial !== ticket || currentHost !== host || !host.isConnected) return;
    m.editor.defineTheme('workshop', { base: 'vs-dark', inherit: true, rules: [{ token: 'comment', foreground: '74846B', fontStyle: 'italic' }, { token: 'keyword', foreground: 'C7C181' }, { token: 'string', foreground: 'AEC993' }, { token: 'number', foreground: 'D6B38F' }], colors: { 'editor.background': '#202623', 'editor.foreground': '#D7DFD0', 'editorLineNumber.foreground': '#596650', 'editorLineNumber.activeForeground': '#BECAA9', 'editorCursor.foreground': '#DCD473', 'editor.lineHighlightBackground': '#29322A', 'editor.selectionBackground': '#46523C', 'editorIndentGuide.background1': '#303B2F' } });
    const value = fallback.value;
    host.replaceChildren();
    const mount = document.createElement('div'); mount.className = 'monaco-host'; host.append(mount);
    model = m.editor.createModel(value, language(file.path));
    editor = m.editor.create(mount, { model, theme: 'workshop', automaticLayout: true, fontFamily: '"IBM Plex Mono", monospace', fontSize: 12, lineHeight: 22, minimap: { enabled: false }, scrollBeyondLastLine: false, padding: { top: 18, bottom: 20 }, readOnly: !file.editable, tabSize: 4, wordWrap: 'off', renderLineHighlight: 'line', lineNumbersMinChars: 3, glyphMargin: false, folding: true, overviewRulerLanes: 0, bracketPairColorization: { enabled: true }, accessibilitySupport: 'auto', ariaLabel: `Редактор ${file.path}`, stickyScroll: { enabled: false } });
    model.onDidChangeContent(() => { if (file.editable) { change(saveDraft(selectedCourse, file.path, model.getValue())); } });
    editor.addCommand(m.KeyMod.CtrlCmd | m.KeyCode.Enter, () => window.dispatchEvent(new CustomEvent('tech-check')));
    editor.addCommand(m.KeyMod.Shift | m.KeyCode.Enter, () => window.dispatchEvent(new CustomEvent('tech-run')));
    editor.onDidChangeCursorPosition(e => { const status = document.querySelector('#cursor'); if (status) status.textContent = `Ln ${e.position.lineNumber}, Col ${e.position.column}`; });
  } catch { /* The accessible textarea remains a functional editor when CDN fails. */ }
}
export function replaceValue(value) { if (model) model.setValue(value); else { const el = currentHost?.querySelector('textarea'); if (el) { el.value = value; el.dispatchEvent(new Event('input')); } } }
export function currentFile() { return active; }
