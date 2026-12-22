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

  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const digits = (n) => document.documentElement.lang === 'en' ? n : String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d]);
  const YOUTUBE = 'https://www.youtube-nocookie.com';

  const player = (link, more = '') => {
    const frame = document.createElement('iframe');
    frame.src = `${YOUTUBE}/embed/${link.dataset.video}?autoplay=1&rel=0${more}`;
    frame.title = link.dataset.title;
    frame.allow = 'autoplay; encrypted-media; picture-in-picture';
    frame.allowFullscreen = true;
    frame.className = 'video';
    return frame;
  };

  // The full screen for a page's reviews: a swipe beside the video, an arrow or the video's end brings the next.
  const viewer = document.querySelector('.viewer');
  const reel = () => [...document.querySelectorAll('[data-reel] [data-video]')];
  let at = 0;
  const show = (n, from = 0) => {
    const videos = reel();
    at = n;
    const frame = player(videos[at], '&enablejsapi=1');
    // Asks YouTube to say when the video ends.
    frame.addEventListener('load', () => frame.contentWindow.postMessage('{"event":"listening"}', YOUTUBE));
    viewer.querySelector('.screen').replaceChildren(frame);
    const who = videos[at].closest('.review').querySelector('.who').cloneNode(true);
    viewer.querySelector('.whose').replaceChildren(who);
    viewer.querySelector('[data-at]').textContent = `${digits(at + 1)} / ${digits(videos.length)}`;
    const [back, on] = viewer.querySelectorAll('[data-step]');
    back.disabled = at === 0;
    on.disabled = at === videos.length - 1;
    viewer.querySelector('.how').hidden = videos.length < 2;
    if (from && !calm) [frame, who].forEach((el) => el.animate([{ transform: `translateX(${from * 60}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], 220));
  };
  const step = (by) => reel()[at + by] && show(at + by, by);
  if (viewer) {
    viewer.addEventListener('click', (e) => {
      const button = e.target.closest('button');
      if (button?.dataset.step) step(Number(button.dataset.step));
      else if (button) viewer.close();
    });
    viewer.addEventListener('close', () => viewer.querySelector('.screen').replaceChildren());
    viewer.addEventListener('keydown', (e) => {
      const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (by) step(by);
    });
    let finger = null;
    viewer.addEventListener('touchstart', (e) => (finger = e.touches.length === 1 ? e.touches[0] : null), { passive: true });
    viewer.addEventListener('touchend', (e) => {
      if (!finger) return;
      const x = e.changedTouches[0].clientX - finger.clientX;
      const y = e.changedTouches[0].clientY - finger.clientY;
      finger = null;
      if (Math.abs(x) > 45 && Math.abs(x) > Math.abs(y) * 1.5) step(x < 0 ? 1 : -1);
    });
    addEventListener('message', (e) => {
      if (e.origin !== YOUTUBE || e.source !== viewer.querySelector('iframe')?.contentWindow) return;
      try {
        if (JSON.parse(e.data).info?.playerState === 0) step(1);
      } catch { /* not about the video */ }
    });
    const all = document.querySelector('[data-play-all]');
    if (all) {
      all.hidden = false;
      all.addEventListener('click', () => { viewer.showModal(); show(0); });
    }
  }

  // A video plays in its place, a review in the full screen; YouTube is contacted for it only then.
  document.addEventListener('click', (e) => {
    const link = e.target.closest('[data-video]');
    if (!link || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    if (viewer && link.closest('[data-reel]')) {
      viewer.showModal();
      return show(reel().indexOf(link));
    }
    const frame = player(link);
    link.replaceWith(frame);
    frame.focus();
  });

  // Cards in a row: arrows for a mouse, and a line that shows how far along they are.
  document.querySelectorAll('.slider').forEach((slider) => {
    const rail = slider.querySelector('.rail');
    const turns = slider.querySelector('.turns');
    const along = slider.querySelector('.along');
    const [back, on] = turns.children;
    const mark = () => {
      const room = rail.scrollWidth - rail.clientWidth;
      turns.hidden = along.hidden = room < 2;
      back.disabled = rail.scrollLeft < 2;
      on.disabled = rail.scrollLeft > room - 2;
      along.firstElementChild.style.width = `${(rail.clientWidth / rail.scrollWidth) * 100}%`;
      along.firstElementChild.style.marginLeft = `${(rail.scrollLeft / rail.scrollWidth) * 100}%`;
    };
    turns.addEventListener('click', (e) => {
      const button = e.target.closest('button');
      if (!button) return;
      const card = rail.children[1].offsetLeft - rail.children[0].offsetLeft;
      const by = Math.max(1, Math.floor(rail.clientWidth / card)) * card;
      rail.scrollBy({ left: by * button.dataset.by, behavior: calm ? 'auto' : 'smooth' });
    });
    rail.addEventListener('scroll', mark, { passive: true });
    new ResizeObserver(mark).observe(rail);
  });

  // The ga design: once its header has scrolled away, the menu that stays carries the college's name.
  const strip = document.querySelector('.strip');
  if (strip) new IntersectionObserver(([e]) => strip.classList.toggle('on', !e.isIntersecting)).observe(document.querySelector('.top'));

  // Someone is reading: a finger leaves its :hover behind, so only a mouse counts.
  const mouse = matchMedia('(hover: hover)').matches;
  const held = (texts) => document.hidden || texts.some((t) => (mouse && t.matches(':hover')) || t.matches(':focus-visible') || t.querySelector(':focus-visible'));

  // Its news: one line at a time. A line too long for the screen slides along to its end.
  const news = document.querySelector('.news');
  if (news) {
    const lines = [...news.querySelectorAll('li')];
    const flip = news.querySelector('.flip');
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
