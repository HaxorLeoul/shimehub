const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const db = require('../db');
const chapa = require('../chapa');
const PLANS = require('../plans');
const { requireAdmin } = require('../middleware');
const { slugify, uniqueSlug } = require('../utils');
const D = require('../site-defaults');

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
  const q = (sql) => db.prepare(sql).get().c;
  const monthly = db.prepare("SELECT strftime('%Y-%m', created_at) m, COALESCE(SUM(amount),0) s FROM payments WHERE status = 'success' AND created_at >= date('now','start of month','-5 months') GROUP BY m ORDER BY m").all();
  const months = [...Array(6)].map((_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 5 + i); const k = d.toISOString().slice(0, 7); return { m: k, s: (monthly.find((x) => x.m === k) || {}).s || 0 }; });
  res.json({ totalUsers, activeSubs, revenue, totalRsvps, months,
    newUsers30: q("SELECT COUNT(*) c FROM users WHERE role='owner' AND created_at >= datetime('now','-30 days')"),
    attending: q("SELECT COUNT(*) c FROM rsvps WHERE attending='yes'"),
    declined: q("SELECT COUNT(*) c FROM rsvps WHERE attending='no'"),
    guestbook: q('SELECT COUNT(*) c FROM guestbook'),
    revenueMonth: db.prepare("SELECT COALESCE(SUM(amount),0) s FROM payments WHERE status='success' AND created_at >= date('now','start of month')").get().s,
    guests: q("SELECT COALESCE(SUM(guest_count),0) c FROM rsvps WHERE attending='yes'"),
    checkedIn: q('SELECT COUNT(*) c FROM rsvps WHERE checked_in = 1'),
    statusCounts: db.prepare("SELECT plan_status k, COUNT(*) c FROM users WHERE role='owner' GROUP BY plan_status").all(),
    signups: (() => { const r = db.prepare("SELECT strftime('%Y-%m', created_at) m, COUNT(*) c FROM users WHERE role='owner' AND created_at >= date('now','start of month','-5 months') GROUP BY m").all();
      return [...Array(6)].map((_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 5 + i); const k = d.toISOString().slice(0, 7); return { m: k, s: (r.find((x) => x.m === k) || {}).c || 0 }; }); })(),
    topSites: db.prepare("SELECT u.full_name, u.email, u.site_slug, COUNT(r.id) rsvps, COALESCE(SUM(CASE WHEN r.attending='yes' THEN r.guest_count END),0) guests FROM users u LEFT JOIN rsvps r ON r.user_id = u.id WHERE u.role='owner' GROUP BY u.id ORDER BY rsvps DESC, u.created_at DESC LIMIT 5").all(),
    recent: db.prepare("SELECT * FROM (SELECT 'signup' t, COALESCE(full_name, email) who, NULL amount, NULL status, created_at at FROM users WHERE role='owner' UNION ALL SELECT 'payment' t, u.email who, p.amount, p.status, p.created_at at FROM payments p JOIN users u ON u.id = p.user_id) ORDER BY at DESC LIMIT 8").all(),
    pendingPayments: q("SELECT COUNT(*) c FROM payments WHERE status NOT IN ('success','failed')"),
    expiring: db.prepare("SELECT id, email, full_name, site_slug, plan_expires_at FROM users WHERE role='owner' AND plan_status='active' AND plan_expires_at IS NOT NULL AND plan_expires_at <= datetime('now','+14 days') ORDER BY plan_expires_at").all() });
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

// ---- Client (couple) management: create, update, reset password, delete ----

