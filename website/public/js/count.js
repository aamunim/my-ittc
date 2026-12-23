// Says that this page is looked at and for how long: only while it is in front, and not when nobody has
// touched it for ten minutes. A phone or computer where staff sign in is left out.
(() => {
  const me = document.currentScript;
  const { to, who, ga } = me.dataset;
  const REST = 10 * 60 * 1000;
  let id;
  try {
    if (localStorage.getItem('ittc-staff')) return;
    id = localStorage.getItem('ittc-visitor');
    if (!/^[a-f0-9]{32}$/.test(id)) {
      id = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem('ittc-visitor', id);
    }
  } catch {
    return; // Nothing can be kept in this browser: every page would look like a new person.
  }

  let since = 0; // in front since
  let spent = 0; // and before that, not yet told
  let touched = Date.now();
  let from = '';
  try {
    from = document.referrer ? new URL(document.referrer).host : '';
    if (from === location.host) from = '';
    from ||= /[?&]utm_source=([\w.-]+)/.exec(location.search)?.[1] || (/[?&]fbclid=/.test(location.search) ? 'facebook.com' : '');
  } catch { /* an odd address */ }

  const say = (seconds, opened) => {
    const body = new Blob([JSON.stringify({ v: id, p: location.pathname, s: seconds, o: opened, r: from || null, w: who || null })], { type: 'application/json' });
    return navigator.sendBeacon(to, body);
  };
  const stop = () => {
    if (!since) return;
    spent += Math.max(0, Math.min(Date.now(), touched + REST) - since);
    since = 0;
  };
  const go = () => {
    if (!since && document.visibilityState === 'visible' && Date.now() - touched < REST) since = Date.now();
  };
  const tell = () => {
    stop();
    go();
    const seconds = Math.floor(spent / 1000);
    if (seconds > 0 && say(seconds, false)) spent -= seconds * 1000;
  };

  const open = () => {
    say(0, true);
    go();
  };
  if (document.prerendering) document.addEventListener('prerenderingchange', open, { once: true });
  else open();
  const touch = () => {
    // A long rest ends the count at its tenth minute, and this begins it anew.
    if (Date.now() - touched >= REST) stop();
    touched = Date.now();
    go();
  };
  ['pointerdown', 'keydown', 'scroll', 'touchstart', 'mousemove'].forEach((e) => addEventListener(e, touch, { passive: true, capture: true }));
  // A film plays in a frame of its own, where touching is not seen.
  setInterval(() => {
    if (document.activeElement?.tagName === 'IFRAME' || [...document.querySelectorAll('audio,video')].some((m) => !m.paused)) touch();
    tell();
  }, 25000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      touched = Date.now();
      go();
    } else {
      stop();
      tell();
    }
  });
  addEventListener('pagehide', tell);
  addEventListener('pageshow', (e) => e.persisted && open());

  if (ga) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = function gtag() {
      window.dataLayer.push(arguments);
    };
    window.gtag('js', new Date());
    window.gtag('config', ga);
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga)}`;
    document.head.append(script);
  }
})();
