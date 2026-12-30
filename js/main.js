/* Aurelith — overlays, nav and scroll motion (shared by every page) */
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const capture = document.documentElement.classList.contains('capture');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const motion = !capture && !reduce;

  /* ---------- opened from disk: clean links (/shop) need their .html file ---------- */
  if (location.protocol === 'file:') {
    $$('a[href]').forEach(a => {
      const h = a.getAttribute('href');
      if (/^(https?:|mailto:|tel:|#|\/\/)/.test(h)) return;
      const m = h.match(/^([^?#]*)(.*)$/), p = m[1];
      if (/\.[a-z0-9]+$/i.test(p)) return;
      a.setAttribute('href', (p === '' || p.endsWith('/') ? p + 'index' : p) + '.html' + m[2]);
    });
    $$('form[action]').forEach(f => { const h = f.getAttribute('action'); if (!/\.[a-z0-9]+$/i.test(h)) f.setAttribute('action', h + '.html'); });
  }

  /* ---------- overlays: menu, bag drawer, search ---------- */
  const panels = { menu: $('#menu'), bag: $('#bag'), search: $('#search') };
  const scrim = $('.scrim');
  let current = null, opener = null;
  const focusables = el => $$('a[href],button:not([disabled]),input:not([type=hidden]):not(.hp),select,textarea', el).filter(x => x.offsetParent !== null);

  function open(name, from) {
    const el = panels[name]; if (!el) return;
    closeAll(true);
    current = name; opener = from || document.activeElement;
    el.classList.add('is-open'); el.setAttribute('aria-hidden', 'false');
    if (name !== 'menu') scrim.classList.add('is-open');
    $$('[data-open="' + name + '"][aria-expanded]').forEach(b => b.setAttribute('aria-expanded', 'true'));
    if (name === 'bag') { const t = $('#toast'); t && t.classList.remove('is-on'); }
    document.body.style.overflow = 'hidden';
    setTimeout(() => { const f = name === 'search' ? $('#searchInput') : focusables(el)[0]; f && f.focus({ preventScroll: true }); }, name === 'menu' ? 350 : 80);
  }
  function closeAll(silent) {
    Object.values(panels).forEach(el => { if (el) { el.classList.remove('is-open'); el.setAttribute('aria-hidden', 'true'); } });
    scrim && scrim.classList.remove('is-open');
    $$('[data-open][aria-expanded]').forEach(b => b.setAttribute('aria-expanded', 'false'));
    document.body.style.overflow = '';
    if (!silent && opener && current) { try { opener.focus({ preventScroll: true }); } catch (_) {} }
    current = null;
  }
  window.Aurelith = { open, closeAll };

  $$('.menu__links a').forEach((a, i) => a.style.transitionDelay = (0.3 + i * 0.07) + 's');
  document.addEventListener('click', e => {
    const o = e.target.closest('[data-open]');
    if (o) { e.preventDefault(); open(o.dataset.open, o); return; }
    const c = e.target.closest('[data-close]');
    if (c) { if (c.tagName !== 'A') e.preventDefault(); closeAll(); return; }
    // links inside the menu that point at this page's own anchors
    const a = e.target.closest('.menu a[href]');
    if (a && a.getAttribute('href').split('#')[0] === location.pathname) closeAll(true);
  });
  addEventListener('keydown', e => {
    if (!current) return;
    if (e.key === 'Escape') { closeAll(); return; }
    if (e.key === 'Tab') { // keep focus inside the open panel
      const f = focusables(panels[current]); if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  $$('[data-year]').forEach(el => el.textContent = new Date().getFullYear());

  /* ---------- nav: solid after hero, hides on scroll down ---------- */
  const nav = $('#nav'); let lastY = 0;
  const alwaysSolid = nav && nav.hasAttribute('data-solid');
  function navTick(y) {
    if (!nav) return;
    nav.classList.toggle('is-solid', alwaysSolid || y > 40);
    if (!capture) nav.classList.toggle('is-hidden', y > 400 && y > lastY && !current);
    lastY = y;
  }

  /* ---------- reveal once ---------- */
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    e.target.classList.add('in');
    if (e.target.matches('.numbers')) countUp(e.target);
    if (e.target.id === 'footword') e.target.style.setProperty('--fy', '0px');
    io.unobserve(e.target);
  }), { threshold: 0.12 });
  $$('.reveal, .numbers').forEach(el => io.observe(el));
  const fw = $('#footword'); if (fw && motion) { fw.style.setProperty('--fy', '180px'); io.observe(fw); }
  window.Aurelith.reveal = el => io.observe(el);

  function countUp(root) {
    if (!motion) return;
    $$('[data-count]', root).forEach(el => {
      const end = +el.dataset.count; let t0;
      const step = ts => { t0 = t0 || ts; const q = Math.min(1, (ts - t0) / 1500); el.textContent = Math.round(end * (1 - Math.pow(1 - q, 3))); if (q < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    });
  }

  /* ---------- scroll-linked: manifesto, depth gauge, parallax ---------- */
  const lines = $$('.manifesto__text span');
  const manifesto = $('#manifesto');
  const journey = $('#journey'), gauge = $('#gauge'), marker = $('#marker'), ch3 = $('#ch3');
  const chapters = $$('.chapter[data-depth]');
  const para = $$('[data-parallax]');

  function layoutGauge() {
    if (!journey || !ch3 || !gauge) return;
    gauge.style.setProperty('--gauge-end', (journey.offsetHeight - (ch3.offsetTop + 79)) + 'px');
  }
  function frame() {
    const y = scrollY, vh = innerHeight;
    navTick(y);
    if (motion && manifesto) {
      const r = manifesto.getBoundingClientRect();
      const p = clamp((vh * 0.8 - r.top) / (r.height * 0.75), 0, 1);
      lines.forEach((l, i) => l.style.setProperty('--o', (0.14 + 0.86 * clamp(p * lines.length - i, 0, 1)).toFixed(3)));
    }
    if (motion && journey && marker && gauge.offsetParent) {
      const top = journey.getBoundingClientRect().top;
      const len = gauge.offsetHeight;
      const pos = clamp(vh * 0.5 - top, 0, len);
      marker.style.transform = `translateY(${pos}px)`;
      const stops = [[0, 0]].concat(chapters.map(c => [c.offsetTop + (c.id === 'ch3' ? 79 : 129), +c.dataset.depth]));
      let d = 0;
      for (let i = 1; i < stops.length; i++) {
        const [ya, da] = stops[i - 1], [yb, db] = stops[i];
        if (pos <= yb) { d = da + (db - da) * (pos - ya) / (yb - ya); break; } d = db;
      }
      marker.firstElementChild.textContent = (d < 1 ? '0' : '−' + Math.round(d)) + ' M';
      marker.style.opacity = (vh * 0.5 - top) > -40 && (vh * 0.5 - top) < len + 40 ? 1 : 0;
    }
    if (motion) para.forEach(img => {
      const r = img.parentElement.getBoundingClientRect();
      if (r.bottom < -200 || r.top > vh + 200) return;
      img.style.setProperty('--py', (((r.top + r.height / 2) - vh / 2) * -(+img.dataset.parallax)).toFixed(1) + 'px');
    });
    requestAnimationFrame(frame);
  }
  addEventListener('load', layoutGauge); addEventListener('resize', layoutGauge); layoutGauge();
  if (marker && !motion) marker.style.display = 'none';
  requestAnimationFrame(frame);
})();
