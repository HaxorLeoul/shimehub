const express = require('express');
const db = require('../db');
const { requireAuth } = require('../middleware');

const router = express.Router();

function getUserBySlug(slug) {
  return db.prepare('SELECT * FROM users WHERE site_slug = ?').get(slug);
}

// ---- Public: fetch a couple's published content by slug (no auth) ----
router.get('/public/:slug', (req, res) => {
  const user = getUserBySlug(req.params.slug);
  if (!user) return res.status(404).json({ error: 'This wedding site does not exist.' });
  if (user.plan_status !== 'active') {
    return res.status(403).json({ error: 'This site is not currently active.' });
  }
  const content = db.prepare('SELECT * FROM site_content WHERE user_id = ?').get(user.id);
  res.json({ content, plan: user.plan });
});

// ---- Public: submit RSVP ----
router.post('/public/:slug/rsvp', (req, res) => {
  const user = getUserBySlug(req.params.slug);
  if (!user) return res.status(404).json({ error: 'This wedding site does not exist.' });
  const { name, email, phone, attending, guestCount, message } = req.body || {};
  if (!name || !attending) return res.status(400).json({ error: 'Name and attendance are required.' });

  db.prepare(
    `INSERT INTO rsvps (user_id, name, email, phone, attending, guest_count, message)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(user.id, name, email || '', phone || '', attending, Number(guestCount) || 1, message || '');

  res.json({ ok: true });
});

// ---- Public: submit guest book message ----
router.post('/public/:slug/guestbook', (req, res) => {
  const user = getUserBySlug(req.params.slug);
  if (!user) return res.status(404).json({ error: 'This wedding site does not exist.' });
  const { name, message } = req.body || {};
  if (!name || !message) return res.status(400).json({ error: 'Name and message are required.' });

  db.prepare(`INSERT INTO guestbook (user_id, name, message) VALUES (?, ?, ?)`).run(user.id, name, message);
  res.json({ ok: true });
});

router.get('/public/:slug/guestbook', (req, res) => {
  const user = getUserBySlug(req.params.slug);
  if (!user) return res.status(404).json({ error: 'This wedding site does not exist.' });
  const rows = db.prepare('SELECT id, name, message, created_at FROM guestbook WHERE user_id = ? ORDER BY created_at DESC').all(user.id);
  res.json({ messages: rows });
});

// ================= Owner dashboard (auth required) =================

router.get('/content', requireAuth, (req, res) => {
  const content = db.prepare('SELECT * FROM site_content WHERE user_id = ?').get(req.session.userId);
  const user = db.prepare('SELECT site_slug, plan, plan_status FROM users WHERE id = ?').get(req.session.userId);
  res.json({ content, siteSlug: user.site_slug, plan: user.plan, planStatus: user.plan_status });
});

router.put('/content', requireAuth, (req, res) => {
  const { coupleNames, weddingDate, venue, welcomeMessage, primaryColor, accentColor } = req.body || {};
  db.prepare(
    `UPDATE site_content SET
       couple_names = COALESCE(?, couple_names),
       wedding_date = COALESCE(?, wedding_date),
       venue = COALESCE(?, venue),
       welcome_message = COALESCE(?, welcome_message),
       primary_color = COALESCE(?, primary_color),
       accent_color = COALESCE(?, accent_color),
       updated_at = datetime('now')
     WHERE user_id = ?`
  ).run(coupleNames, weddingDate, venue, welcomeMessage, primaryColor, accentColor, req.session.userId);
  res.json({ ok: true });
});

router.get('/rsvps', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM rsvps WHERE user_id = ? ORDER BY created_at DESC').all(req.session.userId);
  res.json({ rsvps: rows });
});

router.patch('/rsvps/:id', requireAuth, (req, res) => {
  const rsvp = db.prepare('SELECT * FROM rsvps WHERE id = ? AND user_id = ?').get(req.params.id, req.session.userId);
  if (!rsvp) return res.status(404).json({ error: 'RSVP not found.' });
  const { checkedIn, approved } = req.body || {};
  db.prepare(
    `UPDATE rsvps SET checked_in = COALESCE(?, checked_in), approved = COALESCE(?, approved) WHERE id = ?`
  ).run(
    checkedIn === undefined ? null : (checkedIn ? 1 : 0),
    approved === undefined ? null : (approved ? 1 : 0),
    req.params.id
  );
  res.json({ ok: true });
});

router.delete('/rsvps/:id', requireAuth, (req, res) => {
  db.prepare('DELETE FROM rsvps WHERE id = ? AND user_id = ?').run(req.params.id, req.session.userId);
  res.json({ ok: true });
});

router.get('/guestbook', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM guestbook WHERE user_id = ? ORDER BY created_at DESC').all(req.session.userId);
  res.json({ messages: rows });
});

router.delete('/guestbook/:id', requireAuth, (req, res) => {
  db.prepare('DELETE FROM guestbook WHERE id = ? AND user_id = ?').run(req.params.id, req.session.userId);
  res.json({ ok: true });
});

module.exports = router;
