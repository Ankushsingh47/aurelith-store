import { handler, quote } from './_lib/shop.js';

// Live order totals for the checkout page (prices, discount code, shipping).
export default handler(['POST'], ({ body }) => quote(body));
