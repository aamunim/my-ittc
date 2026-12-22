(() => {
  const burger = document.querySelector('.burger');
  const nav = document.getElementById('nav');
  burger?.addEventListener('click', () => {
    burger.setAttribute('aria-expanded', String(nav.classList.toggle('open')));
  });

  const close = (except) => nav?.querySelectorAll('details[open]').forEach((d) => d !== except && (d.open = false));
  document.addEventListener('click', (e) => close(e.target.closest('details')));
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const open = nav?.querySelector('details[open]');
    if (open) {
      open.open = false;
      open.querySelector('summary').focus();
    }
  });

  // A video plays in its place; YouTube is contacted for it only then.
  document.addEventListener('click', (e) => {
    const link = e.target.closest('[data-video]');
    if (!link || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    const frame = document.createElement('iframe');
    frame.src = `https://www.youtube-nocookie.com/embed/${link.dataset.video}?autoplay=1&rel=0`;
    frame.title = link.dataset.title;
    frame.allow = 'autoplay; encrypted-media; picture-in-picture';
    frame.allowFullscreen = true;
    frame.className = 'video';
    link.replaceWith(frame);
    frame.focus();
  });
})();
