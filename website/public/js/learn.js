// The LMS's small helpers, for its own pages and for the same forms in Staff only.
(() => {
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
