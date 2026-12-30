import { handler, clean, isEmail, sendEmail, HttpError } from './_lib/shop.js';

const TOPICS = { general: 'General question', order: 'An existing order', viewing: 'Live video viewing', specimen: 'A specific specimen', wholesale: 'Trade & wholesale' };

// Contact form. Emails CONTACT_TO_EMAIL through Resend when configured; otherwise logs the message.
export default handler(['POST'], async ({ body }) => {
  if (clean(body.company)) return { ok: true }; // honeypot: quietly drop bot submissions
  const name = clean(body.name, 100), email = clean(body.email, 200), message = clean(body.message, 3000);
  const topic = TOPICS[body.topic] ? body.topic : 'general', specimen = clean(body.specimen, 60);
  const fields = {};
  if (!name) fields.name = 'Please enter your name.';
  if (!isEmail(email)) fields.email = 'Please enter a valid email address.';
  if (message.length < 10) fields.message = 'Please write a little more.';
  if (Object.keys(fields).length) throw new HttpError(422, 'Please check the highlighted fields.', { fields });
  await sendEmail({
    to: process.env.CONTACT_TO_EMAIL, replyTo: email,
    subject: `[Aurelith] ${TOPICS[topic]}${specimen ? ' — ' + specimen : ''} — ${name}`,
    text: `From: ${name} <${email}>\nTopic: ${TOPICS[topic]}\nSpecimen / order: ${specimen || '—'}\n\n${message}`,
  });
  return { ok: true };
});
