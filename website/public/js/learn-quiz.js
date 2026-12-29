// A quiz being answered: each choice is saved at once, and it ends by itself when the time is up.
const form = document.querySelector('[data-quiz]');
const digits = (t) => (document.documentElement.lang === 'bn' ? t.replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d]) : t);
const unsaved = form.querySelector('[data-unsaved]');
let ending = false;
let saving = Promise.resolve();
// When it ends, by this phone's clock.
let stops = form.dataset.left ? Date.now() + Number(form.dataset.left) * 1000 : 0;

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
      if (stops && answer.status === 200) {
        // The teacher may have changed when it closes. A second or two is only the way here.
        const told = Date.now() + (await answer.json()).left * 1000;
        if (Math.abs(told - stops) > 2000) stops = told;
      }
    } catch {
      unsaved.textContent = form.dataset.bad;
      unsaved.hidden = false;
    }
  });
};
form.addEventListener('change', save);

// One question on the screen at a time. Without this script they are all there, one below the other.
const questions = [...form.querySelectorAll('fieldset')];
const parts = form.querySelector('[data-seg]');
const before = form.querySelector('[data-before]');
const next = form.querySelector('[data-next]');
const last = form.querySelector('[data-end]');
const answered = (q) => !!q.querySelector(':checked');
let at = Math.max(0, questions.findIndex((q) => !answered(q)));
const show = (n) => {
  const moved = n !== at;
  at = Math.min(questions.length - 1, Math.max(0, n));
  questions.forEach((q, i) => (q.hidden = i !== at));
  [...parts.children].forEach((part, i) => {
    part.className = i === at ? 'here' : answered(questions[i]) ? 'has' : '';
    part.setAttribute('aria-current', i === at ? 'step' : 'false');
  });
  before.hidden = !at;
  next.hidden = at === questions.length - 1;
  last.hidden = !next.hidden;
  if (moved) {
    scrollTo(0, 0);
    questions[at].focus({ preventScroll: true });
  }
};
form.addEventListener('change', () => show(at));
form.classList.add('one-by-one');
parts.hidden = false;
[...parts.children].forEach((part, i) => part.addEventListener('click', () => show(i)));
before.addEventListener('click', () => show(at - 1));
next.addEventListener('click', () => show(at + 1));
show(at);

form.addEventListener('submit', (e) => {
  const open = questions.find((q) => !answered(q));
  if (open && !window.confirm(form.querySelector('[data-end]').dataset.ask)) {
    e.preventDefault();
    show(questions.indexOf(open));
    return;
  }
  ending = true;
});

if (form.dataset.left) {
  const clock = form.querySelector('[data-clock]');
  let asking = false;
  // The last answers go once more: what comes back says whether there is more time now.
  const up = async () => {
    if (asking || ending) return;
    asking = true;
    save();
    await Promise.race([saving, new Promise((go) => setTimeout(go, 5000))]);
    asking = false;
    if (stops <= Date.now()) end();
  };
  // The phone may sleep: the clock goes by the time, not by its own ticks.
  const tick = () => {
    const left = Math.max(0, Math.ceil((stops - Date.now()) / 1000));
    clock.textContent = digits(`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
    clock.classList.toggle('r', left <= 30);
    if (!left) up();
  };
  setInterval(tick, 500);
  document.addEventListener('visibilitychange', tick);
}
// Back with the browser's button after finishing: the page as it is now, not the old form.
addEventListener('pageshow', (e) => e.persisted && location.reload());
