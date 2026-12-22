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

  // A spoken comment.
  const talk = form.querySelector('[data-talk]');
  const heard = form.querySelector('audio');
  const input = form.elements.voice;
  const drop = form.querySelector('[data-hush]');
  let recorder;
  let clock;
  if (!window.MediaRecorder || !navigator.mediaDevices) talk.hidden = true;
  const words2 = talk.lastElementChild;
  const start = words2.textContent;
  talk.addEventListener('click', async () => {
    if (recorder?.state === 'recording') return recorder.stop();
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      words2.textContent = talk.dataset.bad;
      return;
    }
    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg'].find((t) => MediaRecorder.isTypeSupported(t));
    recorder = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 32000 });
    const parts = [];
    recorder.ondataavailable = (e) => parts.push(e.data);
    const began = Date.now();
    const tick = () => {
      const s = Math.floor((Date.now() - began) / 1000);
      words2.textContent = `${talk.dataset.stop} ${digits(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`)}`;
      if (s >= 180) recorder.stop();
    };
    clock = setInterval(tick, 500);
    tick();
    talk.setAttribute('aria-pressed', true);
    recorder.onstop = () => {
      clearInterval(clock);
      stream.getTracks().forEach((t) => t.stop());
      talk.setAttribute('aria-pressed', false);
      words2.textContent = talk.dataset.again;
      const kind = type.split(';')[0];
      const file = new File(parts, `voice.${{ 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg' }[kind]}`, { type: kind });
      const all = new DataTransfer();
      all.items.add(file);
      input.files = all.files;
      form.elements.no_voice.value = '';
      heard.src = URL.createObjectURL(file);
      heard.hidden = drop.hidden = false;
      dirty = true;
    };
    recorder.start();
  });
  drop.addEventListener('click', () => {
    input.value = '';
    form.elements.no_voice.value = 1;
    heard.removeAttribute('src');
    heard.hidden = drop.hidden = true;
    words2.textContent = start;
    dirty = true;
  });

  form.addEventListener('submit', (e) => {
    if (recorder?.state === 'recording') {
      e.preventDefault();
      recorder.stop();
      return;
    }
    dirty = false;
  });
  addEventListener('beforeunload', (e) => dirty && e.preventDefault());
}
