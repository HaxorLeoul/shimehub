const express = require('express');
const db = require('../db');
const { requireAuth, contentAuth } = require('../middleware');

const router = express.Router();

const JSON_FIELDS = ['story_items', 'schedule_items', 'registry_items', 'dress_colors', 'gallery_images', 'accommodations_items', 'layout'];

function parseContent(row) {
  if (!row) return row;
  const out = { ...row };
  for (const f of JSON_FIELDS) {
    try { out[f] = JSON.parse(row[f] || '[]'); } catch (e) { out[f] = []; }
  }
  try { Object.assign(out, JSON.parse(row.translations || '{}')); } catch (e) {}
  delete out.translations;
  return out;
}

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
  res.json({ content: parseContent(content), plan: user.plan });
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

router.get('/content', contentAuth, (req, res) => {
  const content = db.prepare('SELECT * FROM site_content WHERE user_id = ?').get(req.editUserId);
  const user = db.prepare('SELECT site_slug, plan, plan_status FROM users WHERE id = ?').get(req.editUserId);
  res.json({ content: parseContent(content), siteSlug: user.site_slug, plan: user.plan, planStatus: user.plan_status });
});

router.put('/content', contentAuth, (req, res) => {
  const {
    coupleNames, familyLine, weddingDate, venue, welcomeMessage, rsvpDeadline,
    primaryColor, accentColor, storyItems, scheduleItems, registryItems, dressColors, galleryImages,
    accommodationsItems, mapQuery, translations, layout,
  } = req.body || {};

  db.prepare(
    `UPDATE site_content SET
       couple_names = COALESCE(?, couple_names),
       family_line = COALESCE(?, family_line),
       wedding_date = COALESCE(?, wedding_date),
       venue = COALESCE(?, venue),
       welcome_message = COALESCE(?, welcome_message),
       rsvp_deadline = COALESCE(?, rsvp_deadline),
       primary_color = COALESCE(?, primary_color),
       accent_color = COALESCE(?, accent_color),
       story_items = COALESCE(?, story_items),
       schedule_items = COALESCE(?, schedule_items),
       registry_items = COALESCE(?, registry_items),
       dress_colors = COALESCE(?, dress_colors),
       gallery_images = COALESCE(?, gallery_images),
       accommodations_items = COALESCE(?, accommodations_items),
       map_query = COALESCE(?, map_query),
       translations = COALESCE(?, translations),
       layout = COALESCE(?, layout),
       updated_at = datetime('now')
     WHERE user_id = ?`
  ).run(
    coupleNames, familyLine, weddingDate, venue, welcomeMessage, rsvpDeadline, primaryColor, accentColor,
    storyItems !== undefined ? JSON.stringify(storyItems) : null,
    scheduleItems !== undefined ? JSON.stringify(scheduleItems) : null,
    registryItems !== undefined ? JSON.stringify(registryItems) : null,
    dressColors !== undefined ? JSON.stringify(dressColors) : null,
    galleryImages !== undefined ? JSON.stringify(galleryImages) : null,
    accommodationsItems !== undefined ? JSON.stringify(accommodationsItems) : null,
    mapQuery !== undefined ? mapQuery : null,
    translations && typeof translations === 'object' ? JSON.stringify(Object.fromEntries(Object.entries(translations).filter(([k]) => /_am$/.test(k)).map(([k, v]) => [k, String(v ?? '').slice(0, 2000)]))) : null,
    Array.isArray(layout) ? JSON.stringify(layout.slice(0, 20).map((x) => ({ key: String(x.key || '').slice(0, 20), on: !!x.on }))) : null,
    req.editUserId
  );
  res.json({ ok: true });
});

router.get('/rsvps', contentAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM rsvps WHERE user_id = ? ORDER BY created_at DESC').all(req.editUserId);
  res.json({ rsvps: rows });
});

router.patch('/rsvps/:id', contentAuth, (req, res) => {
  const rsvp = db.prepare('SELECT * FROM rsvps WHERE id = ? AND user_id = ?').get(req.params.id, req.editUserId);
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

router.delete('/rsvps/:id', contentAuth, (req, res) => {
  db.prepare('DELETE FROM rsvps WHERE id = ? AND user_id = ?').run(req.params.id, req.editUserId);
  res.json({ ok: true });
});

router.get('/guestbook', contentAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM guestbook WHERE user_id = ? ORDER BY created_at DESC').all(req.editUserId);
  res.json({ messages: rows });
});

router.delete('/guestbook/:id', contentAuth, (req, res) => {
  db.prepare('DELETE FROM guestbook WHERE id = ? AND user_id = ?').run(req.params.id, req.editUserId);
  res.json({ ok: true });
});

module.exports = router;
