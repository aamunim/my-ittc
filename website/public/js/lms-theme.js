// The LMS's colours, as this browser chose them.
try {
  if (localStorage.getItem('ittc-lms') === 'dark') document.documentElement.dataset.theme = 'dark';
} catch {}
