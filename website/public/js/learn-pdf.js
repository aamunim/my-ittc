// Reads a PDF on the page: each page is drawn when it comes near the screen, and dropped when it is
// far, so a long one does not fill a phone's memory. The place is kept on the device.
const boxes = [...document.querySelectorAll('[data-pdf]')];
const { getDocument, GlobalWorkerOptions } = await import(boxes[0].dataset.lib);
GlobalWorkerOptions.workerSrc = boxes[0].dataset.worker;

const digits = (n) => (document.documentElement.lang === 'bn' ? String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d]) : n);
boxes.forEach(async (box) => {
  const key = `learn-page-${box.dataset.place}`;
  let zoom = 1;
  const bar = box.nextElementSibling?.matches('.pdfbar') && box.nextElementSibling; // only a file that has the page to itself
  try {
    const pdf = await getDocument({ url: box.dataset.pdf, isEvalSupported: false }).promise;
    const first = (await pdf.getPage(1)).getViewport({ scale: 1 });
    box.textContent = '';
    const pages = Array.from({ length: pdf.numPages }, (_, i) => {
      const page = document.createElement('div');
      page.className = 'leaf';
      page.dataset.n = i + 1;
      page.style.aspectRatio = `${first.width} / ${first.height}`;
      box.append(page);
      return page;
    });

    const draw = async (leaf) => {
      const turn = (leaf.turn = (leaf.turn || 0) + 1);
      leaf.task?.cancel();
      const page = await pdf.getPage(Number(leaf.dataset.n));
      const size = page.getViewport({ scale: 1 });
      leaf.style.aspectRatio = `${size.width} / ${size.height}`;
      const dense = Math.min(devicePixelRatio || 1, 2);
      const scale = Math.min((leaf.clientWidth * dense) / size.width, Math.sqrt(12e6 / (size.width * size.height)));
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', box.dataset.page.replace('%n', digits(leaf.dataset.n)).replace('%a', digits(pdf.numPages)));
      leaf.task = page.render({ canvasContext: canvas.getContext('2d'), viewport });
      try {
        await leaf.task.promise;
        if (turn === leaf.turn && leaf.near) {
          leaf.querySelector('canvas')?.remove();
          leaf.prepend(canvas);
        }
      } catch (e) {
        if (e.name !== 'RenderingCancelledException') throw e;
      }
    };
    box.dispatchEvent(new CustomEvent('pages')); // learn-mark.js puts its marks on them
    const near = new IntersectionObserver((seen) => seen.forEach(({ target, isIntersecting }) => {
      target.near = isIntersecting;
      if (isIntersecting) draw(target);
      else target.querySelector('canvas')?.remove();
    }), { rootMargin: '900px 0px' });
    pages.forEach((p) => near.observe(p));

    if (!bar) return;
    const at = bar.querySelector('[data-at]');
    const here = new IntersectionObserver((seen) => seen.filter((s) => s.isIntersecting).forEach(({ target }) => {
      at.textContent = box.dataset.page.replace('%n', digits(target.dataset.n)).replace('%a', digits(pdf.numPages));
      localStorage.setItem(key, target.dataset.n);
    }), { rootMargin: '-45% 0px -50% 0px' });
    bar.hidden = false;
    const last = Number(localStorage.getItem(key));
    if (last > 1 && pages[last - 1]) pages[last - 1].scrollIntoView({ block: 'start' });
    pages.forEach((p) => here.observe(p));

    bar.addEventListener('click', (e) => {
      const step = Number(e.target.dataset?.zoom);
      if (!step) return;
      zoom = Math.min(3, Math.max(1, zoom + step / 2));
      const now = Number(localStorage.getItem(key)) || 1;
      box.style.setProperty('--zoom', zoom);
      pages[now - 1].scrollIntoView({ block: 'start' });
      pages.filter((p) => p.near).forEach(draw);
    });
  } catch (e) {
    console.error(e);
    box.innerHTML = '';
    const bad = document.createElement('p');
    bad.className = 'wait';
    bad.textContent = box.dataset.bad;
    box.append(bad);
  }
});
