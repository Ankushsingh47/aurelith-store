// Shared server logic for the Vercel functions in /api.
// Files and folders starting with "_" are not deployed as endpoints.
import CATALOG from './catalog.js';

export const byId = Object.fromEntries(CATALOG.products.map(p => [p.id, p]));

// Discount codes are checked only on the server. Add or change them here.
export const PROMOS = {
  EARTH10: { percent: 10, label: '10% off your order' },
};

export class HttpError extends Error {
  constructor(status, message, extra = {}) { super(message); this.status = status; this.extra = extra; }
}

export function send(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

// Wraps a handler: method check, JSON body parsing and uniform errors.
export function handler(methods, fn) {
  return async (req, res) => {
    try {
      if (!methods.includes(req.method)) { res.setHeader('Allow', methods.join(', ')); throw new HttpError(405, 'Method not allowed.'); }
      const url = new URL(req.url, 'http://local');
      const query = Object.fromEntries(url.searchParams);
      const body = req.method === 'POST' ? await readJson(req) : {};
      const out = await fn({ req, res, body, query });
      if (!res.writableEnded) send(res, 200, out);
    } catch (err) {
      if (!(err instanceof HttpError)) console.error(err);
      const status = err instanceof HttpError ? err.status : 500;
      send(res, status, { error: err instanceof HttpError ? err.message : 'Something went wrong on our side. Please try again.', ...(err.extra || {}) });
    }
  };
}

async function readJson(req) {
  if (req.body !== undefined && req.body !== null && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  let raw = typeof req.body === 'string' ? req.body : Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
  if (!raw && req.readable !== false) {
    const chunks = []; let size = 0;
    for await (const c of req) { size += c.length; if (size > 100_000) throw new HttpError(413, 'Request too large.'); chunks.push(c); }
    raw = Buffer.concat(chunks).toString('utf8');
  }
  if (!raw) return {};
  try { const v = JSON.parse(raw); return v && typeof v === 'object' ? v : {}; } catch { throw new HttpError(400, 'Invalid request.'); }
}

const str = (v, max = 200) => (typeof v === 'string' ? v : v == null ? '' : String(v)).trim().slice(0, max);
export const clean = str;
export const isEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) && v.length <= 200;

// Prices, stock, discount and shipping are always recomputed here from the catalog.
// Whatever the browser sends is treated as a request, never as the price.
export function quote({ items, shipping, promo }) {
  if (!Array.isArray(items) || items.length === 0) throw new HttpError(400, 'Your bag is empty.');
  if (items.length > 50) throw new HttpError(400, 'Too many items.');
  const lines = [], removed = [], held = {};
  for (const it of items) {
    const p = byId[it && it.id];
    if (!p) { removed.push('A stone in your bag is no longer available and was removed.'); continue; }
    const option = it.option === 'stand' && p.stand ? 'stand' : '';
    let qty = Math.floor(Number(it.qty)); if (!Number.isFinite(qty) || qty < 1) qty = 1;
    const left = p.stock - (held[p.id] || 0);
    if (left < 1) { removed.push(`${p.name} is sold out and was removed from your order.`); continue; }
    if (qty > left) { qty = left; removed.push(`Only ${p.stock} of ${p.name} available — quantity updated.`); }
    held[p.id] = (held[p.id] || 0) + qty;
    const unit = p.price + (option ? CATALOG.standOption.price : 0);
    lines.push({ id: p.id, no: p.no, name: p.name, option, qty, unit, total: unit * qty });
  }
  if (!lines.length) throw new HttpError(409, removed[0] || 'Your bag is empty.', { removed });
  const subtotal = lines.reduce((s, l) => s + l.total, 0);
  const code = str(promo, 40).toUpperCase();
  let discount = 0, promoError = '', applied = null, promoLabel = '';
  if (code) {
    if (PROMOS[code]) { applied = code; promoLabel = PROMOS[code].label; discount = Math.round(subtotal * PROMOS[code].percent / 100); }
    else promoError = 'That code isn’t valid.';
  }
  const method = shipping === 'express' ? 'express' : 'standard';
  const rate = CATALOG.shipping[method];
  const shipPrice = method === 'standard' && subtotal >= CATALOG.freeShippingOver ? 0 : rate.price;
  return {
    lines, subtotal, discount, promo: applied, promoLabel, promoError, removed,
    shipping: { method, label: rate.label, eta: rate.eta, price: shipPrice },
    total: subtotal - discount + shipPrice, currency: CATALOG.currency,
  };
}

const COUNTRIES = new Set(['US', 'CA', 'GB', 'IE', 'FR', 'DE', 'NL', 'ES', 'PT', 'IT', 'SE', 'DK', 'AU', 'NZ', 'JP', 'SG', 'IN', 'AE']);

export function validateCustomer(c = {}) {
  const v = {
    email: str(c.email, 200), phone: str(c.phone, 40), firstName: str(c.firstName, 80), lastName: str(c.lastName, 80),
    address1: str(c.address1, 200), address2: str(c.address2, 200), city: str(c.city, 100), region: str(c.region, 100),
    postal: str(c.postal, 20), country: str(c.country, 2).toUpperCase(),
  };
  const errors = {};
  if (!isEmail(v.email)) errors.email = 'Please enter a valid email address.';
  for (const k of ['firstName', 'lastName', 'address1', 'city', 'postal']) if (!v[k]) errors[k] = 'This field is required.';
  if (!COUNTRIES.has(v.country)) errors.country = 'We don’t ship to that country yet.';
  if (Object.keys(errors).length) throw new HttpError(422, 'Please check the highlighted fields.', { fields: errors });
  return v;
}

export function orderNumber() {
  const t = Date.now().toString(36).toUpperCase().slice(-5);
  const r = Math.random().toString(36).slice(2, 5).toUpperCase();
  return `AU-${t}${r}`;
}

export function siteOrigin(req) {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/$/, '');
  const proto = (req.headers['x-forwarded-proto'] || 'https').split(',')[0];
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  return `${proto}://${host}`;
}

