const express = require('express');
const db = require('../db');
const chapa = require('../chapa');
const { requireAdmin } = require('../middleware');

const router = express.Router();

router.get('/settings', requireAdmin, (req, res) => {
  const key = chapa.getSecretKey();
  res.json({
    chapaSecretKeySet: Boolean(key),
    chapaSecretKeyPreview: key ? `${key.slice(0, 7)}${'*'.repeat(Math.max(0, key.length - 11))}${key.slice(-4)}` : null,
  });
});

router.post('/settings/chapa-key', requireAdmin, (req, res) => {
  const { secretKey } = req.body || {};
  if (!secretKey || !secretKey.trim()) {
    return res.status(400).json({ error: 'A Chapa secret key is required.' });
  }
  chapa.setSecretKey(secretKey.trim());
  res.json({ ok: true });
});

router.get('/stats', requireAdmin, (req, res) => {
  const totalUsers = db.prepare("SELECT COUNT(*) c FROM users WHERE role = 'owner'").get().c;
  const activeSubs = db.prepare("SELECT COUNT(*) c FROM users WHERE plan_status = 'active' AND role = 'owner'").get().c;
  const revenue = db.prepare("SELECT COALESCE(SUM(amount),0) s FROM payments WHERE status = 'success'").get().s;
  const totalRsvps = db.prepare('SELECT COUNT(*) c FROM rsvps').get().c;
  res.json({ totalUsers, activeSubs, revenue, totalRsvps });
});

router.get('/users', requireAdmin, (req, res) => {
  const rows = db
    .prepare(
      `SELECT id, email, full_name, site_slug, plan, plan_status, plan_expires_at, created_at
       FROM users WHERE role = 'owner' ORDER BY created_at DESC`
    )
    .all();
  res.json({ users: rows });
});

router.get('/payments', requireAdmin, (req, res) => {
  const rows = db
    .prepare(
      `SELECT p.*, u.email FROM payments p JOIN users u ON u.id = p.user_id ORDER BY p.created_at DESC LIMIT 200`
    )
    .all();
  res.json({ payments: rows });
});

module.exports = router;
