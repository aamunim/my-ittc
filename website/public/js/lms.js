// The LMS in Staff only: its colours, and the panel that opens beside a page.
(() => {
  const root = document.documentElement;
  const flip = document.querySelector('[data-theme-flip]');
  if (flip) {
    const show = () => flip.setAttribute('aria-pressed', String(root.dataset.theme === 'dark'));
    flip.addEventListener('click', () => {
      const dark = root.dataset.theme !== 'dark';
      if (dark) root.dataset.theme = 'dark';
      else delete root.dataset.theme;
      show();
      try {
        localStorage.setItem('ittc-lms', dark ? 'dark' : 'light');
      } catch {}
    });
    show();
  }

  // A link with data-pane shows its page beside this one; when that does not work, it is a link like any other.
  const pane = document.getElementById('pane');
  if (!pane) return;
  const inside = pane.querySelector('[data-in]');
  let from = null;
  let turn = 0;
  const shut = () => {
    if (pane.hidden) return;
    turn++;
    pane.hidden = true;
    from?.setAttribute('aria-expanded', 'false');
    if (from?.isConnected) from.focus({ preventScroll: true });
    from = null;
  };
  const open = async (link) => {
    const mine = ++turn;
    from?.setAttribute('aria-expanded', 'false');
    from = link;
    link.setAttribute('aria-expanded', 'true');
    inside.innerHTML = `<p class="in muted" role="status">${window.ittcText('Opening…')}</p>`;
    pane.hidden = false;
    inside.focus({ preventScroll: true });
    try {
      const answer = await fetch(link.href, { headers: { 'X-Requested-With': 'XMLHttpRequest', Accept: 'text/html, application/json' } });
      if (!answer.ok || answer.redirected) throw new Error();
      const html = await answer.text();
      if (mine === turn) inside.innerHTML = html;
    } catch {
      if (mine === turn) location.href = link.href;
    }
  };
  document.addEventListener('click', (e) => {
    const link = e.target.closest('a[data-pane]');
    if (link && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      e.preventDefault();
      if (link === from) shut();
      else open(link);
    } else if (e.target.closest('[data-shut]') || !pane.contains(e.target)) shut();
  });
  document.addEventListener('keydown', (e) => e.key === 'Escape' && !document.querySelector('dialog[open]') && shut());
})();
