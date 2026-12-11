const express = require('express');
const db = require('../db');
const { requireAuth, contentAuth } = require('../middleware');
const { fillTranslations, translateMany, TOP_FIELDS } = require('../translate');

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

// Writes already-parsed content (with translations filled in) back to the database.
function persistTranslations(userId, c) {
  const tr = {};
  for (const f of TOP_FIELDS) for (const suf of ['_am', '_am_auto', '_am_src']) if (c[f + suf] !== undefined) tr[f + suf] = String(c[f + suf]).slice(0, 2000);
  db.prepare(`UPDATE site_content SET
      couple_names = ?, family_line = ?, venue = ?, welcome_message = ?, rsvp_deadline = ?,
      story_items = ?, schedule_items = ?, registry_items = ?, dress_colors = ?, accommodations_items = ?, gallery_images = ?,
      translations = ? WHERE user_id = ?`
  ).run(c.couple_names, c.family_line, c.venue, c.welcome_message, c.rsvp_deadline,
    JSON.stringify(c.story_items), JSON.stringify(c.schedule_items), JSON.stringify(c.registry_items),
    JSON.stringify(c.dress_colors), JSON.stringify(c.accommodations_items), JSON.stringify(c.gallery_images),
    JSON.stringify(tr), userId);
}

// ---- Public: fetch a couple's published content by slug (no auth) ----
const filling = new Set();
router.get('/public/:slug', (req, res) => {
  const user = getUserBySlug(req.params.slug);
  if (!user) return res.status(404).json({ error: 'This wedding site does not exist.' });
  if (user.plan_status !== 'active') {
    return res.status(403).json({ error: 'This site is not currently active.' });
  }
  const content = parseContent(db.prepare('SELECT * FROM site_content WHERE user_id = ?').get(user.id));
  // Always answer immediately with what is stored; never wait for, or depend on, translation.
  res.json({ content, plan: user.plan });

  // In the background, fill in missing translations (additive only), then save.
  if (!content || filling.has(user.id)) return;
  filling.add(user.id);
  (async () => {
    try {
      await fillTranslations(parseContent(db.prepare('SELECT * FROM site_content WHERE user_id = ?').get(user.id))); // warms the cache
      const fresh = parseContent(db.prepare('SELECT * FROM site_content WHERE user_id = ?').get(user.id));
      if (await fillTranslations(fresh)) persistTranslations(user.id, fresh); // cached, so no interleaving with other writes
    } catch (e) { console.error('auto-translate', e.message); }
    finally { filling.delete(user.id); }
  })();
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

router.put('/content', contentAuth, async (req, res) => {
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
    translations && typeof translations === 'object' ? JSON.stringify(Object.fromEntries(Object.entries(translations).filter(([k]) => /_am(_auto|_src)?$/.test(k)).map(([k, v]) => [k, String(v ?? '').slice(0, 2000)]))) : null,
    Array.isArray(layout) ? JSON.stringify(layout.slice(0, 20).map((x) => ({ key: String(x.key || '').slice(0, 20), on: !!x.on }))) : null,
    req.editUserId
  );
  // Auto-translate whatever is missing (English <-> Amharic) and send the filled content back.
  let content = null;
  try {
    const row = db.prepare('SELECT * FROM site_content WHERE user_id = ?').get(req.editUserId);
    content = parseContent(row);
    if (await fillTranslations(content)) persistTranslations(req.editUserId, content);
  } catch (e) { console.error('auto-translate', e.message); }
  res.json({ ok: true, content });
});

// Translate arbitrary text on demand (used by the dashboard's "Translate" buttons).
router.post('/translate', contentAuth, async (req, res) => {
  const { texts, from, to } = req.body || {};
  if (!Array.isArray(texts) || texts.length > 50) return res.status(400).json({ error: 'texts must be an array (max 50).' });
  const source = from === 'am' ? 'am' : 'en', target = to === 'en' ? 'en' : 'am';
  const out = await translateMany(texts.map((t) => String(t || '').slice(0, 2000)), source, target);
  res.json({ translations: out });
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
