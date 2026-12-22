// The LMS's small helpers, for its own pages and for the same forms in Staff only.
(() => {
  // On a phone the menu is wider than the screen: the present page's name stays in sight.
  const menu = document.querySelector('.nav');
  const here = menu?.querySelector('[aria-current]');
  if (here) menu.scrollLeft = here.offsetLeft - menu.offsetLeft - 20;
  // A form that asks only for what goes with the chosen kind.
  document.querySelectorAll('[data-kind]').forEach((select) => {
    const show = () => select.form.querySelectorAll('[data-for]').forEach((el) => (el.hidden = !el.dataset.for.split(' ').includes(select.value)));
    select.addEventListener('change', show);
    addEventListener('pageshow', show);
    show();
  });

  // The names of the files chosen or dropped.
  document.querySelectorAll('.drop input[type=file]').forEach((input) => {
    const names = input.closest('.drop').querySelector('[data-names]');
    if (!names) return;
    const empty = names.textContent;
    input.addEventListener('change', () => (names.textContent = [...input.files].map((f) => f.name).join(', ') || empty));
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