// Optional email through Resend (https://resend.com). Without RESEND_API_KEY it only logs.
export async function sendEmail({ to, subject, text, replyTo }) {
  const key = process.env.RESEND_API_KEY, from = process.env.EMAIL_FROM;
  if (!key || !from || !to) { console.log('[email not configured]', JSON.stringify({ to, subject, text })); return false; }
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject, text, ...(replyTo ? { reply_to: replyTo } : {}) }),
  });
  if (!r.ok) { console.error('Resend error', r.status, await r.text()); throw new HttpError(502, 'We couldn’t send that just now. Please try again, or email us directly.'); }
  return true;
}

// ---------- Stripe (REST, no SDK needed) ----------
export const stripeEnabled = () => Boolean(process.env.STRIPE_SECRET_KEY);

function formEncode(obj, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null || v === '') continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') formEncode(v, key, out); else out.append(key, String(v));
  }
  return out;
}
export { formEncode };

export async function stripe(path, params, method = params ? 'POST' : 'GET') {
  const r = await fetch('https://api.stripe.com/v1/' + path, {
    method,
    headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`, ...(params ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) },
    body: params ? formEncode(params).toString() : undefined,
  });
  const data = await r.json();
  if (!r.ok) { const err = new HttpError(r.status === 404 ? 404 : 502, r.status === 404 ? 'Not found.' : 'The payment service returned an error. Please try again.'); err.stripe = data; if (r.status !== 404) console.error('Stripe error', JSON.stringify(data)); throw err; }
  return data;
}

export async function ensureCoupon(code) {
  const id = 'aurelith-' + code.toLowerCase();
  try { return (await stripe('coupons/' + id)).id; }
  catch (e) { if (e.status !== 404) throw e; }
  return (await stripe('coupons', { id, name: code, percent_off: PROMOS[code].percent, duration: 'once' })).id;
}
