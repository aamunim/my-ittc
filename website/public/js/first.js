// Before the page is drawn: the logo is built up only on the first page of a visit.
try {
  if (!sessionStorage.getItem('mark')) {
    sessionStorage.setItem('mark', '1');
    document.documentElement.classList.add('first');
  }
} catch { /* the logo then stands still */ }
