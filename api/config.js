import { handler, stripeEnabled } from './_lib/shop.js';

// Tells the checkout page whether real payments are switched on.
export default handler(['GET'], () => ({ payments: stripeEnabled() ? 'stripe' : 'demo' }));
