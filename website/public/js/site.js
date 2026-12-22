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

  // The home page's slides (ga): every seven seconds, unless paused, pointed at or not wanted.
  const stage = document.querySelector('[data-slides]');
  const turn = stage?.querySelector('.turn');
  if (turn) {
    const cards = [...stage.querySelectorAll('.deck > :not(.turn)')];
    const pictures = [...stage.querySelectorAll('.shots-behind img')];
    const ticks = turn.querySelectorAll('i');
    const pause = turn.querySelector('[data-pause]');
    const deck = stage.querySelector('.deck');
    let at = 0;
    let still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const show = (n) => {
      at = (n + cards.length) % cards.length;
      cards.forEach((card, i) => (card.hidden = i !== at));
      ticks.forEach((tick, i) => tick.classList.toggle('on', i === at));
      const own = pictures.find((p) => p.dataset.for === String(at)) ?? pictures.find((p) => !p.dataset.for);
      pictures.forEach((p) => p.classList.toggle('on', p === own));
    };
    const label = () => {
      pause.classList.toggle('still', still);
      pause.setAttribute('aria-label', still ? 'চালান' : 'থামান');
    };
    turn.addEventListener('click', (e) => {
      const button = e.target.closest('button');
      if (!button) return;
      if (button === pause) still = !still;
      else {
        still = true;
        show(at + Number(button.dataset.turn));
      }
      label();
    });
    setInterval(() => {
      if (!still && !document.hidden && !deck.matches(':hover') && !deck.querySelector(':focus-visible')) show(at + 1);
    }, 7000);
    label();
    turn.hidden = false;
  }
})();
