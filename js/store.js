/* Aurelith — bag, wishlist, search, forms and page logic */
(function () {
  const C = window.CATALOG; if (!C) return;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const A = window.Aurelith || { open() {}, closeAll() {}, reveal() {} };
  const byId = Object.fromEntries(C.products.map(p => [p.id, p]));
  const cats = Object.fromEntries(C.categories.map(c => [c.id, c.label]));
  const fmt = n => '$' + Number(n).toLocaleString('en-US');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const page = document.body.dataset.page;
  // site root, worked out from this script's own URL, so links work on any host and from file://
  const R = new URL('..', document.currentScript.src).href;
  const H = location.protocol === 'file:' ? '.html' : ''; // clean URLs online, .html files on disk
  const API = location.protocol === 'file:' ? 'http://localhost:3000/api/' : R + 'api/';
  const ARROW = '<svg class="arrow" viewBox="0 0 22 14" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M0 7h21M15 1l6 6-6 6"/></svg>';

  /* ================= storage ================= */
  const CART = 'aurelith.cart.v1', SAVED = 'aurelith.saved.v1', PROMO = 'aurelith.promo', LAST = 'aurelith.lastOrder';
  const read = k => { try { const v = JSON.parse(localStorage.getItem(k)); return Array.isArray(v) ? v : []; } catch (_) { return []; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };

  /* ================= bag model ================= */
  // a line is { id, option: '' | 'stand', qty } — prices always come from the catalog
  function getCart() {
    const seen = {};
    return read(CART).map(l => {
      const p = byId[l && l.id]; if (!p) return null;
      const option = l.option === 'stand' && p.stand ? 'stand' : '';
      const left = p.stock - (seen[p.id] || 0);
      const qty = Math.min(Math.max(1, Math.floor(+l.qty || 0)), left);
      if (qty < 1) return null;
      seen[p.id] = (seen[p.id] || 0) + qty;
      return { id: p.id, option, qty };
    }).filter(Boolean);
  }
  const setCart = c => { write(CART, c); renderAll(); };
  const unit = l => byId[l.id].price + (l.option === 'stand' ? C.standOption.price : 0);
  const count = c => c.reduce((s, l) => s + l.qty, 0);
  const subtotal = c => c.reduce((s, l) => s + unit(l) * l.qty, 0);
  const held = (c, id) => c.filter(l => l.id === id).reduce((s, l) => s + l.qty, 0);
  const optLabel = l => byId[l.id].stand ? (l.option === 'stand' ? 'With walnut stand' : 'Raw') : byId[l.id].origin;

  function addToBag(id, option = '', qty = 1) {
    const p = byId[id]; if (!p) return { ok: false, msg: 'This stone is no longer available.' };
    if (p.stock < 1) return { ok: false, msg: 'Sorry, this stone has sold.' };
    const c = getCart();
    if (held(c, id) + qty > p.stock) return { ok: false, full: true, msg: p.stock === 1 ? 'This one-of-a-kind piece is already in your bag.' : `All ${p.stock} available pieces are already in your bag.` };
    const line = c.find(l => l.id === id && l.option === option);
    if (line) line.qty += qty; else c.unshift({ id, option, qty });
    setCart(c); bump();
    return { ok: true };
  }
  function changeQty(id, option, d) {
    const c = getCart(), l = c.find(x => x.id === id && x.option === option); if (!l) return;
    if (d > 0 && held(c, id) >= byId[id].stock) return;
    l.qty += d; setCart(c.filter(x => x.qty > 0));
  }
  const removeLine = (id, option) => setCart(getCart().filter(x => !(x.id === id && x.option === option)));
  function bump() { $$('.bag-count').forEach(el => { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }); }

  /* ================= saved (wishlist) ================= */
  const getSaved = () => read(SAVED).filter(id => byId[id]);
  function toggleSaved(id) {
    const s = getSaved(), i = s.indexOf(id);
    if (i > -1) s.splice(i, 1); else s.unshift(id);
    write(SAVED, s); renderAll();
  }

  /* ================= shared markup ================= */
  const pic = (p, sizes = '120px') => `<img src="${R}images/sm/${p.image}" alt="" loading="lazy" style="object-position:${p.pos}" sizes="${sizes}">`;
  function lineHTML(l, cls) {
    const p = byId[l.id], max = held(getCart(), l.id) >= p.stock;
    return `<div class="${cls}" data-line="${p.id}" data-option="${l.option}">
      <figure><a href="${R}products/${p.id}${H}" tabindex="-1">${pic(p)}</a></figure>
      <div><h3><a href="${R}products/${p.id}${H}">${esc(p.name)}</a></h3><span class="label muted">N°${p.no} · ${esc(optLabel(l))}</span>
        <div class="qty"><button type="button" data-qty="-1" aria-label="One fewer ${esc(p.name)}">−</button><span aria-live="polite">${l.qty}</span><button type="button" data-qty="1" aria-label="One more ${esc(p.name)}"${max ? ' disabled title="No more available"' : ''}>+</button></div></div>
      <div><div class="price">${fmt(unit(l) * l.qty)}</div><button class="remove" type="button" data-remove>Remove</button></div></div>`;
  }
  function cardHTML(p, extra = '') {
    const sold = p.stock < 1;
    return `<article class="card" data-id="${p.id}"><div class="card__media"><a href="${R}products/${p.id}${H}" tabindex="-1" aria-hidden="true">
      <img src="${R}images/sm/${p.image}" alt="${esc(p.name)}" loading="lazy" style="object-position:${p.pos}"></a>
      ${sold ? '<button class="card__quick" type="button" disabled>Sold</button>' : `<button class="card__quick" type="button" data-add="${p.id}">Quick add +</button>`}</div>
      <a class="card__row" href="${R}products/${p.id}${H}"><span>${esc(p.name)}</span><span>${fmt(p.price)}</span></a>
      <div class="card__meta">${esc(p.origin)} · ${cats[p.category]}</div>${extra}</article>`;
  }
  function shippingNote(sub) {
    const free = C.freeShippingOver, left = free - sub;
    return { text: left > 0 ? `Add ${fmt(left)} for free insured shipping` : 'Free insured shipping unlocked', p: Math.min(1, sub / free) };
  }
  function setProgress(el, sub) {
    if (!el) return; const s = shippingNote(sub);
    $('span', el).textContent = s.text; el.style.setProperty('--p', s.p); el.classList.add('is-on');
  }

  /* ================= render everything that depends on the bag ================= */
  function renderAll() {
    const c = getCart(), n = count(c), sub = subtotal(c);
    $$('.bag-count').forEach(el => el.textContent = n);
    $$('.wish-count').forEach(el => el.textContent = getSaved().length);
    // drawer
    const list = $('#bagItems');
    if (list) {
      list.innerHTML = c.length ? c.map(l => lineHTML(l, 'item')).join('') :
        `<div class="drawer__empty"><p>Your bag is empty. Every stone in the shop is one of a kind — have a look before they find a home.</p><a class="btn btn--ember" href="${R}shop${H}">Shop the stones ${ARROW}</a></div>`;
      $('#bagSubtotal').textContent = fmt(sub);
      const pr = $('#bagProgress'); pr.hidden = !c.length; setProgress(pr, sub);
      $('#bagCheckout').classList.toggle('is-disabled', !c.length);
    }
    // saved buttons
    const saved = getSaved();
    $$('[data-wish]').forEach(b => { const on = saved.includes(b.dataset.wish); b.setAttribute('aria-pressed', on); b.firstElementChild.textContent = on ? 'Saved ✓' : 'Save to wishlist'; });
    pages[page] && pages[page].render && pages[page].render(c);
  }

  /* ================= global clicks ================= */
  document.addEventListener('click', e => {
    const q = e.target.closest('[data-qty]'), rm = e.target.closest('[data-remove]');
    if (q || rm) {
      const line = e.target.closest('[data-line]'); if (!line) return;
      e.preventDefault();
      if (rm) removeLine(line.dataset.line, line.dataset.option);
      else changeQty(line.dataset.line, line.dataset.option, +q.dataset.qty);
      return;
    }
    const add = e.target.closest('[data-add]');
    if (add) {
      e.preventDefault(); e.stopPropagation();
      const r = addToBag(add.dataset.add);
      const label = add.textContent;
      add.textContent = r.ok ? 'Added ✓' : (r.full ? 'In your bag' : 'Sold');
      setTimeout(() => { add.textContent = label; if (r.ok || r.full) A.open('bag', add); }, r.ok ? 550 : 900);
      return;
    }
    const w = e.target.closest('[data-wish]');
    if (w) { e.preventDefault(); toggleSaved(w.dataset.wish); }
  });
  addEventListener('storage', e => { if (e.key === CART || e.key === SAVED) renderAll(); });

  /* ================= search overlay ================= */
  const sIn = $('#searchInput'), sOut = $('#searchResults');
  function match(p, q) {
    const hay = (p.name + ' ' + p.origin + ' ' + cats[p.category] + ' n°' + p.no + ' ' + p.no).toLowerCase();
    return q.toLowerCase().split(/\s+/).filter(Boolean).every(t => hay.includes(t));
  }
  if (sIn) sIn.addEventListener('input', () => {
    const q = sIn.value.trim();
    if (!q) { sOut.innerHTML = ''; return; }
    const hits = C.products.filter(p => match(p, q)).slice(0, 8);
    sOut.innerHTML = hits.length ? hits.map(p => `<a class="search__hit" href="${R}products/${p.id}${H}"><figure>${pic(p)}</figure><div><b>${esc(p.name)}</b><small>N°${p.no} · ${esc(p.origin)} · ${fmt(p.price)}</small></div></a>`).join('')
      : `<p class="search__none">No stones match “${esc(q)}”. Press Enter to search the whole shop.</p>`;
  });

  /* ================= API helper ================= */
  async function api(path, body) {
    const res = await fetch(API + path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    let data = {}; try { data = await res.json(); } catch (_) {}
    if (!res.ok) { const err = new Error(data.error || 'Something went wrong. Please try again.'); err.data = data; err.status = res.status; throw err; }
    return data;
  }
  const emailOk = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);

  /* ================= newsletter ================= */
  $$('[data-newsletter]').forEach(f => f.addEventListener('submit', async e => {
    e.preventDefault();
    const msg = $('.form-msg', f), btn = $('button', f), email = f.email.value.trim();
    msg.className = 'form-msg';
    if (!emailOk(email)) { msg.textContent = 'Please enter a valid email address.'; msg.classList.add('is-err'); f.email.focus(); return; }
    btn.classList.add('is-loading');
    try { await api('subscribe', { email, company: f.company.value }); msg.textContent = 'Thank you — your first letter arrives next month.'; msg.classList.add('is-ok'); f.reset(); }
    catch (err) { msg.textContent = err.message; msg.classList.add('is-err'); }
    btn.classList.remove('is-loading');
  }));

  /* ================= form validation helper ================= */
  function validate(form, rules) {
    let first = null;
    $$('.field', form).forEach(f => f.classList.remove('is-invalid'));
    $$('.field__err', form).forEach(s => s.textContent = '');
    for (const [name, check] of Object.entries(rules)) {
      const el = form.elements[name]; if (!el) continue;
      const v = el.type === 'checkbox' ? el.checked : el.value.trim();
      const msg = check(v);
      if (msg) {
        const field = el.closest('.field'); field && field.classList.add('is-invalid');
        const err = $('#e-' + name, form) || (field && $('.field__err', field)); if (err) err.textContent = msg;
        el.setAttribute('aria-invalid', 'true'); first = first || el;
      } else el.removeAttribute('aria-invalid');
    }
    if (first) first.focus();
    return !first;
  }
  const need = label => v => v ? '' : `Please enter your ${label}.`;

  /* ================= pages ================= */
  const pages = {};

  /* ---- product ---- */
  const pdp = $('.pdp[data-product]');
  if (pdp) {
    const id = pdp.dataset.product, p = byId[id];
    const main = $('#mainImg'), btn = $('#addBtn'), lab = $('#addLabel'), msg = $('#addMsg'), toast = $('#toast');
    let option = '', toastT;
    $$('.gallery__thumbs button').forEach(t => t.addEventListener('click', () => {
      $$('.gallery__thumbs button').forEach(x => x.classList.toggle('is-active', x === t));
      main.style.opacity = 0;
      setTimeout(() => { main.src = t.dataset.src; main.alt = $('img', t).alt; main.style.objectPosition = t.dataset.pos; main.style.opacity = 1; }, 220);
    }));
    $$('.options .option').forEach(b => b.addEventListener('click', () => {
      $$('.options .option').forEach(x => { x.classList.toggle('is-active', x === b); x.setAttribute('aria-checked', x === b); });
      option = b.dataset.option; msg.textContent = '';
      $('#price').textContent = fmt(p.price + (option ? C.standOption.price : 0));
      pages.product.render(getCart());
    }));
    btn && btn.addEventListener('click', () => {
      if (btn.classList.contains('is-added')) { A.open('bag', btn); return; }
      const r = addToBag(id, option);
      if (!r.ok) { msg.textContent = r.msg; if (r.full) pages.product.render(getCart()); return; }
      msg.textContent = '';
      const l = { id, option, qty: 1 };
      toast.innerHTML = `<span class="label accent">Added to your bag</span>
        <div class="toast__row"><figure>${pic(p)}</figure><div><h3>${esc(p.name)}</h3><span class="label muted" style="font-size:10px">${esc(optLabel(l))} · Qty 1</span><div style="font-family:var(--display);font-size:20px;margin-top:10px">${fmt(unit(l))}</div></div></div>
        <div class="toast__btns"><button class="btn btn--outline" type="button" data-open="bag">View bag</button><a class="btn btn--ember" href="${R}checkout${H}">Checkout</a></div>`;
      toast.classList.add('is-on'); clearTimeout(toastT); toastT = setTimeout(() => toast.classList.remove('is-on'), 5000);
    });
    pages.product = {
      render(c) {
        if (!btn || p.stock < 1) return;
        const full = held(c, id) >= p.stock, here = c.some(l => l.id === id && l.option === option);
        btn.classList.toggle('is-added', full || here && p.stock === 1);
        lab.textContent = btn.classList.contains('is-added') ? 'In your bag — view bag' : 'Add to bag — ' + fmt(p.price + (option ? C.standOption.price : 0));
      }
    };
  }

  /* ---- shop listing: filter, search, sort, synced to the URL ---- */
  if (page === 'shop') {
    const grid = $('#shopGrid'), cards = $$('.card', grid), qIn = $('#shopQ'), sort = $('#shopSort');
    const params = new URLSearchParams(location.search);
    let cat = cats[params.get('category')] ? params.get('category') : 'all';
    qIn.value = params.get('q') || ''; sort.value = ['price-asc', 'price-desc', 'name'].includes(params.get('sort')) ? params.get('sort') : 'featured';
    function apply() {
      const q = qIn.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      $$('.chip').forEach(ch => { const on = ch.dataset.cat === cat; ch.classList.toggle('is-active', on); ch.setAttribute('aria-pressed', on); });
      const key = { featured: c => +c.dataset.order, 'price-asc': c => +c.dataset.price, 'price-desc': c => -c.dataset.price, name: c => c.dataset.name }[sort.value];
      const sorted = cards.slice().sort((a, b) => { const x = key(a), y = key(b); return x < y ? -1 : x > y ? 1 : 0; });
      let n = 0;
      sorted.forEach(c => { const show = (cat === 'all' || c.dataset.cat === cat) && q.every(t => c.dataset.search.includes(t)); c.hidden = !show; n += show; grid.appendChild(c); });
      $('#shopCount').textContent = n + (n === 1 ? ' specimen' : ' specimens') + (cat !== 'all' ? ' in ' + cats[cat] : '') + (q.length ? ` matching “${qIn.value.trim()}”` : '');
      $('#shopEmpty').hidden = n > 0; grid.hidden = n === 0;
      const u = new URLSearchParams();
      if (cat !== 'all') u.set('category', cat); if (qIn.value.trim()) u.set('q', qIn.value.trim()); if (sort.value !== 'featured') u.set('sort', sort.value);
      history.replaceState(null, '', location.pathname + (u.toString() ? '?' + u : ''));
    }
    $$('.chip').forEach(ch => ch.addEventListener('click', () => { cat = ch.dataset.cat; apply(); }));
    let t; qIn.addEventListener('input', () => { clearTimeout(t); t = setTimeout(apply, 120); });
    sort.addEventListener('change', apply);
    $('#shopReset').addEventListener('click', () => { cat = 'all'; qIn.value = ''; sort.value = 'featured'; apply(); });
    apply();
  }

  /* ---- full bag page ---- */
  if (page === 'cart') pages.cart = {
    render(c) {
      const box = $('#cartItems'), sum = $('#cartSummary');
      sum.hidden = !c.length;
      box.innerHTML = c.length ? c.map(l => lineHTML(l, 'cart-line')).join('') :
        `<div class="empty"><h2 class="display">Your bag is empty</h2><p>Every stone in the shop is one of a kind.</p><a class="btn btn--ember" href="${R}shop${H}">Shop the stones ${ARROW}</a></div>`;
      const sub = subtotal(c);
      $('#cartSubtotal').textContent = fmt(sub);
      $('#cartShip').textContent = sub >= C.freeShippingOver ? 'Free (standard)' : 'From ' + fmt(C.shipping.standard.price);
      setProgress($('#cartProgress'), sub);
    }
  };

  /* ---- saved stones ---- */
  if (page === 'wishlist') pages.wishlist = {
    render() {
      const s = getSaved();
      $('#wishGrid').innerHTML = s.map(id => cardHTML(byId[id], `<button class="remove" type="button" data-wish="${id}" style="margin-top:12px"><span>Remove</span></button>`)).join('');
      $$('#wishGrid [data-wish] span').forEach(sp => sp.textContent = 'Remove');
      $('#wishEmpty').hidden = s.length > 0;
    }
  };

  /* ---- checkout ---- */
  if (page === 'checkout') {
    const form = $('#checkoutForm'), place = $('#placeBtn'), placeLabel = $('#placeLabel');
    let promo = sessionStorage.getItem(PROMO) || '', mode = 'demo', lastQuote = null, busy = false;
    const items = () => getCart().map(({ id, option, qty }) => ({ id, option, qty }));
    const shipMethod = () => (form.elements.shipping.value || 'standard');

    function emptyState() {
      $('#checkoutPage').innerHTML = `<div class="empty" style="grid-column:1/-1"><h2 class="display">Your bag is empty</h2><p>Add a stone or two before checking out.</p><a class="btn btn--ember" href="${R}shop${H}">Shop the stones ${ARROW}</a></div>`;
    }
    function localQuote() { // used only if the API can't be reached
      const c = getCart(), sub = subtotal(c), s = C.shipping[shipMethod()];
      const ship = shipMethod() === 'standard' && sub >= C.freeShippingOver ? 0 : s.price;
      return { lines: c.map(l => ({ ...l, name: byId[l.id].name, no: byId[l.id].no, unit: unit(l), total: unit(l) * l.qty })), subtotal: sub, discount: 0, shipping: { price: ship }, total: sub + ship, offline: true };
    }
    function paint(qt) {
      lastQuote = qt;
      $('#coItems').innerHTML = qt.lines.map(l => { const p = byId[l.id]; return `<div class="co-item"><figure>${pic(p, '64px')}</figure><div><h3>${esc(l.name)}</h3><small>N°${l.no} · ${esc(optLabel(l))} · Qty ${l.qty}</small></div><span class="p">${fmt(l.total)}</span></div>`; }).join('');
      $('#tSub').textContent = fmt(qt.subtotal);
      $('#tDiscRow').hidden = !qt.discount; $('#tDisc').textContent = '−' + fmt(qt.discount); $('#tDiscCode').textContent = qt.promo ? '(' + qt.promo + ')' : '';
      $('#tShip').textContent = qt.shipping.price ? fmt(qt.shipping.price) : 'Free';
      $('#tTotal').textContent = fmt(qt.total);
      placeLabel.textContent = (mode === 'stripe' ? 'Continue to payment — ' : 'Place order — ') + fmt(qt.total);
      const freeEl = $('[data-ship-price="standard"]'); if (freeEl) freeEl.textContent = qt.subtotal >= C.freeShippingOver ? 'Free' : fmt(C.shipping.standard.price);
      if (qt.removed && qt.removed.length) $('#formError').textContent = qt.removed.join(' ');
    }
    async function refresh() {
      const it = items(); if (!it.length) return emptyState();
      try {
        const qt = await api('quote', { items: it, shipping: shipMethod(), promo });
        const pm = $('#promoMsg'); pm.className = 'promo-msg';
        if (qt.promoError) { pm.textContent = qt.promoError; pm.classList.add('is-err'); promo = ''; sessionStorage.removeItem(PROMO); }
        else if (qt.promo) pm.textContent = `Code ${qt.promo} applied — ${qt.promoLabel}.`;
        paint(qt);
      } catch (err) { paint(localQuote()); }
    }
    pages.checkout = { render: c => { if (!c.length) emptyState(); else if (!busy) refresh(); } };

    api('config').then(cfg => {
      mode = cfg.payments;
      if (mode !== 'stripe') {
        const n = $('#payNotice'); n.hidden = false;
        n.innerHTML = '<b>Test mode</b> Online payments are not connected yet, so orders placed here are test orders and no money is taken.';
        $('#payText').textContent = 'Payments are not connected yet. Your order will be recorded as a test order — no card is needed.';
      }
      lastQuote && paint(lastQuote);
    }).catch(() => {});

    form.addEventListener('change', e => { if (e.target.name === 'shipping') refresh(); });
    $('#promoForm').addEventListener('submit', e => {
      e.preventDefault(); const v = $('#promoInput').value.trim();
      if (!v) return; promo = v.toUpperCase(); sessionStorage.setItem(PROMO, promo); refresh();
    });
    form.addEventListener('submit', async e => {
      e.preventDefault(); if (busy) return;
      $('#formError').textContent = '';
      const ok = validate(form, {
        email: v => emailOk(v) ? '' : 'Please enter a valid email address.',
        firstName: need('first name'), lastName: need('last name'), address1: need('address'), city: need('city'), postal: need('postal code'),
        terms: v => v ? '' : 'Please accept the terms of sale to continue.'
      });
      if (!ok) return;
      const f = form.elements;
      const customer = Object.fromEntries(['email', 'phone', 'firstName', 'lastName', 'address1', 'address2', 'city', 'region', 'postal', 'country'].map(k => [k, f[k].value.trim()]));
      busy = true; place.classList.add('is-loading'); placeLabel.textContent = 'Placing your order…';
      try {
        const r = await api('checkout', { items: items(), shipping: shipMethod(), promo, customer, notes: f.notes.value.trim(), company: f.company.value });
        if (r.url) { location.href = r.url; return; } // Stripe hosted payment page
        sessionStorage.setItem(LAST, JSON.stringify(r.order));
        sessionStorage.removeItem(PROMO); write(CART, []);
        location.href = R + 'order' + H + '?no=' + encodeURIComponent(r.order.no);
      } catch (err) {
        busy = false; place.classList.remove('is-loading');
        $('#formError').textContent = err.status === 404 || !err.status ? 'We couldn’t reach the checkout service. Please check your connection and try again.' : err.message;
        refresh();
      }
    });
    renderCheckoutPrefill();
    function renderCheckoutPrefill() {
      // a sensible default country from the browser language
      const reg = (navigator.language || '').split('-')[1];
      const sel = form.elements.country; if (reg && [...sel.options].some(o => o.value === reg.toUpperCase())) sel.value = reg.toUpperCase();
      if (promo) $('#promoInput').value = promo;
    }
  }

  /* ---- order confirmation ---- */
  if (page === 'order') {
    const params = new URLSearchParams(location.search);
    const title = $('#orderTitle'), lead = $('#orderLead'), body = $('#orderBody'), label = $('#orderLabel');
    function show(o) {
      label.textContent = 'Order ' + o.no; title.textContent = 'Thank you';
      lead.innerHTML = o.mode === 'demo'
        ? `Your test order is recorded. Payments aren’t connected yet, so <b>no money was taken</b> and nothing will ship.`
        : `Your payment went through and your order is confirmed. A receipt is on its way to <b>${esc(o.email)}</b>.`;
      const items = (o.lines || []).map(l => `<div class="co-item"><figure>${byId[l.id] ? pic(byId[l.id], '64px') : ''}</figure><div><h3>${esc(l.name)}</h3><small>Qty ${l.qty}</small></div><span class="p">${fmt(l.total)}</span></div>`).join('');
      body.innerHTML = `<div class="order-box"><dl><dt>Order</dt><dd>${esc(o.no)}</dd><dt>Email</dt><dd>${esc(o.email || '—')}</dd>
        ${o.shipTo ? `<dt>Ship to</dt><dd>${esc(o.shipTo)}</dd>` : ''}${o.shippingLabel ? `<dt>Delivery</dt><dd>${esc(o.shippingLabel)}</dd>` : ''}</dl>
        <div class="co-items">${items}</div><div class="totals">
        ${o.subtotal != null ? `<div class="row"><span>Subtotal</span><span>${fmt(o.subtotal)}</span></div>` : ''}
        ${o.discount ? `<div class="row"><span>Discount</span><span>−${fmt(o.discount)}</span></div>` : ''}
        ${o.shipping != null ? `<div class="row"><span>Shipping</span><span>${o.shipping ? fmt(o.shipping) : 'Free'}</span></div>` : ''}
        <div class="row row--total"><span>Total</span><b>${fmt(o.total)}</b></div></div></div>`;
    }
    const sid = params.get('session_id'), no = params.get('no');
    if (sid) {
      api('order?session_id=' + encodeURIComponent(sid)).then(o => {
        if (o.paid) { write(CART, []); sessionStorage.removeItem(PROMO); renderAll(); show(o); }
        else { title.textContent = 'Payment pending'; lead.textContent = 'We haven’t received your payment yet. If you were charged, write to us and we’ll sort it out.'; }
      }).catch(() => { title.textContent = 'We couldn’t load your order'; lead.textContent = 'If your payment went through, you’ll get a receipt by email. Questions? Write to us.'; });
    } else {
      let o = null; try { o = JSON.parse(sessionStorage.getItem(LAST)); } catch (_) {}
      if (o && o.no === no) show(o);
      else { title.textContent = 'Order not found'; lead.textContent = 'This confirmation is only shown in the browser that placed the order. Check your email for your receipt, or write to us with your order number.'; }
    }
  }

  /* ---- contact ---- */
  if (page === 'contact') {
    const form = $('#contactForm'), p = new URLSearchParams(location.search);
    if (p.get('topic') && [...form.elements.topic.options].some(o => o.value === p.get('topic'))) form.elements.topic.value = p.get('topic');
    if (p.get('specimen')) form.elements.specimen.value = p.get('specimen').slice(0, 60);
    form.addEventListener('submit', async e => {
      e.preventDefault(); $('#formError').textContent = '';
      const ok = validate(form, {
        name: need('name'), email: v => emailOk(v) ? '' : 'Please enter a valid email address.',
        message: v => v.length >= 10 ? '' : 'Please write a little more (at least 10 characters).'
      });
      if (!ok) return;
      const btn = $('#contactBtn'), f = form.elements; btn.classList.add('is-loading');
      try {
        await api('contact', { name: f.name.value.trim(), email: f.email.value.trim(), topic: f.topic.value, specimen: f.specimen.value.trim(), message: f.message.value.trim(), company: f.company.value });
        $('#doneEmail').textContent = f.email.value.trim(); form.hidden = true; $('#contactDone').hidden = false;
        $('#contactDone').scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch (err) { $('#formError').textContent = err.message; }
      btn.classList.remove('is-loading');
    });
  }

  renderAll();
})();
