import express from 'express';
import Stripe from 'stripe';
import { getDB } from '../config/db.js';
import { getAllowedOrigins } from '../config/env.js';
import { verifyToken } from '../middlewares/verifyToken.js';
import { verifyStudentOrTutor } from '../middlewares/roles.js';

const router = express.Router();

// Stripe-এ amount cent-এ লাগে: $15 = 1500, $10 = 1000
const PLANS = {
  tutor: { planName: 'Pro Tutor Plan', amountCents: 1500 },
  student: { planName: 'Pro Student Plan', amountCents: 1000 },
};

let stripeClient;
function getStripe() {
  if (!stripeClient) {
    // Bounded network timeouts keep checkout/verify from hanging a serverless call.
    stripeClient = new Stripe(process.env.STRIPE_SECRET_KEY, {
      timeout: 15000,
      maxNetworkRetries: 2,
    });
  }
  return stripeClient;
}

// Pro plan-এর Checkout session তৈরি
router.post('/checkout', verifyToken, verifyStudentOrTutor, async (req, res) => {
  const user = req.currentUser;
  if (user.plan === 'pro') {
    return res.status(400).json({ error: 'You are already on the Pro plan' });
  }

  const plan = PLANS[user.role];
  const session = await getStripe().checkout.sessions.create({
    mode: 'subscription',
    customer_email: user.email,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: 'usd',
          unit_amount: plan.amountCents,
          recurring: { interval: 'month' },
          product_data: { name: plan.planName },
        },
      },
    ],
    metadata: {
      userEmail: user.email,
      userName: user.name || user.email,
      userRole: user.role,
      planName: plan.planName,
    },
    success_url: `${getAllowedOrigins()[0]}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${getAllowedOrigins()[0]}/payment/cancel`,
  });

  res.json({ url: session.url });
});

// Success page থেকে session যাচাই (webhook না চললেও কাজ করবে)
router.post('/verify', verifyToken, verifyStudentOrTutor, async (req, res) => {
  const { sessionId } = req.body;
  if (!sessionId) return res.status(400).json({ error: 'sessionId is required' });

  const session = await getStripe().checkout.sessions.retrieve(sessionId);
  if (session.metadata?.userEmail !== req.user.email) {
    return res.status(403).json({ error: 'This payment does not belong to you' });
  }

  const done = await fulfillCheckout(session);
  res.json({ paid: done });
});

// Stripe webhook: index.js-এ express.raw() দিয়ে mount হবে
export async function stripeWebhook(req, res) {
  let event;
  try {
    event = getStripe().webhooks.constructEvent(
      req.body,
      req.headers['stripe-signature'],
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (error) {
    return res.status(400).send(`Webhook signature error: ${error.message}`);
  }

  if (event.type === 'checkout.session.completed') {
    await fulfillCheckout(event.data.object);
  }

  res.json({ received: true });
}

// payment record তৈরি ও user-কে pro করা (একই session দুইবার হবে না)
async function fulfillCheckout(session) {
  if (session.payment_status !== 'paid') return false;

  const { userEmail, userName, userRole, planName } = session.metadata || {};
  if (!userEmail) return false;

  const db = getDB();
  const result = await db.collection('payments').updateOne(
    { stripeSessionId: session.id },
    {
      $setOnInsert: {
        userEmail,
        userName,
        userRole,
        planName,
        amount: session.amount_total / 100,
        currency: session.currency,
        transactionId: session.subscription || session.payment_intent || session.id,
        stripeSessionId: session.id,
        paymentStatus: 'paid',
        paidAt: new Date(),
      },
    },
    { upsert: true }
  );

  if (result.upsertedCount > 0) {
    await db.collection('users').updateOne(
      { email: userEmail },
      { $set: { plan: 'pro', updatedAt: new Date() } }
    );
  }

  return true;
}

export default router;