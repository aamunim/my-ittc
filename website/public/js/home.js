// The forms of the home page: lists of any length, records to choose, and the page itself beside the form.
(() => {
  const t = window.ittcText;
  const told = (el) => el.dispatchEvent(new Event('input', { bubbles: true }));

  // A list keeps its rows as JSON in its hidden field, which is all that is sent.
  document.querySelectorAll('[data-rows]').forEach((box) => {
    const kept = box.querySelector('input[type=hidden]');
    const list = box.querySelector('ol');
    const blank = box.querySelector('template').content.firstElementChild;
    const more = box.querySelector('[data-more]');
    const get = (el) => el.dataset.value ?? el.value ?? '';
    const set = (el, value) => {
      if (el.matches('.icons')) {
        el.dataset.value = value;
        el.querySelectorAll('[data-icon]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.icon === value)));
        const icon = value && el.querySelector(`[data-icon="${CSS.escape(value)}"] svg`);
        el.querySelector('summary i').replaceChildren(...(icon ? [icon.cloneNode(true)] : [t('None')]));
      } else if ('base' in el.dataset) {
        el.dataset.value = value;
        el.querySelector('.chosen').hidden = !value;
        if (value) el.querySelector('img').src = el.dataset.base + value;
      } else el.value = value;
    };
    const mark = () => {
      const rows = [...list.children];
      rows.forEach((li, i) => {
        li.querySelector('[data-number]').textContent = t('{n}', { n: i + 1 });
        li.querySelector('[data-by="-1"]').disabled = i === 0;
        li.querySelector('[data-by="1"]').disabled = i === rows.length - 1;
      });
      more.hidden = rows.length >= Number(box.dataset.most);
    };
    const add = (row = {}) => {
      const li = blank.cloneNode(true);
      li.querySelectorAll('[data-of]').forEach((el) => set(el, row[el.dataset.of] ?? ''));
      list.append(li);
      return li;
    };
    const keep = () => {
      mark();
      const rows = [...list.children].map((li) => Object.fromEntries([...li.querySelectorAll('[data-of]')].map((el) => [el.dataset.of, get(el).trim()]).filter(([, value]) => value)));
      kept.value = JSON.stringify(rows);
    };
    try {
      JSON.parse(kept.value || '[]').forEach((row) => add(row));
    } catch { /* then it begins empty */ }
    mark();
    // Heard before the form's own listeners, so that what they send is up to date.
    box.addEventListener('input', keep);
    box.addEventListener('change', keep);
    more.addEventListener('click', () => {
      add().querySelector('input, select, textarea').focus();
      keep();
      told(kept);
    });
    list.addEventListener('click', (e) => {
      const button = e.target.closest('button');
      if (!button) return;
      const li = button.closest('li');
      const field = button.closest('[data-of]');
      if (button.dataset.by) {
        const other = button.dataset.by > 0 ? li.nextElementSibling : li.previousElementSibling;
        button.dataset.by > 0 ? other.after(li) : other.before(li);
        mark();
        (button.disabled ? li.querySelector('[data-by]:not(:disabled)') : button).focus();
      } else if ('out' in button.dataset) {
        (li.nextElementSibling ?? li.previousElementSibling)?.querySelector('[data-out]').focus();
        li.remove();
      } else if ('icon' in button.dataset) {
        set(field, button.dataset.icon);
        field.open = false;
        field.querySelector('summary').focus();
      } else if ('none' in button.dataset) set(field, '');
      else if ('choose' in button.dataset) {
        window.ittcChoose('image', (file) => {
          set(field, file.path);
          keep();
          told(kept);
        });
        return;
      }
      keep();
      told(kept);
    });
  });

  // Records to choose, in the order they are ticked.
  document.querySelectorAll('[data-pick]').forEach((box) => {
    const kept = box.querySelector('input[type=hidden]');
    const said = box.querySelector('summary');
    const ticks = [...box.querySelectorAll('[data-id]')];
    let ids = kept.value.split(',').filter((id) => ticks.some((tick) => tick.dataset.id === id));
    const mark = () => {
      ticks.forEach((tick) => {
        const at = ids.indexOf(tick.dataset.id);
        tick.checked = at >= 0;
        tick.disabled = at < 0 && ids.length >= 24;
        tick.closest('label').querySelector('em').textContent = at < 0 ? '' : t('{n}', { n: at + 1 });
      });
      said.textContent = ids.length ? t(said.dataset.some, { n: ids.length }) : said.dataset.newest;
    };
    box.querySelector('[type=search]').addEventListener('input', (e) => {
      e.stopPropagation();
      const words = e.target.value.trim().toLowerCase();
      ticks.forEach((tick) => (tick.closest('li').hidden = !tick.closest('li').textContent.toLowerCase().includes(words)));
    });
    box.addEventListener('input', (e) => {
      const { id } = e.target.dataset;
      if (!id) return;
      ids = e.target.checked ? [...ids, id] : ids.filter((other) => other !== id);
      kept.value = ids.join(',');
      mark();
    });
    mark();
  });

  // The page beside the form. It is asked for anew a moment after the last change, and takes the old one's place once drawn.
  const live = document.querySelector('[data-live]');
  const form = document.querySelector('form[data-guard]');
  if (!live || !form) return;
  const opener = document.querySelector('[data-open-live]');
  const glass = live.querySelector('.glass');
  const status = live.querySelector('[role=status]');
  const NAME = 'ittc-live';
  const stored = (value) => {
    try {
      if (value === undefined) return localStorage.getItem(NAME);
      localStorage.setItem(NAME, value);
    } catch { /* not remembered then */ }
    return null;
  };
  let wide = 1366;
  let lang = document.documentElement.lang === 'bn' ? 'bn' : 'en';
  let turn = 0;
  let later = 0;
  let stopped = false; // has staff scrolled it somewhere themselves?
  const shown = () => glass.querySelector('.on');

  const fit = () => {
    const { clientWidth: w, clientHeight: h } = glass;
    if (!w) return;
    const scale = Math.min(1, w / wide);
    glass.querySelectorAll('iframe').forEach((frame) => {
      frame.style.width = `${wide}px`;
      frame.style.height = `${h / scale}px`;
      frame.style.transform = `translateX(${Math.max(0, (w - wide * scale) / 2)}px) scale(${scale})`;
    });
  };

  const draw = async () => {
    const mine = ++turn;
    const body = new FormData(form);
    // New files go only with the form itself.
    [...body].forEach(([name, value]) => value instanceof File && body.delete(name));
    let html;
    let wrong = '';
    try {
      const answer = await fetch(`${live.dataset.live}${live.dataset.live.includes('?') ? '&' : '?'}lang=${lang}`, { method: 'POST', body, headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' } });
      if (answer.ok && !answer.redirected) html = await answer.text();
      else if (answer.status === 422) wrong = Object.values((await answer.json()).errors)[0][0];
      else throw new Error();
    } catch {
      wrong = t('The preview could not be opened. Check the internet and try again.');
    }
    if (mine !== turn) return;
    status.textContent = wrong;
    if (!html) return;
    const old = shown();
    const y = stopped && old ? old.contentWindow.scrollY : null;
    glass.querySelectorAll('iframe:not(.on)').forEach((frame) => frame.remove());
    const frame = document.createElement('iframe');
    frame.title = t('Live preview');
    frame.addEventListener('load', () => {
      if (mine !== turn) return void frame.remove();
      const page = frame.contentDocument;
      page.querySelector('.preview')?.remove();
      const part = live.dataset.part ? page.querySelector(`[data-part~="${live.dataset.part}"]`) : null;
      page.documentElement.style.scrollBehavior = 'auto';
      const place = () => (y === null ? part?.scrollIntoView({ block: 'center' }) : frame.contentWindow.scrollTo(0, y));
      place();
      if (y === null && part && !part.offsetHeight) status.textContent = t('At this size the section is not shown.');
      // To be looked at, not to walk away in.
      page.addEventListener('click', (e) => e.target.closest('a[href]') && !e.target.closest('[data-photo], [data-video]') && e.preventDefault(), true);
      page.addEventListener('submit', (e) => e.preventDefault(), true);
      ['wheel', 'touchmove', 'keydown', 'pointerdown'].forEach((kind) => page.addEventListener(kind, () => (stopped = true), { passive: true }));
      frame.classList.add('on');
      old?.remove();
    });
    frame.srcdoc = html;
    glass.append(frame);
    fit();
  };
  const soon = (wait = 600) => {
    if (live.hidden) return;
    clearTimeout(later);
    later = setTimeout(draw, wait);
  };
  const open = (on) => {
    live.hidden = !on;
    opener.hidden = on;
    document.body.classList.toggle('shared', on);
    if (on) soon(0);
    else {
      turn++;
      glass.replaceChildren();
    }
  };
  opener.addEventListener('click', () => {
    stored('1');
    open(true);
    live.querySelector('button').focus();
  });
  live.querySelector('[data-shut]').addEventListener('click', () => {
    stored('0');
    open(false);
    opener.focus();
  });
  const press = (button, name) => live.querySelectorAll(`[data-${name}]`).forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
  press(live.querySelector(`[data-lang=${lang}]`), 'lang');
  live.addEventListener('click', (e) => {
    const button = e.target.closest('[data-wide], [data-lang]');
    if (!button) return;
    if (button.dataset.wide) {
      wide = Number(button.dataset.wide);
      press(button, 'wide');
    } else {
      lang = button.dataset.lang;
      press(button, 'lang');
    }
    stopped = false;
    soon(0);
  });
  ['input', 'trix-change'].forEach((kind) => form.addEventListener(kind, () => soon()));
  new ResizeObserver(fit).observe(glass);
  open(innerWidth >= 1400 && stored() !== '0');
})();
