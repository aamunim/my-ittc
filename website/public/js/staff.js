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
    changed = false;
    const button = e.target.querySelector('button:not([type=button])');
    if (button) setTimeout(() => (button.disabled = true));
  });
  addEventListener('pageshow', (e) => e.persisted && document.querySelectorAll('button:disabled').forEach((b) => (b.disabled = false)));

  // The home page's sections: up and down.
  document.querySelector('.sections')?.addEventListener('click', (e) => {
    const button = e.target.closest('[data-move]');
    if (!button) return;
    const row = button.closest('li');
    const other = button.dataset.move === '1' ? row.nextElementSibling : row.previousElementSibling;
    if (!other) return;
    button.dataset.move === '1' ? other.after(row) : other.before(row);
    row.parentElement.querySelectorAll('.order input').forEach((input, i) => (input.value = i + 1));
    changed = true;
    button.focus();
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
