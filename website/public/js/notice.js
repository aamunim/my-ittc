// Print and share, on the page of a notice.
(() => {
  document.querySelector('[data-print]')?.addEventListener('click', () => print());
  const share = document.querySelector('[data-share]');
  share?.addEventListener('click', async () => {
    const { share: url, title, copied } = share.dataset;
    if (navigator.share) return void navigator.share({ title, url }).catch(() => {});
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      return void prompt(title, url);
    }
    const words = share.querySelector('span');
    const was = words.dataset.was || (words.dataset.was = words.textContent);
    words.textContent = copied;
    clearTimeout(share.wait);
    share.wait = setTimeout(() => (words.textContent = was), 2000);
  });
})();
