// The teacher's marks on a paper: shown on its pages, and put there while marking.
const root = document.querySelector('[data-mark]');
const form = document.querySelector('[data-marking]');
let pins = JSON.parse(root.dataset.mark || '[]');
const places = () => [...root.querySelectorAll('.pagefile')].flatMap((file) => {
  const f = Number(file.dataset.file);
  const leaves = [...file.querySelectorAll('.leaf')];
  return file.querySelector('[data-pdf]') ? leaves.map((el) => ({ el, f, p: Number(el.dataset.n) })) : [{ el: file, f, p: 0 }];
});
const draw = () => places().forEach(({ el, f, p }) => {
  el.querySelectorAll('.pin').forEach((old) => old.remove());
  pins.filter((pin) => pin.f === f && pin.p === p).forEach((pin) => {
    const mark = document.createElement(form ? 'button' : 'span');
    if (form) {
      mark.type = 'button';
      mark.title = form.dataset.out;
      mark.onclick = (e) => {
        e.stopPropagation();
        pins = pins.filter((other) => other !== pin);
        changed();
      };
    }
    mark.className = `pin ${pin.k}`;
    mark.textContent = { ok: '✓', no: '✗' }[pin.k] || pin.t;
    // A long comment near the right edge grows to the left.
    mark.style.cssText = pin.k === 'c' && pin.x > 0.6 ? `right:${(1 - pin.x) * 100}%;top:${pin.y * 100}%` : `left:${pin.x * 100}%;top:${pin.y * 100}%`;
    el.append(mark);
  });
});
root.querySelectorAll('[data-pdf]').forEach((pdf) => pdf.addEventListener('pages', draw));
draw();

let dirty = false;
function changed() {
  dirty = true;
  form.elements.pins.value = JSON.stringify(pins);
  form.querySelector('[data-undo]').hidden = !pins.length;
  draw();
}
if (form) {
  let tool = 'ok';
  const words = form.querySelector('[data-words]');
  form.querySelectorAll('[data-tool]').forEach((button) => button.addEventListener('click', () => {
    tool = button.dataset.tool;
    form.querySelectorAll('[data-tool]').forEach((b) => b.setAttribute('aria-pressed', b === button));
    words.hidden = tool !== 'c';
    if (tool === 'c') words.focus();
  }));
  form.querySelector('[data-undo]').addEventListener('click', () => {
    pins.pop();
    changed();
  });
  root.addEventListener('click', (e) => {
    const place = places().find(({ el }) => el.contains(e.target));
    if (!place) return;
    if (tool === 'c' && !words.value.trim()) return words.focus();
    const box = place.el.getBoundingClientRect();
    pins.push({ f: place.f, p: place.p, x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height, k: tool, t: tool === 'c' ? words.value.trim() : '' });
    changed();
  });

  // The sum, as the points are given.
  const total = form.querySelector('[data-total]');
  const digits = (n) => (document.documentElement.lang === 'bn' ? String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d]) : n);
  const sum = () => {
    const all = [...form.querySelectorAll('[data-point]')].filter((i) => i.type !== 'radio' || i.checked).reduce((s, i) => s + (Number(i.value) || 0), 0);
    total.textContent = digits(Math.round(all * (100 - form.dataset.cut)) / 100);
  };
  form.addEventListener('input', () => {
    dirty = true;
    sum();
  });
  sum();
  form.querySelectorAll('[data-say]').forEach((button) => button.addEventListener('click', () => {
    const box = form.elements.comment;
    box.value = `${box.value.trim()} ${button.dataset.say}`.trim();
    dirty = true;
  }));

  form.addEventListener('submit', () => (dirty = false));
  addEventListener('beforeunload', (e) => dirty && e.preventDefault());
}
