// Tiny Stripe REST helper (no SDK): form-encoded requests with the secret key
// from STRIPE_SECRET_KEY.

// Stripe takes form-encoded bodies with bracketed keys.
export function form(obj: Record<string, unknown>, prefix = '', out = new URLSearchParams()): URLSearchParams {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') form(v as Record<string, unknown>, key, out);
    else out.append(key, String(v));
  }
  return out;
}

export async function stripe(
  path: string,
  method: 'GET' | 'POST',
  body?: Record<string, unknown>,
  idempotencyKey?: string,
  version?: string,
) {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error('STRIPE_SECRET_KEY is not set');
  const headers: Record<string, string> = {
    authorization: `Bearer ${key}`,
    'content-type': 'application/x-www-form-urlencoded',
  };
  if (idempotencyKey) headers['idempotency-key'] = idempotencyKey;
  if (version) headers['stripe-version'] = version;
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers,
    body: body ? form(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Stripe ${res.status}: ${data?.error?.message ?? 'error'}`);
  return data;
}

// The embedded payment form (Checkout ui_mode "form") needs the Dahlia API or later.
export const FORM_API_VERSION = '2026-03-25.dahlia';

export const cents = (dollars: number) => Math.round(dollars * 100);

// Shown after the account's own name on card statements, e.g. "RBRCABINS* ROCK THE HOCK".
export const STATEMENT_SUFFIX = 'ROCK THE HOCK';
