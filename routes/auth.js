const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { requireAuth } = require('../middleware');
const { slugify, uniqueSlug } = require('../utils');
const D = require('../site-defaults');

const router = express.Router();

router.post('/signup', (req, res) => {
  const { email, password, fullName, coupleNames } = req.body || {};
  if (!email || !password || password.length < 6) {
    return res.status(400).json({ error: 'A valid email and a password of at least 6 characters are required.' });
  }
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email.toLowerCase().trim());
  if (existing) {
    return res.status(409).json({ error: 'An account with that email already exists.' });
  }

  const hash = bcrypt.hashSync(password, 10);
  const baseSlug = uniqueSlug(slugify(coupleNames || fullName || email.split('@')[0]));

  const insert = db.prepare(
    `INSERT INTO users (email, password_hash, full_name, role, site_slug, plan_status)
     VALUES (?, ?, ?, 'owner', ?, 'inactive')`
  );
  const info = insert.run(email.toLowerCase().trim(), hash, fullName || '', baseSlug);

  db.prepare(
    `INSERT INTO site_content
       (user_id, couple_names, family_line, rsvp_deadline, story_items, schedule_items, registry_items, dress_colors, gallery_images)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    info.lastInsertRowid,
    coupleNames || 'Our Wedding',
    D.DEFAULT_FAMILY_LINE,
    D.DEFAULT_RSVP_DEADLINE,
    JSON.stringify(D.DEFAULT_STORY_ITEMS),
    JSON.stringify(D.DEFAULT_SCHEDULE_ITEMS),
    JSON.stringify(D.DEFAULT_REGISTRY_ITEMS),
    JSON.stringify(D.DEFAULT_DRESS_COLORS),
    JSON.stringify(D.DEFAULT_GALLERY_IMAGES)
  );

  req.session.userId = info.lastInsertRowid;
  req.session.role = 'owner';

  res.json({
    user: {
      id: info.lastInsertRowid,
      email,
      fullName,
      role: 'owner',
      siteSlug: baseSlug,
      planStatus: 'inactive',
    },
  });
});

router.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase().trim());
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Incorrect email or password.' });
  }
  req.session.userId = user.id;
  req.session.role = user.role;
  res.json({
    user: {
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      role: user.role,
      siteSlug: user.site_slug,
      plan: user.plan,
      planStatus: user.plan_status,
      planExpiresAt: user.plan_expires_at,
    },
  });
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('shimehub.sid');
    res.json({ ok: true });
  });
});

router.get('/me', requireAuth, (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.session.userId);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  res.json({
    user: {
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      role: user.role,
      siteSlug: user.site_slug,
      plan: user.plan,
      planStatus: user.plan_status,
      planExpiresAt: user.plan_expires_at,
    },
  });
});

module.exports = router;
