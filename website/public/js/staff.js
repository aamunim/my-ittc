(() => {
  const token = document.querySelector('meta[name=csrf-token]').content;
  const headers = { 'X-CSRF-TOKEN': token, Accept: 'application/json' };

  /** A phone's picture made smaller here first, so it uploads quickly; others as they are. */
  const shrink = async (file) => {
    if (!file.type.startsWith('image/') || file.size < 1_500_000) return file;
    try {
      const picture = await createImageBitmap(file, { imageOrientation: 'from-image' });
      const scale = Math.min(1, 2200 / Math.max(picture.width, picture.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(picture.width * scale);
      canvas.height = Math.round(picture.height * scale);
      const pen = canvas.getContext('2d');
      pen.fillStyle = '#fff';
      pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.9));
      return blob ?? file;
    } catch {
      return file;
    }
  };

  window.ittcSend = async (url, file, more = {}) => {
    const body = new FormData();
    if (file) body.append('file', await shrink(file), file.name || 'file');
    Object.entries(more).forEach(([k, v]) => body.append(k, v));
    let answer;
    try {
      answer = await fetch(url, { method: 'POST', headers, body });
    } catch {
      throw new Error('আপলোড হয়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।');
    }
    const data = await answer.json().catch(() => ({}));
    if (!answer.ok) {
      const text = answer.status === 419 ? 'পাতাটা আবার খুলে চেষ্টা করুন।' : answer.status < 500 && data.message;
      throw new Error(text || 'আপলোড হয়নি। আবার চেষ্টা করুন।');
    }
    return data;
  };

  // Menus opened by a button: the "new" one, and on a phone the main one.
  const menus = document.querySelectorAll('button[aria-controls]');
  const toggle = (id, open) => {
    document.getElementById(id).classList.toggle('open', open);
    menus.forEach((b) => b.getAttribute('aria-controls') === id && b.setAttribute('aria-expanded', String(open)));
  };
  document.addEventListener('click', (e) => {
    const id = e.target.closest('button[aria-controls]')?.getAttribute('aria-controls');
    new Set([...menus].map((b) => b.getAttribute('aria-controls'))).forEach((other) => {
      const menu = document.getElementById(other);
      if (other === id) toggle(id, !menu.classList.contains('open'));
      else if (id || !menu.contains(e.target)) toggle(other, false);
    });
  });
  document.addEventListener('keydown', (e) => {
    const open = e.key === 'Escape' && [...menus].find((b) => b.getAttribute('aria-expanded') === 'true' && b.offsetParent);
    if (!open) return;
    toggle(open.getAttribute('aria-controls'), false);
    open.focus();
  });

  // The search over everything, from any page: Ctrl K.
  const search = document.querySelector('dialog.search');
  if (search) {
    const box = search.querySelector('input');
    const found = search.querySelector('[data-found]');
    let wait = 0;
    let turn = 0;
    const look = async () => {
      const mine = ++turn;
      let html = '<p>খোঁজা যাচ্ছে না। একটু পরে আবার চেষ্টা করুন।</p>';
      try {
        const answer = await fetch(`${search.querySelector('form').action}?q=${encodeURIComponent(box.value)}`, { headers: { 'X-Requested-With': 'XMLHttpRequest', Accept: 'text/html, application/json' } });
        if (answer.status === 401 || answer.redirected) return location.reload();
        if (answer.ok) html = await answer.text();
      } catch {}
      if (mine === turn) found.innerHTML = html;
    };
    const open = () => {
      if (search.open) return;
      search.showModal();
      box.select();
      look();
    };
    document.addEventListener('click', (e) => {
      if (e.target.closest('[data-seek]') && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        open();
      }
      if (e.target === search || e.target.closest('dialog.search [data-close], dialog.search [data-found] a')) search.close();
    });
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        open();
      }
    });
    box.addEventListener('input', () => {
      clearTimeout(wait);
      wait = setTimeout(look, 200);
    });
    // The arrow keys go through what was found.
    search.addEventListener('keydown', (e) => {
      const step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
      if (!step) return;
      e.preventDefault();
      const all = [box, ...found.querySelectorAll('a')];
      all[(all.indexOf(document.activeElement) + step + all.length) % all.length].focus();
    });
  }

  /** A line at the bottom that says what happened, and can take it back. */
  let toast;
  let gone = 0;
  const say = (text, undo) => {
    if (!toast) {
      toast = document.body.appendChild(document.createElement('div'));
      toast.className = 'toast';
      toast.setAttribute('role', 'status');
    }
    toast.replaceChildren(Object.assign(document.createElement('span'), { textContent: text }));
    if (undo) toast.append(Object.assign(document.createElement('button'), { type: 'button', textContent: 'ফেরান', onclick: undo }));
    toast.hidden = false;
    clearTimeout(gone);
    gone = setTimeout(() => (toast.hidden = true), 6000);
  };

  // A list's switches, and what can be done with the ticked ones.
  const bulk = document.getElementById('bulk');
  if (bulk) {
    const bar = document.querySelector('.bulk');
    const all = document.querySelector('[data-all]');
    const ticks = [...document.querySelectorAll('input[form=bulk][type=checkbox]')];
    const count = () => {
      const n = ticks.filter((t) => t.checked).length;
      bar.hidden = !n;
      bar.querySelector('b').textContent = `${n.toLocaleString('bn-BD')}টা বাছাই`;
      if (!all) return;
      all.checked = n === ticks.length;
      all.indeterminate = n > 0 && !all.checked;
    };
    const flip = async (input, undone) => {
      const on = input.checked;
      const body = new FormData();
      body.append('ids[]', input.dataset.show);
      body.append('do', on ? 'on' : 'off');
      input.disabled = true;
      let problem = 'বদলানো যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।';
      try {
        const answer = await fetch(bulk.action, { method: 'POST', headers, body });
        if (answer.ok) problem = '';
        else if ([401, 419].includes(answer.status)) problem = 'বদলানো যায়নি। পাতাটা আবার খুলে চেষ্টা করুন।';
        else if (answer.status === 404) problem = 'এটা আগেই মোছা হয়েছে।';
      } catch {}
      input.disabled = false;
      if (problem) input.checked = !on;
      say(problem || (on ? 'সাইটে চালু হয়েছে' : 'সাইট থেকে সরানো হয়েছে'), problem || undone ? null : () => {
        input.checked = !on;
        flip(input, true);
      });
    };
    document.addEventListener('change', (e) => {
      if (all && e.target === all) ticks.forEach((t) => (t.checked = all.checked));
      if (e.target.dataset.show) flip(e.target);
      else count();
    });
    addEventListener('pageshow', count);
  }

  // Deleting the ticked ones from the trash for good: the same ticks, sent with another form.
  document.querySelector('[data-wipe]')?.addEventListener('click', (e) => {
    if (!confirm(e.target.dataset.wipe)) return;
    const wipe = document.getElementById('wipe');
    document.querySelectorAll('input[form=bulk]:checked').forEach((t) => t.setAttribute('form', wipe.id));
    wipe.submit();
  });

  // A list that changes with its select, and what is asked before it is done.
  document.addEventListener('change', (e) => e.target.matches('[data-go]') && e.target.form.submit());
  document.addEventListener('submit', (e) => e.target.dataset.ask && !confirm(e.target.dataset.ask) && e.preventDefault());

  // The answer to a message goes along to WhatsApp or the mail program.
  const reply = document.querySelector('[data-reply]');
  if (reply) {
    const links = [...document.querySelectorAll('a[data-text]')].map((a) => [a, a.getAttribute('href')]);
    const fill = () => links.forEach(([a, href]) => (a.href = href + (reply.value ? a.dataset.text + encodeURIComponent(reply.value) : '')));
    reply.addEventListener('input', fill);
    document.querySelector('[data-ready]')?.addEventListener('change', (e) => {
      if (!e.target.value) return;
      reply.value = e.target.value;
      fill();
    });
    addEventListener('pageshow', fill);
  }

  // Unsaved work: asked before it is lost; and typing counts as work, so it is not signed out.
  let changed = false;
  let pinged = Date.now();

  // A form with a draft saves itself a moment after the last key, all but its files.
  const work = document.querySelector('form[data-draft]');
  let later = 0;
  let saving = null;
  let sending = false;
  const keep = () => {
    if (saving) return void (later = setTimeout(keep, 1000));
    later = 0;
    const body = new FormData(work);
    ['_token', '_method'].forEach((name) => body.delete(name));
    const files = [...body].filter(([, value]) => value instanceof File);
    files.forEach(([name]) => body.delete(name));
    const chosen = files.some(([, file]) => file.size);
    saving = fetch(work.dataset.draft, { method: 'POST', headers, body }).then((answer) => answer.ok, () => false).then((ok) => {
      saving = null;
      if (ok && !chosen && !later) changed = false;
      const time = new Date().toLocaleTimeString('bn-BD', { hour: 'numeric', minute: '2-digit' });
      work.querySelector('[data-saved]').textContent = ok ? `খসড়া সেভ হয়েছে, ${time}${chosen ? ' (বাছা ফাইল ছাড়া)' : ''}` : 'খসড়া সেভ হচ্ছে না। ইন্টারনেট দেখুন, পাতাটা বন্ধ করবেন না।';
    });
  };
  const touch = (e) => {
    if (!e.target.closest('[data-guard]')) return;
    changed = true;
    if (work?.contains(e.target)) {
      clearTimeout(later);
      later = setTimeout(keep, 1500);
    }
    if (document.body.dataset.ping && Date.now() - pinged > 120_000) {
      pinged = Date.now();
      fetch(document.body.dataset.ping, { method: 'POST', headers }).catch(() => {});
    }
  };
  document.addEventListener('input', touch);
  document.addEventListener('trix-change', (e) => e.target.dataset.ready && touch(e));
  document.addEventListener('trix-initialize', (e) => setTimeout(() => (e.target.dataset.ready = '1')));
  addEventListener('beforeunload', (e) => changed && e.preventDefault());

  document.addEventListener('submit', (e) => {
    if (e.defaultPrevented) return;
    const ask = e.submitter?.dataset.confirm ?? e.target.dataset.confirm;
    if (ask && !confirm(ask)) {
      e.preventDefault();
      return;
    }
    // A preview opens beside the form, which stays as it is, unsaved.
    if (e.submitter?.formTarget === '_blank') return;
    clearTimeout(later);
    later = 0;
    // The draft on its way arrives first, not after the form that makes it needless.
    if (saving) {
      e.preventDefault();
      if (!sending) saving.then(() => {
        sending = false;
        e.target.requestSubmit(e.submitter);
      });
      sending = true;
      return;
    }
    changed = false;
    const button = e.target.querySelector('button:not([type=button])');
    if (button) setTimeout(() => (button.disabled = true));
  });
  addEventListener('pageshow', (e) => e.persisted && document.querySelectorAll('button:disabled').forEach((b) => (b.disabled = false)));

  // The home page's sections: moved by their handle, or by the arrow keys on it.
  const list = document.querySelector('ol.sections');
  const moved = () => {
    list.querySelectorAll('[data-position]').forEach((input, i) => (input.value = i + 1));
    touch({ target: list });
  };
  list?.addEventListener('keydown', (e) => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!step || !e.target.closest('.grip')) return;
    e.preventDefault();
    const row = e.target.closest('li');
    const other = step > 0 ? row.nextElementSibling : row.previousElementSibling;
    if (!other) return;
    step > 0 ? other.after(row) : other.before(row);
    e.target.closest('.grip').focus();
    moved();
  });
  list?.addEventListener('pointerdown', (e) => {
    const row = e.target.closest('.grip')?.closest('li');
    if (!row || e.button) return;
    e.preventDefault();
    row.classList.add('held');
    let y = e.clientY;
    let frame = 0;
    // The held row goes where the pointer is; near an edge of the window the page scrolls too.
    const follow = () => {
      const edge = y < 70 ? y - 70 : Math.max(0, y - innerHeight + 110);
      if (edge) scrollBy(0, edge / 5);
      const other = [...list.children].find((li) => {
        const box = li.getBoundingClientRect();
        return li !== row && y > box.top && y < box.bottom;
      });
      if (other) {
        const down = row.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING;
        // Rows differ in height: past the middle, so that the two do not swap back and forth.
        const box = other.getBoundingClientRect();
        const past = down ? y > box.bottom - row.offsetHeight : y < box.top + row.offsetHeight;
        if (past) {
          down ? other.after(row) : other.before(row);
          moved();
        }
      }
      frame = requestAnimationFrame(follow);
    };
    const move = (m) => (y = m.clientY);
    const drop = () => {
      cancelAnimationFrame(frame);
      row.classList.remove('held');
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', drop);
      removeEventListener('pointercancel', drop);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', drop);
    addEventListener('pointercancel', drop);
    follow();
  });

  // An album's pictures, one after another.
  document.querySelector('[data-photos]')?.addEventListener('change', async ({ target }) => {
    const files = [...target.files];
    const progress = document.querySelector('[data-progress]');
    const bn = (n) => String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d]);
    const failed = [];
    target.disabled = true;
    for (const [i, file] of files.entries()) {
      progress.textContent = `${bn(files.length)}টার মধ্যে ${bn(i + 1)} নম্বরটা উঠছে…`;
      try {
        await window.ittcSend(target.dataset.photos, file, { last: i === files.length - 1 ? 1 : 0 });
      } catch (error) {
        failed.push(`${file.name}: ${error.message}`);
      }
    }
    if (failed.length) alert(`এগুলো ওঠেনি:\n${failed.join('\n')}`);
    location.reload();
  });
})();
