/* Shimehub · theme.js
   Load in <head> (blocking) so the saved theme is applied before first paint. */
(function () {
  var KEY = 'shime-theme';
  var root = document.documentElement;

  /* Palette shared by every page's Tailwind config (values come from theme.css). */
  var v = function (n) { return 'rgb(var(--c-' + n + ') / <alpha-value>)'; };
  window.SHIME_COLORS = {
    paper: v('paper'), ink: v('ink'), line: v('line'), blush: v('blush'),
    taupe: { DEFAULT: v('taupe'), dark: v('taupe-dark'), light: v('taupe-light') },
    sage: { DEFAULT: v('sage'), deep: v('sage-deep') },
  };
  /* Wedding-site (site.html) uses its own ink / line / mute / surface tones. */
  window.SHIME_SITE_COLORS = {
    ink: v('site-ink'), mute: v('mute'), surface: v('surface'), line: v('site-line')
  };

  function stored() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function systemDark() { return window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches; }
  function apply(theme) {
    root.setAttribute('data-theme', theme);
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', theme === 'dark' ? '#14120f' : '#fbf7f0');
    document.querySelectorAll('[data-theme-toggle]').forEach(function (b) {
      b.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');
      b.setAttribute('aria-label', theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
      b.setAttribute('title', theme === 'dark' ? 'Light mode' : 'Dark mode');
    });
  }

  apply(stored() || (systemDark() ? 'dark' : 'light'));

  /* Follow the OS only until the visitor makes their own choice. */
  if (window.matchMedia) {
    var mq = matchMedia('(prefers-color-scheme: dark)');
    var onSys = function (e) { if (!stored()) apply(e.matches ? 'dark' : 'light'); };
    mq.addEventListener ? mq.addEventListener('change', onSys) : mq.addListener && mq.addListener(onSys);
  }

  /* Phone/tablet → tap to call.  Computer → WhatsApp chat. */
  var PHONE = '+251940182503';
  var WA = 'https://wa.me/251940182503';
  var ua = navigator.userAgent || '';
  var isMobile = /Android|iPhone|iPad|iPod|Mobile|Windows Phone/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); /* iPadOS */
  root.setAttribute('data-device', isMobile ? 'mobile' : 'desktop');

  function setupContact() {
    document.querySelectorAll('[data-addis-contact]').forEach(function (a) {
      if (isMobile) {
        a.href = 'tel:' + PHONE;
        a.removeAttribute('target');
        a.setAttribute('aria-label', 'Developed by Addis Software. Tap to call ' + PHONE);
        a.title = 'Call Addis Software';
      } else {
        a.href = WA;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.setAttribute('aria-label', 'Developed by Addis Software. Chat on WhatsApp');
        a.title = 'Chat with Addis Software on WhatsApp';
      }
    });
  }

  document.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('[data-theme-toggle]');
    if (!btn) return;
    var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    root.classList.add('theme-anim');
    apply(next);
    try { localStorage.setItem(KEY, next); } catch (err) {}
    setTimeout(function () { root.classList.remove('theme-anim'); }, 450);
  });

  function ready() { apply(root.getAttribute('data-theme')); setupContact(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();

  /* Pages rendered by Alpine add the button after load — watch for it. */
  if (window.MutationObserver) {
    var queued = false;
    new MutationObserver(function () {
      if (queued) return; queued = true;
      requestAnimationFrame(function () { queued = false; setupContact(); apply(root.getAttribute('data-theme')); });
    }).observe(document.documentElement, { childList: true, subtree: true });
  }
})();
