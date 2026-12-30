import { handler, clean, isEmail, sendEmail, HttpError } from './_lib/shop.js';

// Newsletter sign-up. Adds the address to a Resend audience when RESEND_AUDIENCE_ID is set,
// otherwise emails it to CONTACT_TO_EMAIL (or logs it).
export default handler(['POST'], async ({ body }) => {
  if (clean(body.company)) return { ok: true };
  const email = clean(body.email, 200).toLowerCase();
  if (!isEmail(email)) throw new HttpError(422, 'Please enter a valid email address.');
  const key = process.env.RESEND_API_KEY, audience = process.env.RESEND_AUDIENCE_ID;
  if (key && audience) {
    const r = await fetch(`https://api.resend.com/audiences/${audience}/contacts`, {
      method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, unsubscribed: false }),
    });
    if (!r.ok && r.status !== 409) { console.error('Resend audience error', r.status, await r.text()); throw new HttpError(502, 'We couldn’t sign you up just now. Please try again.'); }
  } else {
    await sendEmail({ to: process.env.CONTACT_TO_EMAIL, subject: '[Aurelith] New newsletter subscriber', text: email });
  }
  return { ok: true };
});
