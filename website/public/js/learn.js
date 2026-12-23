// The LMS's small helpers, for its own pages and for the same forms in Staff only.
(() => {
  // On a phone the menu is wider than the screen: the present page's name stays in sight.
  document.querySelectorAll('.nav, .tabs').forEach((menu) => {
    const here = menu.querySelector('[aria-current]');
    if (here) menu.scrollLeft = here.offsetLeft - menu.offsetLeft - 20;
  });
  // A form that asks only for what goes with the chosen kind.
  const kind = (select) => select.form.querySelectorAll('[data-for]').forEach((el) => (el.hidden = !el.dataset.for.split(' ').includes(select.value)));
  const kinds = () => document.querySelectorAll('[data-kind]').forEach(kind);
  document.addEventListener('change', (e) => e.target.matches('[data-kind]') && kind(e.target));
  // Staff only opens forms beside a page, and says so.
  document.addEventListener('ittc:new', kinds);
  addEventListener('pageshow', kinds);
  kinds();

  // A roll call: how many are here so far.
  document.querySelectorAll('[data-roll]').forEach((list) => {
    const says = list.closest('form').querySelector('[data-count]');
    const local = (n) => (document.documentElement.lang === 'bn' ? String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d]) : String(n));
    const count = () => (says.textContent = says.dataset.words.replace(/%([pla])/g, (_, s) => local(list.querySelectorAll(`[value=${s}]:checked`).length)));
    list.addEventListener('change', count);
    addEventListener('pageshow', count);
    count();
  });

  // The names of the files chosen or dropped.
  document.addEventListener('change', ({ target }) => {
    const names = target.matches('.drop input[type=file]') && target.closest('.drop').querySelector('[data-names]');
    if (!names) return;
    names.dataset.names ||= names.textContent;
    names.textContent = [...target.files].map((f) => f.name).join(', ') || names.dataset.names;
  });

  // The pages of an assignment: photos are made smaller here, and each can be taken out before sending.
  const smaller = async (file) => {
    if (!file.type.startsWith('image/')) return file;
    try {
      const picture = await createImageBitmap(file, { imageOrientation: 'from-image' });
      const scale = Math.min(1, 1900 / Math.max(picture.width, picture.height));
      if (scale === 1 && file.size < 600000) return file;
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(picture.width * scale);
      canvas.height = Math.round(picture.height * scale);
      const pen = canvas.getContext('2d');
      pen.fillStyle = '#fff';
      pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
      picture.close();
      const data = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.82));
      return data ? new File([data], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
    } catch {
      return file; // the server looks at it
    }
  };
  document.querySelectorAll('[data-pages]').forEach((form) => {
    const input = form.querySelector('[type=file]');
    const list = form.querySelector('[data-list]');
    const bad = form.querySelector('[data-bad]');
    const send = form.querySelector('button:not([type])');
    const digits = (n) => (document.documentElement.lang === 'bn' ? String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d]) : String(n));
    let pages = [];
    const show = () => {
      const all = new DataTransfer();
      pages.forEach((p) => all.items.add(p.file));
      input.files = all.files;
      list.replaceChildren(...pages.map((page, i) => {
        const item = document.createElement('li');
        if (page.url) item.style.backgroundImage = `url("${page.url}")`;
        const n = document.createElement('span');
        n.textContent = page.url ? digits(i + 1) : `${digits(i + 1)} PDF`;
        const out = document.createElement('button');
        out.type = 'button';
        out.textContent = '×';
        out.setAttribute('aria-label', `${form.dataset.out} ${digits(i + 1)}`);
        out.onclick = () => {
          if (page.url) URL.revokeObjectURL(page.url);
          pages = pages.filter((p) => p !== page);
          show();
        };
        item.append(n, out);
        return item;
      }));
      const large = pages.reduce((sum, p) => sum + p.file.size, 0) > form.dataset.cap * 1048576;
      const many = pages.length > form.dataset.most;
      bad.hidden = !large && !many;
      bad.textContent = many ? form.dataset.many : large ? form.dataset.large : '';
      send.disabled = large || many;
    };
    input.addEventListener('change', async () => {
      const chosen = [...input.files];
      send.disabled = true;
      for (const file of chosen) {
        const page = await smaller(file);
        pages.push({ file: page, url: page.type.startsWith('image/') ? URL.createObjectURL(page) : '' });
      }
      show();
    });
    form.addEventListener('submit', () => {
      send.disabled = true;
      send.textContent = form.dataset.wait;
    });
    addEventListener('pageshow', (e) => e.persisted && location.reload());
  });
  // A sheet of paper, as wide as the screen has room for.
  const table = document.querySelector('.own .table');
  if (table) {
    const fit = () => table.style.setProperty('--fit', Math.min(1, (table.clientWidth - 2 * parseFloat(getComputedStyle(table).paddingLeft)) / 794));
    addEventListener('resize', fit);
    fit();
  }

  document.querySelector('[data-print]')?.addEventListener('click', () => print());

  // The points of a class observed in a school without internet wait on the phone, and go when it is back.
  const csrf = document.querySelector('meta[name=csrf-token]')?.content;
  const KEPT = 'learn-observed';
  const kept = () => {
    try {
      return JSON.parse(localStorage.getItem(KEPT)) || [];
    } catch {
      return [];
    }
  };
  const keep = (all) => localStorage.setItem(KEPT, JSON.stringify(all));
  const give = ({ url, data }) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-TOKEN': csrf }, body: JSON.stringify(data) });
  let giving = false;
  const giveKept = async () => {
    if (giving || !csrf || !document.body.dataset.teacher) return;
    giving = true;
    try {
      for (const one of kept().filter((o) => o.who === document.body.dataset.teacher)) {
        const answer = await give(one);
        // Signed out, or the server is not well: later. Anything else is final.
        if (answer.status === 401 || answer.status === 419 || answer.status === 429 || answer.status >= 500 || answer.redirected) break;
        keep(kept().filter((o) => o.at !== one.at));
      }
    } catch {
      // still no internet
    }
    giving = false;
  };
  addEventListener('online', giveKept);
  giveKept();
  document.querySelectorAll('[data-observe]').forEach((form) => {
    const sum = form.querySelector('[data-total]');
    const digits = (n) => (document.documentElement.lang === 'bn' ? String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d]) : String(n));
    form.addEventListener('change', () => (sum.textContent = digits([...form.querySelectorAll('.pts :checked')].reduce((all, i) => all + Number(i.value), 0))));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      form.querySelector('aside button').disabled = true;
      const data = { points: [] };
      new FormData(form).forEach((value, name) => {
        const point = name.match(/^points\[(\d)\]$/);
        if (point) data.points[point[1]] = value;
        else if (name !== '_token') data[name] = value;
      });
      try {
        const answer = await give({ url: form.action, data });
        if (!answer.ok || answer.redirected) return form.submit(); // shows what is wrong
        location.href = form.dataset.back;
        return;
      } catch {
        // no internet
      }
      const all = kept().filter((o) => o.url !== form.action || !/observe\/\d+\/\d+$/.test(o.url));
      keep([...all, { at: Date.now(), who: document.body.dataset.teacher, url: form.action, data }]);
      const says = document.createElement('p');
      says.className = 'say';
      says.setAttribute('role', 'status');
      says.textContent = form.dataset.kept;
      form.replaceWith(says);
      says.scrollIntoView({ block: 'center' });
    });
  });

  // A note saves itself a moment after the last key, and when the page is left.
  const token = document.querySelector('meta[name=csrf-token]')?.content;
  document.querySelectorAll('[data-note]').forEach((note) => {
    const says = note.parentElement.querySelector('[role=status]');
    let later = 0;
    let saved = note.value;
    const save = () => {
      clearTimeout(later);
      later = 0;
      const text = note.value;
      if (text === saved) return;
      fetch(note.dataset.note, {
        method: 'PUT', keepalive: text.length < 15000,
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-TOKEN': token }, body: JSON.stringify({ note: text }),
      }).then((answer) => answer.ok, () => false).then((ok) => {
        if (ok) saved = text;
        says.textContent = ok ? note.dataset.ok : note.dataset.bad;
      });
    };
    note.addEventListener('input', () => {
      clearTimeout(later);
      later = setTimeout(save, 1200);
    });
    note.addEventListener('blur', save);
    addEventListener('pagehide', save);
  });
})();
