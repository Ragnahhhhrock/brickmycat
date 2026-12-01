// Minimal Stripe client for Cloudflare Workers (no SDK). Secrets, set in the Pages project:
//   STRIPE_SECRET_KEY       sk_live_... (or sk_test_... while testing)
//   STRIPE_WEBHOOK_SECRET   whsec_...   (Stripe Dashboard -> Developers -> Webhooks -> endpoint /api/stripe/webhook,
//                                        events: checkout.session.completed, checkout.session.async_payment_succeeded)
import { HttpError } from './db.js';

export const stripeReady = (env) => !!env.STRIPE_SECRET_KEY;

export async function stripe(env, path, form) {
  if (!env.STRIPE_SECRET_KEY) throw new HttpError(503, 'Payments are not switched on yet. Email contact@brickmycat.com and we’ll unlock your plans.');
  const init = { headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}` } };
  if (form) { init.method = 'POST'; init.body = new URLSearchParams(form); init.headers['Content-Type'] = 'application/x-www-form-urlencoded'; }
  const r = await fetch('https://api.stripe.com/v1/' + path, init);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { console.error('stripe error', r.status, JSON.stringify(j.error || j)); throw new HttpError(502, 'The payment provider could not start checkout. Please try again.'); }
  return j;
}

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// Verifies the Stripe-Signature header: "t=<unix>,v1=<hmac sha256 hex of `${t}.${rawBody}`>[,v1=...]".
export async function verifyWebhook(rawBody, header, secret, toleranceSeconds = 300, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (!secret) throw new HttpError(503, 'STRIPE_WEBHOOK_SECRET is not set in the Pages project settings.');
  const parts = String(header || '').split(',').map((s) => s.trim().split('='));
  const t = (parts.find((p) => p[0] === 't') || [])[1];
  const sigs = parts.filter((p) => p[0] === 'v1').map((p) => p[1]);
  if (!t || !sigs.length) throw new HttpError(400, 'Bad signature header');
  if (Math.abs(nowSeconds - Number(t)) > toleranceSeconds) throw new HttpError(400, 'Signature too old');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const expected = hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${rawBody}`)));
  if (!sigs.some((s) => safeEqual(s, expected))) throw new HttpError(400, 'Bad signature');
}
