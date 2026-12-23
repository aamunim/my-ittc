// The LMS in Staff only: its colours, forms that save themselves, rows that are moved, and the panel that opens beside a page.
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

  const t = (...a) => window.ittcText(...a);
  const say = (...a) => window.ittcSay(...a);
  let typed = false; // in the panel beside the page
  let stale = false; // the page behind it, once something was added there
  const token = document.querySelector('meta[name=csrf-token]').content;

  /** Sends without leaving the page: how is "go", for the address that comes next, or "save". */
  const send = (url, body, how, moving) =>
    new Promise((done) => {
      const x = new XMLHttpRequest();
      x.open('POST', url);
      Object.entries({ 'X-Beside': how, 'X-Requested-With': 'XMLHttpRequest', 'X-CSRF-TOKEN': token, Accept: 'application/json' }).forEach((h) => x.setRequestHeader(...h));
      if (moving) x.upload.onprogress = (e) => e.lengthComputable && moving(Math.round((100 * e.loaded) / e.total));
      x.onloadend = () => {
        let data = null;
        try {
          data = JSON.parse(x.responseText);
        } catch {}
        const ok = x.status === 200 && data !== null;
        const why = [401, 419].includes(x.status) ? t('Not saved. Open the page again and try.') : x.status === 413 ? t('The files are too big together.') : data?.errors ? Object.values(data.errors).flat().join(' ') : x.status >= 400 && x.status < 500 && data?.message;
        done({ ok, data, why: ok ? '' : why || t('Not saved. Check the internet and try again.') });
      };
      x.send(body);
    });

  /** The parts of the page that show what was saved are taken from the server again. */
  let fetched = 0;
  const fresh = async () => {
    const mine = ++fetched;
    try {
      const answer = await fetch(location.href);
      if (!answer.ok || answer.redirected) return;
      const page = new DOMParser().parseFromString(await answer.text(), 'text/html');
      if (mine !== fetched) return;
      document.querySelectorAll('[data-fresh]').forEach((old) => {
        const now = page.getElementById(old.id);
        if (!now || now.outerHTML === old.outerHTML || old.contains(document.activeElement)) return;
        old.replaceWith(document.adoptNode(now));
      });
    } catch {}
  };

  /** The lesson being worked on stands in the list under the chapter its form names. chosen: the form was changed, not the list. */
  const agree = (chosen) => {
    const field = document.querySelector('[data-auto] [name=chapter]');
    const row = document.querySelector('[data-order] [aria-current]')?.closest('[data-id]');
    if (!field || !row || field.value === row.parentElement.dataset.list) return;
    if (chosen) document.querySelector(`[data-list="${field.value}"]`)?.append(row);
    else field.value = row.parentElement.dataset.list;
  };

  // A form with data-auto saves itself a moment after it changes.
  const due = new Map(); // what is not saved yet: form => timer
  const going = new Map();
  const tell = (form, text, bad = false) => {
    const line = form.closest('#pane, .pane')?.querySelector('[data-said]') ?? document.querySelector('[data-said]');
    if (!line) return bad && say(text);
    line.textContent = text;
    line.classList.toggle('not', bad);
  };
  const save = (form) => {
    clearTimeout(due.get(form));
    if (going.has(form)) return going.get(form).then(() => (due.has(form) ? save(form) : true));
    due.delete(form);
    tell(form, t('Saving…'));
    const files = [...form.querySelectorAll('input[type=file]')].some((i) => i.files.length);
    const job = send(form.action, new FormData(form), 'save', files && ((n) => tell(form, t('Uploading {n}%', { n })))).then((answer) => {
      going.delete(form);
      if (!answer.ok) {
        if (!due.has(form)) due.set(form, 0);
        tell(form, answer.why, true);
        return false;
      }
      // The file is in its place: the page shows it, and does not send it again.
      if (files && !due.size) return location.reload();
      if (!due.has(form)) {
        tell(form, t('All changes saved'));
        agree(true);
      }
      fresh();
      return true;
    });
    going.set(form, job);
    return job;
  };
  const wait = (form, ms) => {
    clearTimeout(due.get(form));
    due.set(form, setTimeout(save, ms, form));
  };
  const auto = (e) => e.target.closest?.('form[data-auto]');
  document.addEventListener('input', (e) => auto(e) && e.target.type !== 'file' && wait(auto(e), 900));
  document.addEventListener('change', (e) => auto(e) && wait(auto(e), 50));
  addEventListener('beforeunload', (e) => due.size && e.preventDefault());
  /** Saves what is not saved yet, then goes on. */
  const settle = () => Promise.all([...new Set([...due.keys(), ...going.keys()])].map((form) => (due.has(form) ? save(form) : going.get(form))));

  document.addEventListener('submit', async (e) => {
    const form = e.target;
    if (form.matches('[data-auto]')) {
      e.preventDefault();
      save(form);
    } else if (form.matches('[data-send]')) {
      e.preventDefault();
      const button = form.querySelector('button:not([type=button])');
      const text = button.innerHTML;
      const files = [...form.querySelectorAll('input[type=file]')].some((i) => i.files.length);
      button.disabled = true;
      const answer = await send(form.action, new FormData(form), form.dataset.send === 'next' ? 'save' : 'go', files && ((n) => (button.textContent = n < 100 ? t('Uploading {n}%', { n }) : t('Saving…'))));
      if (answer.ok) {
        typed = false;
        if (form.dataset.send === 'next') {
          // The form is there for the next one; the page behind it is brought up to date when the panel is shut.
          stale = true;
          button.disabled = false;
          button.innerHTML = text;
          form.querySelector('.bad')?.remove();
          const kept = [...form.querySelectorAll('select, [type=checkbox]')].map((f) => [f, f.value, f.checked]);
          form.reset();
          kept.forEach(([f, value, on]) => (f.type === 'checkbox' ? (f.checked = on) : (f.value = value)));
          form.querySelector('textarea, input:not([type=hidden])').focus();
          return say(form.dataset.nextSaid);
        }
        await settle();
        document.dispatchEvent(new Event('ittc:sent'));
        const to = new URL(answer.data.to, location.href).href;
        if ((form.dataset.send === 'stay' && form.closest('#pane')) || to === location.href) location.reload();
        else location.href = to;
        return;
      }
      button.disabled = false;
      button.innerHTML = text;
      form.querySelector('.bad')?.remove();
      const bad = Object.assign(document.createElement('p'), { className: 'bad', textContent: answer.why });
      bad.setAttribute('role', 'alert');
      form.querySelector('.in').prepend(bad);
      bad.scrollIntoView({ block: 'center' });
    } else if (form.dataset.ask) {
      // It is asked about first, so it cannot wait here.
      due.forEach((_, f) => save(f));
    } else if (due.size) {
      e.preventDefault();
      const by = e.submitter;
      await settle();
      if (due.size && !confirm(t('Close without saving what you have written?'))) return;
      due.forEach((timer) => clearTimeout(timer));
      due.clear();
      form.requestSubmit(by);
    }
  });
  document.addEventListener('click', async (e) => {
    const link = e.target.closest('a[href]');
    if (!link || link.target || 'pane' in link.dataset || e.ctrlKey || e.metaKey || e.shiftKey || !(due.size || going.size)) return;
    e.preventDefault();
    await settle();
    location.href = link.href;
  });

  // Rows moved by their grip, or with the arrow keys on it; also from one list to another that takes them.
  document.querySelectorAll('[data-order]').forEach((box) => {
    const lists = (kind) => [...box.querySelectorAll('[data-list]')].filter((l) => (kind === 'lesson') === (l.dataset.list !== ''));
    const all = () => [...box.querySelectorAll('[data-list]')].map((list) => [list, [...list.children]]);
    const put = (was) => was.forEach(([list, rows]) => list.append(...rows));
    const same = (a, b) => a.every(([, rows], i) => rows.length === b[i][1].length && rows.every((r, k) => r === b[i][1][k]));
    const store = () => {
      const body = new FormData();
      const inner = box.querySelectorAll('[data-list]:not([data-list=""])');
      (inner.length ? inner : box.querySelectorAll('[data-list]')).forEach((list) => body.append(`order[${list.dataset.list || 'all'}]`, [...list.children].map((r) => r.dataset.id).join(',')));
      return send(box.dataset.order, body, 'save');
    };
    let queue = Promise.resolve();
    const keep = (was, undone = false) => {
      agree();
      queue = queue.then(async () => {
        const answer = await store();
        if (!answer.ok) {
          put(was);
          agree();
        }
        say(answer.ok ? (undone ? t('Back where it was') : t('Moved')) : answer.why, answer.ok && !undone ? () => {
          const now = all();
          put(was);
          keep(now, true);
        } : null, t('Undo'));
        if (answer.ok) fresh();
      });
    };
    let before = null;
    let timer = 0;
    box.addEventListener('keydown', (e) => {
      const step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key];
      const grip = e.target.closest('[data-grip]');
      if (!step || !grip) return;
      e.preventDefault();
      const row = grip.closest('[data-id]');
      const was = all();
      const other = step > 0 ? row.nextElementSibling : row.previousElementSibling;
      if (other) step > 0 ? other.after(row) : other.before(row);
      else {
        const near = lists(row.dataset.sort);
        const next = near[near.indexOf(row.parentElement) + step];
        if (!next) return;
        step > 0 ? next.prepend(row) : next.append(row);
      }
      grip.focus();
      before ??= was;
      clearTimeout(timer);
      timer = setTimeout(() => {
        keep(before);
        before = null;
      }, 700);
    });
    box.addEventListener('pointerdown', (e) => {
      const row = e.target.closest('[data-grip]')?.closest('[data-id]');
      if (!row || e.button) return;
      e.preventDefault();
      const was = all();
      const mine = lists(row.dataset.sort);
      let { clientX: x, clientY: y } = e;
      let frame = 0;
      row.classList.add('held');
      const over = (el) => {
        const b = el.getBoundingClientRect();
        return x > b.left && x < b.right && y > b.top && y < b.bottom && b;
      };
      const follow = () => {
        const edge = y < 90 ? y - 90 : Math.max(0, y - innerHeight + 110);
        if (edge) scrollBy(0, edge / 5);
        const list = mine.find(over) ?? (row.dataset.sort === 'lesson' && mine.find((l) => over(l.closest('[data-sort=chapter]'))));
        if (list) {
          const other = [...list.children].find((r) => r !== row && over(r));
          const b = other && over(other);
          if (list !== row.parentElement) {
            if (other) y < b.top + b.height / 2 ? other.before(row) : other.after(row);
            else y < list.getBoundingClientRect().top ? list.prepend(row) : list.append(row);
          } else if (other) {
            const down = row.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING;
            // Rows differ in height: past the middle, so that the two do not swap back and forth. Cards stand side by side and are alike.
            if (row.dataset.sort === 'subject' || (down ? y > b.bottom - row.offsetHeight : y < b.top + row.offsetHeight)) down ? other.after(row) : other.before(row);
          }
        }
        frame = requestAnimationFrame(follow);
      };
      const move = (m) => ([x, y] = [m.clientX, m.clientY]);
      const drop = () => {
        cancelAnimationFrame(frame);
        row.classList.remove('held');
        removeEventListener('pointermove', move);
        removeEventListener('pointerup', drop);
        removeEventListener('pointercancel', drop);
        if (!same(was, all())) keep(was);
      };
      addEventListener('pointermove', move);
      addEventListener('pointerup', drop);
      addEventListener('pointercancel', drop);
      follow();
    });
  });

  // A long form in steps: each is looked at before the next one opens. Without this script all of them are there.
  const steps = document.querySelector('[data-steps]');
  if (steps) {
    const parts = [...steps.querySelectorAll('[data-step]')];
    const marks = [...steps.querySelectorAll('[data-to]')];
    const [back, next, last] = ['back', 'next', 'last'].map((n) => steps.querySelector(`[data-${n}]`));
    const [bank, into] = ['bank', 'into'].map((n) => steps.querySelector(`[data-${n}]`));
    const sift = [...steps.querySelectorAll('[data-sift]')];
    const field = (name) => steps.elements[name];
    const number = (n) => t('{n}', { n });
    let at = 0;
    const rules = () => {
      field('title_en').setCustomValidity(field('title').value.trim() || field('title_en').value.trim() ? '' : t('Please write the title.'));
      field('closes_at').setCustomValidity(field('closes_at').value > field('opens_at').value ? '' : t('It must close after it opens.'));
      sift[0]?.setCustomValidity(into.children.length ? '' : t('Please choose its questions.'));
      steps.querySelectorAll('[data-count]').forEach((c) => (c.textContent = number(into?.children.length ?? 0)));
    };
    const sum = () => steps.querySelectorAll('[data-of]').forEach((line) => {
      const of = line.dataset.of.split(' ').map(field).find((f) => f.value) ?? field(line.dataset.of.split(' ')[0]);
      const time = of.type === 'datetime-local' && new Date(of.value).toLocaleString(root.lang === 'bn' ? 'bn-BD' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });
      line.textContent = time || of.selectedOptions?.[0].textContent || (of.type === 'number' && of.value ? number(of.value) : of.value) || line.dataset.none;
    });
    const show = (n) => {
      at = n;
      parts.forEach((p, i) => (p.hidden = i !== n));
      marks.forEach((m, i) => {
        m.classList.toggle('did', i < n);
        i === n ? m.setAttribute('aria-current', 'step') : m.removeAttribute('aria-current');
      });
      back.hidden = !n;
      next.hidden = n === parts.length - 1;
      last.hidden = !next.hidden;
      sum();
    };
    const go = (n) => {
      rules();
      for (let i = 0; i < n; i++) {
        const bad = [...parts[i].querySelectorAll('input, select')].find((f) => !f.checkValidity());
        if (bad) {
          show(i);
          return bad.reportValidity();
        }
      }
      show(n);
      steps.scrollIntoView({ block: 'nearest' });
    };
    marks.forEach((m, i) => m.addEventListener('click', () => go(i)));
    back.addEventListener('click', () => show(at - 1));
    next.addEventListener('click', () => go(at + 1));
    steps.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || !e.target.matches('input')) return;
      e.preventDefault();
      if (!e.target.matches('[data-sift]') && !next.hidden) go(at + 1);
    });
    const look = () => {
      const [words, chapter] = [sift[0].value.trim().toLowerCase(), sift[1]?.value];
      [...bank.children].forEach((li) => (li.hidden = !li.textContent.toLowerCase().includes(words) || (chapter && li.dataset.chapter !== chapter)));
    };
    const move = (box) => {
      const li = box.closest('li');
      const near = li.nextElementSibling ?? li.previousElementSibling;
      box.checked ? into.append(li) : bank.prepend(li);
      if (box.checked) li.hidden = false;
      else look();
      near?.querySelector('input').focus({ preventScroll: true });
    };
    steps.addEventListener('change', (e) => {
      if (e.target.name === 'questions[]') move(e.target);
      rules();
    });
    steps.addEventListener('input', (e) => (e.target.matches('[data-sift]') ? look() : rules()));
    steps.querySelector('[data-every]')?.addEventListener('click', () => {
      [...bank.children].filter((li) => !li.hidden).forEach((li) => {
        li.querySelector('input').checked = true;
        into.append(li);
      });
      steps.dispatchEvent(new Event('input', { bubbles: true }));
    });
    if (bank) {
      let held = null;
      [bank, into].forEach((list) => {
        [...list.children].forEach((li) => (li.draggable = true));
        const zone = list.closest('section');
        zone.addEventListener('dragover', (e) => {
          if (!held || held.parentElement === list) return;
          e.preventDefault();
          zone.classList.add('over');
        });
        zone.addEventListener('dragleave', (e) => zone.contains(e.relatedTarget) || zone.classList.remove('over'));
        zone.addEventListener('drop', (e) => {
          zone.classList.remove('over');
          if (!held || held.parentElement === list) return;
          e.preventDefault();
          held.querySelector('input').click();
        });
      });
      steps.addEventListener('dragstart', (e) => (held = e.target.closest?.('[data-bank] li, [data-into] li')));
      steps.addEventListener('dragend', () => (held = null));
    }
    steps.classList.add('on');
    // The words come with staff.js, after this file.
    addEventListener('DOMContentLoaded', () => {
      rules();
      show(0);
    });
  }

  // A link with data-pane shows its page beside this one; when that does not work, it is a link like any other.
  const pane = document.getElementById('pane');
  if (!pane) return;
  const inside = pane.querySelector('[data-in]');
  let from = null;
  let turn = 0;
  const lose = () => !typed || confirm(t('Close without saving what you have written?'));
  const shut = () => {
    if (pane.hidden || !lose()) return;
    typed = false;
    turn++;
    pane.hidden = true;
    from?.setAttribute('aria-expanded', 'false');
    if (from?.isConnected) from.focus({ preventScroll: true });
    from = null;
    if (stale) location.reload();
  };
  const open = async (link) => {
    const mine = ++turn;
    from?.setAttribute('aria-expanded', 'false');
    from = link;
    link.setAttribute('aria-expanded', 'true');
    inside.innerHTML = `<p class="in muted" role="status">${t('Opening…')}</p>`;
    pane.hidden = false;
    inside.focus({ preventScroll: true });
    try {
      const answer = await fetch(link.href, { headers: { 'X-Requested-With': 'XMLHttpRequest', Accept: 'text/html, application/json' } });
      if (!answer.ok || answer.redirected) throw new Error();
      const html = await answer.text();
      if (mine !== turn) return;
      inside.innerHTML = html;
      document.dispatchEvent(new Event('ittc:new'));
    } catch {
      if (mine === turn) location.href = link.href;
    }
  };
  document.addEventListener('click', (e) => {
    const link = e.target.closest('a[data-pane]');
    if (link && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      e.preventDefault();
      if (link === from) shut();
      else if (lose()) {
        typed = false;
        open(link);
      }
    } else if (e.target.closest('[data-shut]') || !pane.contains(e.target)) shut();
  });
  inside.addEventListener('input', (e) => e.target.closest('[data-send]') && (typed = true));
  addEventListener('beforeunload', (e) => typed && e.preventDefault());

  // The parts of a panel, one at a time.
  document.addEventListener('click', (e) => {
    const tab = e.target.closest('[data-tab]');
    if (!tab) return;
    const box = tab.closest('[data-tabs]');
    box.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b === tab)));
    box.querySelectorAll('[data-part]').forEach((p) => (p.hidden = p.dataset.part !== tab.dataset.tab));
  });

  // Which columns of a table are shown, as this browser chose them.
  document.querySelectorAll('[data-cols]').forEach((pick) => {
    const key = `ittc-cols-${pick.dataset.cols}`;
    const table = document.querySelector(`[data-table="${pick.dataset.cols}"]`);
    const boxes = [...pick.querySelectorAll('input')];
    let off = [];
    try {
      off = JSON.parse(localStorage.getItem(key)) ?? [];
    } catch {}
    const show = () => boxes.forEach((b) => table?.querySelectorAll(`.co-${b.value}`).forEach((cell) => (cell.hidden = !b.checked)));
    boxes.forEach((b) => (b.checked = !off.includes(b.value)));
    show();
    pick.addEventListener('change', () => {
      show();
      try {
        localStorage.setItem(key, JSON.stringify(boxes.filter((b) => !b.checked).map((b) => b.value)));
      } catch {}
    });
    document.addEventListener('click', (e) => pick.contains(e.target) || (pick.open = false));
  });

  // Files dropped on the page go into the form that opens beside it.
  const zone = document.querySelector('[data-drop]');
  if (zone) {
    const inForm = (e) => e.target.closest?.('.drop');
    ['dragenter', 'dragover'].forEach((name) => document.addEventListener(name, (e) => {
      if (inForm(e) || !e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      zone.classList.add('over');
    }));
    document.addEventListener('dragleave', (e) => e.relatedTarget || zone.classList.remove('over'));
    document.addEventListener('drop', async (e) => {
      zone.classList.remove('over');
      if (inForm(e) || !e.dataTransfer?.files.length) return;
      e.preventDefault();
      const kept = new DataTransfer(); // the event's own are gone once the form is there
      [...e.dataTransfer.files].forEach((f) => kept.items.add(f));
      if (!lose()) return;
      await open(zone);
      const input = inside.querySelector('input[type=file]');
      if (!input) return;
      input.files = kept.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      typed = true;
    });
  }
  document.addEventListener('keydown', (e) => e.key === 'Escape' && !document.querySelector('dialog[open]') && shut());
})();
