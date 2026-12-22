// A quiz being answered: each choice is saved at once, and it ends by itself when the time is up.
const form = document.querySelector('[data-quiz]');
const digits = (t) => (document.documentElement.lang === 'bn' ? t.replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d]) : t);
const unsaved = form.querySelector('[data-unsaved]');
let ending = false;
let saving = Promise.resolve();

const end = () => {
  if (ending) return;
  ending = true;
  form.submit();
};

const save = () => {
  saving = saving.then(async () => {
    if (ending) return;
    const body = new FormData(form);
    body.set('save', 1);
    try {
      const answer = await fetch(form.action, { method: 'POST', body, headers: { Accept: 'application/json' } });
      if (answer.status === 410) return end();
      if (!answer.ok) throw new Error(answer.status);
      unsaved.hidden = true;
    } catch {
      unsaved.textContent = form.dataset.bad;
      unsaved.hidden = false;
    }
  });
};
form.addEventListener('change', save);

form.addEventListener('submit', (e) => {
  const open = [...form.querySelectorAll('fieldset')].find((f) => !f.querySelector(':checked'));
  if (open && !window.confirm(form.querySelector('[data-end]').dataset.ask)) {
    e.preventDefault();
    open.scrollIntoView({ block: 'center' });
    return;
  }
  ending = true;
});

if (form.dataset.left) {
  const clock = form.querySelector('[data-clock]');
  // The phone may sleep: the clock goes by the time, not by its own ticks.
  const stops = Date.now() + Number(form.dataset.left) * 1000;
  const tick = () => {
    const left = Math.max(0, Math.ceil((stops - Date.now()) / 1000));
    clock.textContent = digits(`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
    clock.classList.toggle('r', left <= 30);
    if (!left) end();
  };
  setInterval(tick, 500);
  document.addEventListener('visibilitychange', tick);
}
// Back with the browser's button after finishing: the page as it is now, not the old form.
addEventListener('pageshow', (e) => e.persisted && location.reload());
