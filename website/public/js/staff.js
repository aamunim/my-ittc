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
    body.append('file', await shrink(file), file.name || 'file');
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

  const burger = document.querySelector('.burger');
  burger?.addEventListener('click', () => {
    burger.setAttribute('aria-expanded', String(document.getElementById('menu').classList.toggle('open')));
  });

  // Unsaved work: asked before it is lost; and typing counts as work, so it is not signed out.
  let changed = false;
  let pinged = Date.now();
  const touch = (e) => {
    if (!e.target.closest('[data-guard]')) return;
    changed = true;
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
    if (e.target.dataset.confirm && !confirm(e.target.dataset.confirm)) {
      e.preventDefault();
      return;
    }
    // A preview opens beside the form, which stays as it is, unsaved.
    if (e.submitter?.formTarget === '_blank') return;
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
      progress.textContent = `${bn(files.length)}টার মধ্যে ${bn(i + 1)} নম্বর ছবি উঠছে…`;
      try {
        await window.ittcSend(target.dataset.photos, file, { last: i === files.length - 1 ? 1 : 0 });
      } catch (error) {
        failed.push(`${file.name}: ${error.message}`);
      }
    }
    if (failed.length) alert(`এই ছবিগুলো ওঠেনি:\n${failed.join('\n')}`);
    location.reload();
  });
})();
