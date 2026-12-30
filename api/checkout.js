import { handler, quote, validateCustomer, orderNumber, siteOrigin, stripeEnabled, stripe, ensureCoupon, sendEmail, clean, HttpError } from './_lib/shop.js';

// Places an order.
// - With STRIPE_SECRET_KEY set: creates a Stripe Checkout session and returns its URL.
// - Without it: records a test order (no payment) and returns it, so the full flow works before payments are connected.
export default handler(['POST'], async ({ req, body }) => {
  if (clean(body.company)) throw new HttpError(400, 'Invalid request.'); // honeypot field, filled only by bots
  const q = quote(body);
  if (q.removed.length) throw new HttpError(409, q.removed.join(' '), { removed: q.removed });
  const c = validateCustomer(body.customer);
  const notes = clean(body.notes, 500);
  const no = orderNumber();
  const name = `${c.firstName} ${c.lastName}`;
  const shipTo = [c.address1, c.address2, `${c.city}${c.region ? ', ' + c.region : ''} ${c.postal}`, c.country].filter(Boolean).join(', ');

  if (stripeEnabled()) {
    const origin = siteOrigin(req);
    const coupon = q.promo ? await ensureCoupon(q.promo) : null;
    const session = await stripe('checkout/sessions', {
      mode: 'payment',
      customer_email: c.email,
      client_reference_id: no,
      success_url: `${origin}/order?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/checkout`,
      line_items: q.lines.map(l => ({
        quantity: l.qty,
        price_data: {
          currency: q.currency, unit_amount: l.unit * 100,
          product_data: { name: `${l.name} — N°${l.no}`, description: l.option === 'stand' ? 'With walnut stand' : undefined, metadata: { id: l.id } },
        },
      })),
      shipping_options: [{ shipping_rate_data: { type: 'fixed_amount', display_name: `${q.shipping.label} (${q.shipping.eta})`, fixed_amount: { amount: q.shipping.price * 100, currency: q.currency } } }],
      discounts: coupon ? [{ coupon }] : undefined,
      payment_intent_data: {
        metadata: { order_no: no },
        shipping: { name, phone: c.phone || undefined, address: { line1: c.address1, line2: c.address2 || undefined, city: c.city, state: c.region || undefined, postal_code: c.postal, country: c.country } },
      },
      metadata: { order_no: no, ship_to: shipTo.slice(0, 450), shipping: q.shipping.method, notes: notes.slice(0, 450) || undefined },
    });
    return { url: session.url };
  }

  const order = {
    mode: 'demo', no, createdAt: new Date().toISOString(), email: c.email, name, shipTo,
    shippingLabel: `${q.shipping.label} (${q.shipping.eta})`,
    lines: q.lines, subtotal: q.subtotal, discount: q.discount, promo: q.promo, shipping: q.shipping.price, total: q.total,
  };
  console.log('[test order]', JSON.stringify({ ...order, phone: c.phone, notes }));
  if (process.env.ORDER_NOTIFY_EMAIL) {
    await sendEmail({
      to: process.env.ORDER_NOTIFY_EMAIL, replyTo: c.email, subject: `Test order ${no} — $${q.total}`,
      text: `${name} <${c.email}>\nShip to: ${shipTo}\n\n${q.lines.map(l => `${l.qty} × ${l.name} N°${l.no}${l.option ? ' + stand' : ''} — $${l.total}`).join('\n')}\n\nTotal: $${q.total}\nNotes: ${notes || '—'}`,
    }).catch(() => {});
  }
  return { order };
});
