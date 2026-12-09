const escape = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let parser;
export function renderMarkdown(text) {
  if (!window.markdownit || !window.DOMPurify) return `<pre>${escape(text)}</pre>`;
  if (!parser) {
    parser = window.markdownit({ html: false, linkify: true, breaks: false, typographer: false });
    parser.inline.ruler.before('escape', 'math_inline', (state, silent) => {
      const start = state.pos;
      let closing, offset;
      if (state.src.startsWith('\\(', start)) { closing = '\\)'; offset = 2; }
      else if (state.src[start] === '$' && state.src[start + 1] !== '$' && !/\s/.test(state.src[start + 1] || ' ')) { closing = '$'; offset = 1; }
      else return false;
      let end = state.src.indexOf(closing, start + offset);
      while (end !== -1 && state.src[end - 1] === '\\') end = state.src.indexOf(closing, end + closing.length);
      if (end === -1) return false;
      if (!silent) { const token = state.push('math_inline', 'math', 0); token.content = state.src.slice(start + offset, end); }
      state.pos = end + closing.length;
      return true;
    });
    parser.block.ruler.before('fence', 'math_block', (state, start, end, silent) => {
      const lineStart = state.bMarks[start] + state.tShift[start];
      const first = state.src.slice(lineStart, state.eMarks[start]).trim();
      if (!first.startsWith('$$') && !first.startsWith('\\[')) return false;
      const open = first.startsWith('$$') ? '$$' : '\\[';
      const close = open === '$$' ? '$$' : '\\]';
      let content = first.slice(open.length), current = start;
      let pos = content.indexOf(close);
      while (pos < 0 && current + 1 < end) { current++; content += '\n' + state.src.slice(state.bMarks[current] + state.tShift[current], state.eMarks[current]); pos = content.indexOf(close); }
      if (pos < 0) return false;
      if (silent) return true;
      const token = state.push('math_block', 'math', 0); token.block = true; token.content = content.slice(0, pos); token.map = [start, current + 1]; state.line = current + 1;
      return true;
    }, { alt: ['paragraph', 'reference', 'blockquote', 'list'] });
    const math = (tokens, index, displayMode) => {
      const tex = tokens[index].content;
      if (!window.katex) return `<code>${escape(tex)}</code>`;
      try { return window.katex.renderToString(tex, { displayMode, throwOnError: true, trust: false, strict: 'ignore' }); }
      catch { return `<code class="math-error" title="Не удалось отрисовать формулу">${escape(tex)}</code>`; }
    };
    parser.renderer.rules.math_inline = (t, i) => math(t, i, false);
    parser.renderer.rules.math_block = (t, i) => math(t, i, true);
  }
  return DOMPurify.sanitize(parser.render(text), { ADD_TAGS: ['math', 'semantics', 'annotation', 'mrow', 'mi', 'mo', 'mn', 'msup', 'msub', 'mfrac', 'mtext', 'mspace', 'mstyle', 'mover', 'munder', 'munderover', 'mtable', 'mtr', 'mtd'], ADD_ATTR: ['encoding', 'display', 'xmlns'] });
}