// Create a new client directly from the admin panel — no self-signup needed.
router.post('/clients', requireAdmin, (req, res) => {
  const { email, password, fullName, coupleNames, plan, activate } = req.body || {};
  if (!email || !email.trim()) {
    return res.status(400).json({ error: 'An email address is required.' });
  }
  const cleanEmail = email.toLowerCase().trim();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
  if (existing) {
    return res.status(409).json({ error: 'An account with that email already exists.' });
  }
  const tempPassword = (password && password.trim()) || crypto.randomBytes(6).toString('base64url');
  const hash = bcrypt.hashSync(tempPassword, 10);
  const baseSlug = uniqueSlug(slugify(coupleNames || fullName || cleanEmail.split('@')[0]));

  const planKey = PLANS[plan] ? plan : null;
  const planStatus = activate && planKey ? 'active' : 'inactive';
  const planExpiresAt = planStatus === 'active'
    ? new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString()
    : null;

  const insert = db.prepare(
    `INSERT INTO users (email, password_hash, full_name, role, site_slug, plan, plan_status, plan_expires_at)
     VALUES (?, ?, ?, 'owner', ?, ?, ?, ?)`
  );
  const info = insert.run(cleanEmail, hash, fullName || '', baseSlug, planKey, planStatus, planExpiresAt);

  db.prepare(
    `INSERT INTO site_content
       (user_id, couple_names, family_line, rsvp_deadline, story_items, schedule_items, registry_items, dress_colors, gallery_images, accommodations_items, map_query)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    info.lastInsertRowid,
    coupleNames || 'Our Wedding',
    D.DEFAULT_FAMILY_LINE,
    D.DEFAULT_RSVP_DEADLINE,
    JSON.stringify(D.DEFAULT_STORY_ITEMS),
    JSON.stringify(D.DEFAULT_SCHEDULE_ITEMS),
    JSON.stringify(D.DEFAULT_REGISTRY_ITEMS),
    JSON.stringify(D.DEFAULT_DRESS_COLORS),
    JSON.stringify(D.DEFAULT_GALLERY_IMAGES),
    JSON.stringify(D.DEFAULT_ACCOMMODATIONS_ITEMS),
    D.DEFAULT_MAP_QUERY
  );

  res.status(201).json({
    client: {
      id: info.lastInsertRowid,
      email: cleanEmail,
      siteSlug: baseSlug,
      plan: planKey,
      planStatus,
    },
    // Only returned once, right after creation — share it with the client securely.
    temporaryPassword: tempPassword,
  });
});

// Update a client's plan / status / expiry / name.
router.patch('/clients/:id', requireAdmin, (req, res) => {
  const user = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'owner'").get(req.params.id);
  if (!user) return res.status(404).json({ error: 'Client not found.' });

  const { fullName, coupleNames, plan, planStatus, extendOneYear } = req.body || {};

  let nextPlan = user.plan;
  if (plan !== undefined) {
    if (plan && !PLANS[plan]) return res.status(400).json({ error: 'Unknown plan.' });
    nextPlan = plan || null;
  }

  let nextStatus = user.plan_status;
  if (planStatus !== undefined) {
    if (!['inactive', 'active', 'expired'].includes(planStatus)) {
      return res.status(400).json({ error: 'Invalid plan status.' });
    }
    nextStatus = planStatus;
  }

  let nextExpiry = user.plan_expires_at;
  if (extendOneYear) {
    const base = nextExpiry && new Date(nextExpiry) > new Date() ? new Date(nextExpiry) : new Date();
    nextExpiry = new Date(base.getTime() + 365 * 24 * 60 * 60 * 1000).toISOString();
    nextStatus = 'active';
  } else if (nextStatus === 'active' && !nextExpiry) {
    nextExpiry = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
  } else if (nextStatus === 'inactive') {
    nextExpiry = null;
  }

  db.prepare(
    `UPDATE users SET full_name = ?, plan = ?, plan_status = ?, plan_expires_at = ? WHERE id = ?`
  ).run(fullName !== undefined ? fullName : user.full_name, nextPlan, nextStatus, nextExpiry, user.id);

  if (coupleNames !== undefined) {
    db.prepare(`UPDATE site_content SET couple_names = ? WHERE user_id = ?`).run(coupleNames, user.id);
  }

  res.json({ ok: true });
});

// Reset a client's password and return a fresh temporary one.
router.post('/clients/:id/edit-link', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const u = db.prepare("SELECT id FROM users WHERE id = ? AND role = 'owner'").get(id);
  if (!u) return res.status(404).json({ error: 'Client not found' });
  const days = Math.min(60, Math.max(1, Number(req.body && req.body.days) || 14));
  db.prepare('UPDATE edit_links SET revoked = 1 WHERE user_id = ?').run(id);   // one live link per client
  const token = require('crypto').randomBytes(24).toString('base64url');
  db.prepare(`INSERT INTO edit_links (token, user_id, expires_at) VALUES (?, ?, datetime('now', ?))`).run(token, id, `+${days} days`);
  const origin = process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`;
  res.json({ url: `${origin}/details/${token}`, days });
});

router.post('/clients/:id/reset-password', requireAdmin, (req, res) => {
  const user = db.prepare("SELECT id FROM users WHERE id = ? AND role = 'owner'").get(req.params.id);
  if (!user) return res.status(404).json({ error: 'Client not found.' });
  const tempPassword = crypto.randomBytes(6).toString('base64url');
  const hash = bcrypt.hashSync(tempPassword, 10);
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, user.id);
  res.json({ ok: true, temporaryPassword: tempPassword });
});

// Delete a client and all their data (RSVPs, guest book, payments cascade via FK).
router.delete('/clients/:id', requireAdmin, (req, res) => {
  const user = db.prepare("SELECT id FROM users WHERE id = ? AND role = 'owner'").get(req.params.id);
  if (!user) return res.status(404).json({ error: 'Client not found.' });
  db.prepare('DELETE FROM users WHERE id = ?').run(user.id);
  res.json({ ok: true });
});

module.exports = router;
