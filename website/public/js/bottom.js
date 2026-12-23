// The helpline closes when something else is pressed.
(() => {
  const help = document.querySelector('.helpline');
  if (!help) return;
  document.addEventListener('click', (e) => help.contains(e.target) || (help.open = false));
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !help.open) return;
    help.open = false;
    help.querySelector('summary').focus();
  });
})();
