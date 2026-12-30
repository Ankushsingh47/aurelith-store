import { handler, stripeEnabled, stripe, HttpError } from './_lib/shop.js';

// Looks up a paid Stripe Checkout session for the confirmation page.
export default handler(['GET'], async ({ query }) => {
  const id = String(query.session_id || '');
  if (!stripeEnabled() || !/^cs_(test|live)_[A-Za-z0-9]+$/.test(id)) throw new HttpError(404, 'Order not found.');
  const s = await stripe(`checkout/sessions/${id}?expand[]=line_items&expand[]=line_items.data.price.product`);
  const ship = s.shipping_details || (s.collected_information && s.collected_information.shipping_details);
  const a = ship && ship.address;
  return {
    mode: 'stripe',
    paid: s.payment_status === 'paid' || s.payment_status === 'no_payment_required',
    no: (s.metadata && s.metadata.order_no) || s.client_reference_id,
    email: s.customer_details ? s.customer_details.email : s.customer_email,
    shipTo: (s.metadata && s.metadata.ship_to) || (a ? [a.line1, a.line2, a.city, a.postal_code, a.country].filter(Boolean).join(', ') : ''),
    lines: (s.line_items ? s.line_items.data : []).map(l => ({ id: l.price && l.price.product && l.price.product.metadata ? l.price.product.metadata.id || '' : '', name: l.description, qty: l.quantity, total: l.amount_total / 100 })),
    subtotal: s.amount_subtotal / 100,
    discount: s.total_details ? s.total_details.amount_discount / 100 : 0,
    shipping: s.total_details ? s.total_details.amount_shipping / 100 : null,
    total: s.amount_total / 100,
  };
});
