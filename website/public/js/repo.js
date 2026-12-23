// The teachers' repository: files are dropped on the form, and go to the server one by one.
(() => {
  const t = window.ittcText;
  document.querySelectorAll('[data-each]').forEach((form) => {
    const input = form.querySelector('[type=file]');
    const says = form.querySelector('[data-progress]');
    const send = form.querySelector('button');
    const drop = input.closest('.drop');
    let going = false;
    ['dragenter', 'dragover'].forEach((name) => drop.addEventListener(name, () => drop.classList.add('over')));
    ['dragleave', 'drop'].forEach((name) => drop.addEventListener(name, () => drop.classList.remove('over')));
    addEventListener('beforeunload', (e) => going && e.preventDefault());
    form.addEventListener('submit', async (e) => {
      const files = [...input.files];
      const { kind, title } = form.elements;
      if (going) return e.preventDefault();
      if (kind.value === 'link' || !files.length) return; // as any other form
      e.preventDefault();
      going = send.disabled = input.disabled = true;
      says.hidden = false;
      const failed = [];
      let done = 0;
      for (const [i, file] of files.entries()) {
        says.textContent = t('Uploading {i} of {n}…', { i: i + 1, n: files.length }) + ' ' + file.name;
        try {
          if (file.size > 24 * 1048576) throw new Error(t('It is larger than 24 MB. Give a link instead.'));
          await window.ittcSend(form.action, file, { kind: kind.value, title: files.length === 1 ? title.value : '', count: done + 1 });
          done++;
        } catch (error) {
          failed.push([file, error.message]);
        }
      }
      going = false;
      if (!failed.length) return void (location.href = form.dataset.each);
      // What did not go stays chosen, to be sent again.
      const left = new DataTransfer();
      failed.forEach(([file]) => left.items.add(file));
      send.disabled = input.disabled = false;
      input.files = left.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      says.textContent = [done ? t('{n} added. Open the page again to see them.', { n: done }) : '', t('These were not uploaded:'), ...failed.map(([file, why]) => (why.startsWith(file.name) ? why : `${file.name}: ${why}`))].filter(Boolean).join('\n');
    });
  });
})();
