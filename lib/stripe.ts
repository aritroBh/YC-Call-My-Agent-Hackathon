import { env } from "@/lib/env";

export function getStripe() {
  if (!env.STRIPE_SECRET_KEY) return null;
  const { default: Stripe } = require("stripe");
  return new Stripe(env.STRIPE_SECRET_KEY, {
    apiVersion: "2026-04-22.dahlia",
  });
}

export type StripeCheckoutResult = {
  sessionId: string;
  url: string | null;
};

export async function createRetainerCheckoutSession(
  caseId: string,
  amountCents: number,
  attorneyEmail: string
): Promise<StripeCheckoutResult> {
  const stripe = getStripe();
  if (!stripe) throw new Error("Stripe not configured (STRIPE_SECRET_KEY missing)");

  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    line_items: [
      {
        price_data: {
          currency: "usd",
          product_data: {
            name: "ClaimRunner Retainer Fee",
            description: `Case retainer for claim processing and agent dispatch`,
          },
          unit_amount: amountCents,
        },
        quantity: 1,
      },
    ],
    metadata: {
      caseId,
      purpose: "retainer",
    },
    success_url: `${env.APP_BASE_URL}/cases/${caseId}?payment=success`,
    cancel_url: `${env.APP_BASE_URL}/cases/${caseId}?payment=cancelled`,
    customer_email: attorneyEmail,
  });

  return {
    sessionId: session.id,
    url: session.url,
  };
}

export async function constructStripeWebhookEvent(
  payload: string,
  signature: string
): Promise<{ type: string; caseId: string }> {
  const stripe = getStripe();
  if (!stripe) throw new Error("Stripe not configured");

  const event = stripe.webhooks.constructEvent(
    payload,
    signature,
    env.STRIPE_WEBHOOK_SECRET!
  );

  const caseId = event.data.object?.metadata?.caseId;
  if (!caseId) throw new Error("No caseId in Stripe event metadata");

  return { type: event.type, caseId };
}
