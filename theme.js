// Shared by the TCS library and the Tech workspace. Applied before CSS paints.
(() => {
  let theme = 'dark';
  try { const saved = localStorage.getItem('self-taught.theme'); if (['light', 'dark'].includes(saved)) theme = saved; } catch {}
  document.documentElement.dataset.theme = theme;
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-theme-toggle]');
    if (!button) return;
    theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('self-taught.theme', theme); } catch {}
    const color = theme === 'dark' ? '#181e1c' : '#f6f5f0';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
  });
})();
