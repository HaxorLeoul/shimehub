const Database = require('better-sqlite3');
const path = require('path');
const bcrypt = require('bcryptjs');

const db = new Database(path.join(__dirname, 'shimehub.db'));
db.pragma('journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  full_name TEXT,
  role TEXT NOT NULL DEFAULT 'owner',        -- 'owner' (couple) or 'admin' (super admin)
  site_slug TEXT UNIQUE,
  plan TEXT,                                  -- 'essential' | 'premium' | 'deluxe'
  plan_status TEXT NOT NULL DEFAULT 'inactive', -- 'inactive' | 'active' | 'expired'
  plan_expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS site_content (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  couple_names TEXT NOT NULL DEFAULT 'Dawit & Selam',
  wedding_date TEXT NOT NULL DEFAULT '2026-12-12',
  venue TEXT NOT NULL DEFAULT 'Addis Ababa, Ethiopia',
  welcome_message TEXT NOT NULL DEFAULT 'We joyfully invite you to celebrate our wedding.',
  primary_color TEXT NOT NULL DEFAULT '#0f6b4f',
  accent_color TEXT NOT NULL DEFAULT '#c9a24b',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS rsvps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  attending TEXT NOT NULL,          -- 'yes' | 'no'
  guest_count INTEGER NOT NULL DEFAULT 1,
  message TEXT,
  checked_in INTEGER NOT NULL DEFAULT 0,
  approved INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS guestbook (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tx_ref TEXT UNIQUE NOT NULL,
  plan TEXT NOT NULL,
  amount INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',   -- 'pending' | 'success' | 'failed'
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  verified_at TEXT
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);
`);

// Seed a default super-admin account on first run (change password immediately after first login)
const adminExists = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
if (!adminExists) {
  const hash = bcrypt.hashSync('shime2026admin', 10);
  db.prepare(
    `INSERT INTO users (email, password_hash, full_name, role, plan_status)
     VALUES (?, ?, ?, 'admin', 'active')`
  ).run('admin@shimehub.et', hash, 'Shimehub Admin');
}

module.exports = db;
