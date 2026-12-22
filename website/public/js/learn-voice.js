// Records a spoken comment into the form it stands in.
document.querySelectorAll('[data-voice]').forEach((part) => {
  const form = part.closest('form');
  const talk = part.querySelector('[data-talk]');
  const heard = part.querySelector('audio');
  const input = part.querySelector('[name=voice]');
  const none = part.querySelector('[name=no_voice]');
  const drop = part.querySelector('[data-hush]');
  const words = talk.lastElementChild;
  const start = words.textContent;
  const digits = (n) => (document.documentElement.lang === 'bn' ? n.replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d]) : n);
  const touched = () => part.dispatchEvent(new Event('input', { bubbles: true }));
  let recorder;
  if (!window.MediaRecorder || !navigator.mediaDevices) {
    talk.hidden = true;
    return;
  }
  talk.addEventListener('click', async () => {
    if (recorder?.state === 'recording') return recorder.stop();
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      words.textContent = part.dataset.bad;
      return;
    }
    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg'].find((t) => MediaRecorder.isTypeSupported(t));
    recorder = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 32000 });
    const parts = [];
    const began = Date.now();
    const tick = () => {
      const s = Math.floor((Date.now() - began) / 1000);
      words.textContent = `${part.dataset.stop} ${digits(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`)}`;
      if (s >= 180) recorder.stop();
    };
    const clock = setInterval(tick, 500);
    tick();
    talk.setAttribute('aria-pressed', true);
    recorder.ondataavailable = (e) => parts.push(e.data);
    recorder.onstop = () => {
      clearInterval(clock);
      stream.getTracks().forEach((t) => t.stop());
      talk.setAttribute('aria-pressed', false);
      words.textContent = part.dataset.again;
      const kind = type.split(';')[0];
      const file = new File(parts, `voice.${{ 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg' }[kind]}`, { type: kind });
      const all = new DataTransfer();
      all.items.add(file);
      input.files = all.files;
      none.value = '';
      heard.src = URL.createObjectURL(file);
      heard.hidden = drop.hidden = false;
      touched();
    };
    form.querySelectorAll('[data-or-voice]').forEach((box) => (box.required = false));
    recorder.start();
  });
  drop.addEventListener('click', () => {
    input.value = '';
    none.value = 1;
    heard.removeAttribute('src');
    heard.hidden = drop.hidden = true;
    words.textContent = start;
    form.querySelectorAll('[data-or-voice]').forEach((box) => (box.required = true));
    touched();
  });
  // Sending while it still records stops it first, to be heard.
  form.addEventListener('submit', (e) => {
    if (recorder?.state !== 'recording') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    recorder.stop();
  });
});
