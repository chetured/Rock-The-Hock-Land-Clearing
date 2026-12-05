# Stripe integration TODO

Pay page: https://www.rthllc.com/pay/ (customers register, enter their job number, then pay).
Checkout now uses Stripe's **embedded payment form** (Checkout Studio, `ui_mode: "form"`),
shown right on the pay page instead of sending the customer to a Stripe page.

## Values to Replace

None. The Checkout Session call already uses real values:

**Files:**
- [netlify/functions/pay.mts](netlify/functions/pay.mts)

| Field | Current Value | Notes |
|-------|--------------|-------|
| mode | payment | One-time job payments (deposit or balance). |
| return_url | https://www.rthllc.com/pay/?paid=1&session_id={CHECKOUT_SESSION_ID} | Reused from the old hosted `success_url`. The pay page reads the session and shows "Payment received". |
| line_items | `price_data` built from the job (amount, job number, quote number) | Job amounts vary, so no Stripe Price IDs are needed. An optional card fee line is added only if `CARD_FEE_PERCENT` is set. |

## Configured Parameters

These come from Checkout Studio and are set exactly as configured.

**Files:**
- [netlify/functions/pay.mts](netlify/functions/pay.mts) (Checkout Session, sent with API version `2026-03-25.dahlia` from [netlify/lib/stripe.mts](netlify/lib/stripe.mts))
- [src/components/PayPage.tsx](src/components/PayPage.tsx) (Stripe.js `dahlia`, appearance, form mount)

| Parameter | Value |
|-----------|-------|
| ui_mode | form |
| billing_address_collection | auto |
| phone_number_collection | `{ enabled: false }` |
| automatic_tax | `{ enabled: false }` |
| submit_type | auto |
| integration_identifier | custom_embedded_web_0001 |
| payment_method_collection | always (not sent: Stripe only accepts it for subscriptions) |

Removed from the session call when the embedded form is on: `success_url` and `cancel_url`
(they belong to the hosted page). Kept: `customer_email`, `client_reference_id`, `metadata`,
`payment_intent_data` (statement suffix ROCK THE HOCK, description, metadata) and
`payment_method_types` (only when a card fee is charged).

## Setup

1. **Add `STRIPE_PUBLISHABLE_KEY` in Netlify** (Project configuration > Environment variables).
   Value: the `pk_test_...` key from https://dashboard.stripe.com/test/apikeys, then the
   `pk_live_...` key at the same time you switch `STRIPE_SECRET_KEY` to live. The publishable
   key must be from the same mode (test or live) as the secret key.
   - Until it is set, the pay page keeps using Stripe's hosted checkout page, so nothing breaks.
   - The key is sent to the browser by `/api/pay` with each checkout, so it is not a `VITE_`
     build variable and no rebuild is needed to switch test/live (a redeploy is still needed
     for any env var change).
2. Already set: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `PAY_ADMIN_KEY`, `PAY_ALERT_TO`,
   `RESEND_API_KEY`. Optional: `CARD_FEE_PERCENT` (off).
3. Webhook `https://www.rthllc.com/api/stripe-webhook` listens to
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `invoice.paid`,
   `charge.refunded` (both test and live destinations). The embedded form fires the same
   `checkout.session.completed` event, so job tracking works unchanged.
4. No npm packages were added. Stripe.js is loaded from `https://js.stripe.com/dahlia/stripe.js`
   only on the pay page, as Stripe requires (never bundled).

## How it works

1. Customer registers and looks up their job on `/pay/`.
2. "Pay securely with Stripe" calls `POST /api/pay?op=checkout`, which creates a Checkout
   Session (`ui_mode: "form"`) and returns `{ client_secret, publishable_key }`.
3. The page loads Stripe.js, runs `stripe.initCheckoutFormSdk({ clientSecret, appearance })`,
   mounts `createForm({ layout: 'expanded' })` in `#checkout-form`, and confirms on the form's
   `confirm` event.
4. Stripe sends the customer to the `return_url`; the page shows "Payment received".
5. The webhook records the payment on the job and emails the PAID alert.

## Testing

In test mode use card `4242 4242 4242 4242`, any future date, any CVC, any ZIP.
Declined card: `4000 0000 0000 0002`. 3-D Secure: `4000 0027 6000 3184`.
After a test payment, reset the job in `/pay/admin/` before going live.

## Next steps

- Go live: paste `sk_live`, live `whsec` and `pk_live` into Netlify, redeploy, run one small real payment.
- Optional: match the form colors to the site (change `APPEARANCE` in PayPage.tsx).

## Resources

- https://support.stripe.com
- https://docs.stripe.com/mcp
