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

  // The ga design: once its header has scrolled away, the menu that stays carries the college's name.
  const strip = document.querySelector('.strip');
  if (strip) new IntersectionObserver(([e]) => strip.classList.toggle('on', !e.isIntersecting)).observe(document.querySelector('.top'));

  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Someone is reading: a finger leaves its :hover behind, so only a mouse counts.
  const mouse = matchMedia('(hover: hover)').matches;
  const held = (texts) => document.hidden || texts.some((t) => (mouse && t.matches(':hover')) || t.matches(':focus-visible') || t.querySelector(':focus-visible'));

  // Its news: one line at a time. A line too long for the screen slides along to its end.
  const news = document.querySelector('.news');
  if (news) {
    const lines = [...news.querySelectorAll('li')];
    const flip = news.querySelector('.flip');
    const digits = (n) => document.documentElement.lang === 'en' ? n : String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d]);
    let at = 0;
    let timer;
    const show = (n) => {
      const last = lines[at];
      at = (n + lines.length) % lines.length;
      lines.forEach((line) => line.classList.remove('off'));
      last.classList.remove('on');
      if (last !== lines[at]) last.classList.add('off');
      lines[at].classList.add('on');
      if (flip) flip.querySelector('i').textContent = digits(at + 1);
      if (calm) return;
      const text = lines[at].firstElementChild;
      const over = Math.max(0, text.scrollWidth - lines[at].clientWidth);
      text.getAnimations().forEach((a) => a.cancel());
      if (over) text.animate([{ transform: 'none' }, { transform: `translateX(-${over}px)` }], { delay: 1500, duration: over * 25, fill: 'forwards' });
      clearTimeout(timer);
      if (lines.length > 1) timer = setTimeout(next, over ? 3500 + over * 25 : 4500);
    };
    const next = () => (held(lines) ? (timer = setTimeout(next, 1000)) : show(at + 1));
    flip?.addEventListener('click', (e) => {
      const button = e.target.closest('button');
      if (button) show(at + Number(button.dataset.flip));
    });
    if (flip) flip.hidden = false;
    if (!calm) news.classList.add('rolls');
    document.fonts.ready.then(() => show(0));
  }

  // Its big picture: the next one every seven seconds. The pause button stills all of its movement.
  const stage = document.querySelector('[data-slides]');
  if (stage) {
    const deck = stage.querySelector('.deck');
    const cards = [...deck.querySelectorAll('.card')];
    const pictures = [...stage.querySelectorAll('.shots-behind img')];
    const ticks = [...deck.querySelectorAll('.ticks i')];
    const pause = deck.querySelector('[data-pause]');
    const words = [pause.getAttribute('aria-label'), pause.dataset.play];
    let at = 0;
    let still = calm;
    let timer;
    const wait = (ms) => {
      clearTimeout(timer);
      if (!still && cards.length > 1) timer = setTimeout(() => (held(cards) ? wait(1000) : show(at + 1)), ms);
    };
    const show = (n) => {
      at = (n + cards.length) % cards.length;
      cards.forEach((card, i) => (card.hidden = i !== at));
      ticks.forEach((tick, i) => tick.classList.toggle('on', i === at));
      const own = pictures.find((p) => p.dataset.for === String(at)) ?? pictures.find((p) => !p.dataset.for);
      pictures.forEach((p) => p.classList.toggle('on', p === own));
      wait(7000);
    };
    const label = () => {
      stage.classList.toggle('still', still);
      pause.setAttribute('aria-label', words[Number(still)]);
    };
    deck.addEventListener('click', (e) => {
      const button = e.target.closest('button');
      if (!button) return;
      if (button === pause) {
        still = !still;
        label();
        show(at);
      } else show(at + Number(button.dataset.turn));
    });
    label();
    wait(7000);
    deck.querySelectorAll('.ticks, .turn').forEach((el) => (el.hidden = false));
    pause.hidden = calm && cards.length < 2;
  }
})();
