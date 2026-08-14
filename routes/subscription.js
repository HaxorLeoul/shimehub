const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const PLANS = require('../plans');
const chapa = require('../chapa');
const { requireAuth } = require('../middleware');

const router = express.Router();

router.get('/plans', (req, res) => {
  res.json({ plans: Object.values(PLANS) });
});

// Kick off a Chapa checkout for the logged-in user
router.post('/initialize', requireAuth, async (req, res) => {
  const { planKey } = req.body || {};
  const plan = PLANS[planKey];
  if (!plan) return res.status(400).json({ error: 'Unknown plan selected.' });

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.session.userId);
  if (!user) return res.status(404).json({ error: 'User not found.' });

  const tx_ref = `shimehub-${user.id}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const origin = `${req.protocol}://${req.get('host')}`;
  const [first_name, ...rest] = (user.full_name || user.email).split(' ');

  try {
    const result = await chapa.initializeTransaction({
      amount: plan.amount,
      currency: 'ETB',
      email: user.email,
      first_name: first_name || 'Shimehub',
      last_name: rest.join(' ') || 'Couple',
      tx_ref,
      callback_url: `${origin}/api/subscription/webhook`,
      return_url: `${origin}/payment-return.html?tx_ref=${tx_ref}`,
      title: 'Shimehub',
      description: `${plan.name} plan (${plan.amount} ETB)`,
    });

    if (result.status !== 'success' || !result.data || !result.data.checkout_url) {
      return res.status(502).json({ error: 'Chapa did not return a checkout link. Please try again.' });
    }

    db.prepare(
      `INSERT INTO payments (user_id, tx_ref, plan, amount, status) VALUES (?, ?, ?, ?, 'pending')`
    ).run(user.id, tx_ref, plan.key, plan.amount);

    res.json({ checkoutUrl: result.data.checkout_url, tx_ref });
  } catch (err) {
    if (err.code === 'NO_CHAPA_KEY') {
      return res.status(503).json({ error: err.message });
    }
    const chapaMsg = err.response && err.response.data && err.response.data.message;
    res.status(502).json({ error: chapaMsg || 'Could not start the Chapa checkout. Please try again shortly.' });
  }
});

async function finalizeIfSuccessful(tx_ref) {
  const payment = db.prepare('SELECT * FROM payments WHERE tx_ref = ?').get(tx_ref);
  if (!payment) return { ok: false, error: 'Unknown transaction.' };
  if (payment.status === 'success') return { ok: true, alreadyProcessed: true, payment };

  const verified = await chapa.verifyTransaction(tx_ref);
  const chapaStatus = verified && verified.data && verified.data.status;

  if (verified.status === 'success' && chapaStatus === 'success') {
    const plan = PLANS[payment.plan];
    const expires = new Date();
    expires.setFullYear(expires.getFullYear() + 1);

    db.prepare(`UPDATE payments SET status = 'success', verified_at = datetime('now') WHERE tx_ref = ?`).run(tx_ref);
    db.prepare(
      `UPDATE users SET plan = ?, plan_status = 'active', plan_expires_at = ? WHERE id = ?`
    ).run(plan.key, expires.toISOString(), payment.user_id);

    return { ok: true, payment };
  }

  db.prepare(`UPDATE payments SET status = 'failed' WHERE tx_ref = ?`).run(tx_ref);
  return { ok: false, error: 'Payment was not successful.' };
}

// Chapa calls this server-to-server after payment (configure as the callback_url in Chapa dashboard too)
router.post('/webhook', async (req, res) => {
  try {
    const tx_ref = (req.body && (req.body.tx_ref || req.body.reference)) || req.query.tx_ref;
    if (!tx_ref) return res.status(400).json({ error: 'Missing tx_ref.' });
    await finalizeIfSuccessful(tx_ref);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Webhook processing failed.' });
  }
});

// The browser hits this on return from Chapa's checkout to confirm status immediately
router.get('/verify/:tx_ref', requireAuth, async (req, res) => {
  try {
    const result = await finalizeIfSuccessful(req.params.tx_ref);
    if (!result.ok) return res.status(402).json({ error: result.error || 'Payment not confirmed yet.' });
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.session.userId);
    res.json({
      ok: true,
      plan: user.plan,
      planStatus: user.plan_status,
      planExpiresAt: user.plan_expires_at,
    });
  } catch (err) {
    if (err.code === 'NO_CHAPA_KEY') return res.status(503).json({ error: err.message });
    res.status(502).json({ error: 'Could not verify payment with Chapa yet. Please refresh in a moment.' });
  }
});

module.exports = router;
