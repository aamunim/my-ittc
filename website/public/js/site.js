(() => {
  const burger = document.querySelector('.burger');
  const menu = document.getElementById('menu'); // of the Gold design
  const nav = menu ?? document.getElementById('nav');
  if (!menu) burger?.addEventListener('click', () => {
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

  if (menu) {
    const wide = matchMedia('(min-width: 1181px)');
    const groups = [...menu.querySelectorAll('details')];
    const line = menu.querySelector('.glide');
    const rest = menu.querySelector('.ways > [aria-current]') ?? menu.querySelector('.here > summary');
    const under = (el) => {
      line.style.opacity = el ? 1 : 0;
      if (!el) return;
      line.style.width = `${el.offsetWidth}px`;
      line.style.transform = `translate(${el.offsetLeft}px, ${el.offsetTop + el.offsetHeight}px)`;
    };
    const now = () => under(groups.find((d) => d.open)?.firstElementChild ?? rest);
    const turn = (one) => {
      groups.forEach((d) => (d.open = d === one));
      now();
    };

    // The row: a mouse opens a panel by standing on its name, a finger or a key by pressing it.
    let late;
    let by;
    menu.addEventListener('pointerdown', (e) => (by = e.pointerType));
    groups.forEach((d) => {
      d.addEventListener('pointerenter', (e) => {
        if (!wide.matches || e.pointerType !== 'mouse') return;
        clearTimeout(late);
        late = setTimeout(() => turn(d), groups.some((o) => o.open) ? 0 : 60);
      });
      d.addEventListener('pointerleave', (e) => {
        if (!wide.matches || e.pointerType !== 'mouse') return;
        clearTimeout(late);
        late = setTimeout(() => turn(null), 200);
      });
      d.addEventListener('toggle', () => wide.matches && now());
      d.firstElementChild.addEventListener('click', (e) => {
        if (!wide.matches || !e.detail || by !== 'mouse') return;
        e.preventDefault();
        clearTimeout(late);
        turn(d);
      });
    });
    menu.querySelectorAll('.ways > a').forEach((a) => {
      a.addEventListener('pointerenter', () => wide.matches && under(a));
      a.addEventListener('pointerleave', () => wide.matches && now());
    });
    menu.addEventListener('focusout', (e) => wide.matches && e.relatedTarget && !menu.contains(e.relatedTarget) && turn(null));
    new ResizeObserver(() => wide.matches && now()).observe(menu);

    // The drawer: what is behind it cannot be reached while it is out.
    const behind = [...document.querySelectorAll('body > :not(.strip)'), ...document.querySelectorAll('.strip .wrap > :not(#menu, .shade)')];
    const draw = (out) => {
      if (menu.classList.contains('open') === out) return;
      menu.classList.toggle('open', out);
      document.documentElement.classList.toggle('drawn', out);
      burger.setAttribute('aria-expanded', String(out));
      behind.forEach((el) => (el.inert = out));
      if (out) menu.querySelector('.drawer-top button').focus({ preventScroll: true });
      else if (!wide.matches) burger.focus({ preventScroll: true });
    };
    burger.addEventListener('click', () => draw(true));
    document.querySelectorAll('[data-shut]').forEach((el) => el.addEventListener('click', () => draw(false)));
    document.addEventListener('keydown', (e) => e.key === 'Escape' && !e.defaultPrevented && draw(false));
    wide.addEventListener('change', () => {
      draw(false);
      turn(null);
    });
    addEventListener('pageshow', (e) => {
      if (!e.persisted) return;
      draw(false);
      turn(null);
    });

    // The logo is built up again when a mouse comes to it.
    document.querySelectorAll('.mk').forEach((mark) => mark.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'mouse' || mark.getAnimations({ subtree: true }).some((a) => a.playState === 'running')) return;
      document.documentElement.classList.remove('first');
      mark.classList.remove('again');
      void mark.getBoundingClientRect();
      mark.classList.add('again');
    }));
  }

  // The Black design: Search opens beside itself, Menu comes down over the page.
  const all = document.getElementById('all');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const lid = document.querySelector('header.lid');
  if (lid) {
    const find = document.getElementById('find');
    const opener = lid.querySelector('[data-all=find]');
    const search = (open) => {
      if (open === !find.hidden) return;
      const inside = find.contains(document.activeElement);
      find.hidden = !open;
      if (open) find.querySelector('input').focus();
      else if (inside) opener.focus();
    };
    document.addEventListener('click', (e) => {
      const link = e.target.closest('[data-all]');
      if (link && lid.contains(link) && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        e.preventDefault();
        search(link === opener);
        if (link !== opener) all.showModal();
      } else if (!find.hidden && (!find.contains(e.target) || e.target.closest('.shut'))) search(false);
    });
    find.addEventListener('keydown', (e) => e.key === 'Escape' && search(false));
    // One name at a time shows its pages.
    const names = [...all.querySelectorAll('[aria-expanded]')];
    names.forEach((name) => name.addEventListener('click', () => names.forEach((one) => {
      const open = one === name && one.getAttribute('aria-expanded') === 'false';
      one.setAttribute('aria-expanded', open);
      one.nextElementSibling.hidden = !open;
    })));
    // Read on, and the top is out of the way; turn back, and it is there.
    const main = document.getElementById('main');
    const edge = Math.max(lid.offsetHeight, main.offsetTop + (document.body.classList.contains('home') ? lid.offsetHeight : 0));
    let last = scrollY;
    const follow = () => {
      const by = scrollY - last;
      const past = scrollY > edge;
      if (past === lid.classList.contains('stuck') && Math.abs(by) < 6) return;
      last = scrollY;
      lid.classList.toggle('stuck', past);
      lid.classList.toggle('away', past && by >= 0 && find.hidden && !lid.querySelector(':focus-visible'));
    };
    lid.classList.add('live');
    lid.addEventListener('focusin', () => lid.classList.remove('away'));
    addEventListener('scroll', follow, { passive: true });
    follow();

    // The parts of the home page still below the screen come up as they are reached.
    if (!calm && document.body.classList.contains('home')) {
      const parts = [...document.querySelectorAll('.sec :is(.hd, .c3 > *, .c2 > *, .c4 > *, .nw > *, .more4 > *, .qt > *, .vd > *, .rows > li, .slider, .deck > *, .halves > *, .beside-it, .sand .wrap > *), .sec.sand .wrap > *')]
        .filter((part) => part.getBoundingClientRect().top > innerHeight);
      const seen = new IntersectionObserver((list) => list.forEach(({ isIntersecting, target }) => {
        if (!isIntersecting) return;
        seen.unobserve(target);
        target.classList.add('here');
        setTimeout(() => target.classList.remove('rises', 'here'), 2400);
      }));
      parts.forEach((part) => {
        part.style.setProperty('--n', Math.min([...part.parentElement.children].indexOf(part), 6));
        part.classList.add('rises');
        seen.observe(part);
      });
    }
  }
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

  // The full screen for a row or a page of reviews or pictures: a swipe or an arrow brings the next, and so does a video's end.
  const viewer = document.querySelector('.viewer');
  const ITEMS = '[data-video], [data-photo]';
  let items = [];
  let at = 0;
  const picture = (link) => {
    const img = new Image();
    img.src = link.href;
    img.alt = link.querySelector('img').alt;
    return img;
  };
  const show = (n, from = 0) => {
    at = n;
    const link = items[at];
    const isVideo = 'video' in link.dataset;
    const shown = isVideo ? player(link, '&enablejsapi=1') : picture(link);
    // Asks YouTube to say when the video ends.
    if (isVideo) shown.addEventListener('load', () => shown.contentWindow.postMessage('{"event":"listening"}', YOUTUBE));
    else if (items[at + 1]) picture(items[at + 1]);
    viewer.querySelector('.screen').replaceChildren(shown);
    const who = (link.closest('.review') ?? link).querySelector('.who').cloneNode(true);
    viewer.querySelector('.whose').replaceChildren(who);
    viewer.querySelector('[data-at]').textContent = `${digits(at + 1)} / ${digits(items.length)}`;
    const [back, on] = viewer.querySelectorAll('[data-step]');
    back.disabled = at === 0;
    on.disabled = at === items.length - 1;
    viewer.querySelector('.how').hidden = !isVideo || items.length < 2;
    if (from && !calm) [shown, who].forEach((el) => el.animate([{ transform: `translateX(${from * 60}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], 220));
  };
  const step = (by) => items[at + by] && show(at + by, by);
  const open = (reel, link) => {
    items = [...reel.querySelectorAll(ITEMS)];
    viewer.showModal();
    show(link ? items.indexOf(link) : 0);
  };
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
    viewer.addEventListener('touchstart', (e) => (finger = e.touches.length === 1 && (visualViewport?.scale ?? 1) < 1.05 ? e.touches[0] : null), { passive: true });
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
      all.addEventListener('click', () => open(document.querySelector('[data-reel]')));
    }
  }

  // A video plays in its place, a review or a picture in the full screen; YouTube is contacted for it only then.
  document.addEventListener('click', (e) => {
    const link = e.target.closest(ITEMS);
    if (!link || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    const reel = link.closest('[data-reel]');
    if (viewer && reel) return open(reel, link);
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

  // Its big picture: slides that change by themselves, by the buttons, or by a finger. Pause stills all of its movement.
  const stage = document.querySelector('[data-slides]');
  if (stage) {
    const frames = [...stage.querySelectorAll('.frame')];
    const picks = [...stage.querySelectorAll('[data-to]')];
    const pause = stage.querySelector('[data-pause]');
    const words = pause && [pause.getAttribute('aria-label'), pause.dataset.play];
    const pace = stage.dataset.seconds * 1000;
    let at = 0;
    let still = calm;
    let timer;
    let gone;
    const wait = (ms) => {
      clearTimeout(timer);
      const links = [...frames[at].querySelectorAll('a'), ...picks];
      if (!still && 'auto' in stage.dataset) timer = setTimeout(() => (held(links) ? wait(1000) : show(at + 1)), ms);
    };
    const show = (n, way = n < at ? -1 : 1) => {
      const was = at;
      at = (n + frames.length) % frames.length;
      if (at !== was) {
        stage.style.setProperty('--d', way);
        stage.classList.add('moved');
        clearTimeout(gone);
        frames.forEach((frame, i) => {
          frame.classList.toggle('on', i === at);
          frame.classList.toggle('was', i === was);
          frame.inert = i !== at;
        });
        gone = setTimeout(() => frames[was].classList.remove('was'), 1000);
        picks.forEach((pick) => (Number(pick.dataset.to) === at ? pick.setAttribute('aria-current', 'true') : pick.removeAttribute('aria-current')));
      }
      wait(pace);
    };
    const label = () => {
      stage.classList.toggle('still', still);
      pause?.setAttribute('aria-label', words[Number(still)]);
    };
    stage.addEventListener('click', (e) => {
      const button = e.target.closest('button');
      if (!button) return;
      if (button === pause) {
        still = !still;
        label();
        wait(pace);
      } else if (button.dataset.to) show(Number(button.dataset.to));
      else show(at + Number(button.dataset.turn), Number(button.dataset.turn));
    });
    let from;
    stage.addEventListener('pointerdown', (e) => (from = e.pointerType === 'mouse' ? null : e.clientX));
    stage.addEventListener('pointerup', (e) => {
      const by = from == null ? 0 : e.clientX - from;
      if (Math.abs(by) > 50 && frames.length > 1) show(at + (by < 0 ? 1 : -1), by < 0 ? 1 : -1);
    });
    label();
    wait(pace);
    stage.querySelector('.knobs').hidden = false;
  }

  // The questions page: the words are looked for while they are typed, and an address may name one answer.
  const faq = document.querySelector('.faq');
  if (faq) {
    const all = [...faq.querySelectorAll('.answers details')];
    const plain = (text) => text.normalize('NFC').toLowerCase();
    const texts = all.map((d) => plain(d.textContent));
    const box = document.querySelector('[data-faq-find] input');
    const none = faq.querySelector('[data-faq-none]');
    const sift = () => {
      const words = plain(box.value).split(/\s+/).filter(Boolean);
      all.forEach((d, i) => (d.hidden = !words.every((w) => texts[i].includes(w))));
      faq.querySelectorAll('section').forEach((s, i) => {
        s.hidden = !s.querySelector('details:not([hidden])');
        const way = faq.querySelectorAll('.topics a')[i];
        if (way) {
          way.hidden = s.hidden;
          way.lastElementChild.hidden = words.length > 0;
        }
      });
      none.hidden = all.some((d) => !d.hidden);
    };
    // After a search by the server only its answers are here: the next one asks it again.
    if (!new URLSearchParams(location.search).get('q')) {
      box.addEventListener('input', sift);
      box.form.addEventListener('submit', (e) => {
        e.preventDefault();
        sift();
      });
      if (box.value) sift();
    }
    const named = () => {
      const one = document.getElementById(location.hash.slice(1));
      if (!all.includes(one)) return;
      one.open = true;
      one.scrollIntoView();
    };
    addEventListener('hashchange', named);
    named();
    faq.addEventListener('click', async (e) => {
      const link = e.target.closest('.only');
      if (!link) return;
      try {
        await navigator.clipboard.writeText(link.href);
        const was = link.textContent;
        if (was === link.dataset.copied) return;
        link.textContent = link.dataset.copied;
        setTimeout(() => (link.textContent = was), 2000);
      } catch { /* the address bar has it */ }
    });
    const ways = [...faq.querySelectorAll('.topics a')];
    const seen = new IntersectionObserver((list) => list.forEach((s) => {
      if (s.isIntersecting) ways.forEach((a) => (a.hash === `#${s.target.id}` ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
    }), { rootMargin: '-20% 0px -70%' });
    if (ways.length) faq.querySelectorAll('section').forEach((s) => seen.observe(s));
  }
})();
