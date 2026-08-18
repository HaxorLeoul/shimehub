const Database = require('better-sqlite3');
const path = require('path');
const bcrypt = require('bcryptjs');

const db = new Database(path.join(__dirname, 'shimehub.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  full_name TEXT,
  role TEXT NOT NULL DEFAULT 'owner',        -- 'owner' (couple) or 'admin' (super admin)
  site_slug TEXT UNIQUE,
  plan TEXT,                                  -- 'full' (single Shimehub plan)
  plan_status TEXT NOT NULL DEFAULT 'inactive', -- 'inactive' | 'active' | 'expired'
  plan_expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS site_content (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  couple_names TEXT NOT NULL DEFAULT 'Dawit & Selam',
  family_line TEXT NOT NULL DEFAULT 'Together with their families',
  wedding_date TEXT NOT NULL DEFAULT '2026-12-12',
  venue TEXT NOT NULL DEFAULT 'Addis Ababa, Ethiopia',
  welcome_message TEXT NOT NULL DEFAULT 'We joyfully invite you to celebrate our wedding.',
  rsvp_deadline TEXT NOT NULL DEFAULT 'October 1st',
  primary_color TEXT NOT NULL DEFAULT '#0f6b4f',
  accent_color TEXT NOT NULL DEFAULT '#c9a24b',
  story_items TEXT NOT NULL DEFAULT '[]',
  schedule_items TEXT NOT NULL DEFAULT '[]',
  registry_items TEXT NOT NULL DEFAULT '[]',
  dress_colors TEXT NOT NULL DEFAULT '[]',
  gallery_images TEXT NOT NULL DEFAULT '[]',
  accommodations_items TEXT NOT NULL DEFAULT '[]',
  map_query TEXT NOT NULL DEFAULT '',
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

// Safe migration: if this is an existing database from before the rich-content
// columns existed, add them without touching any data already there.
const existingCols = db.prepare("PRAGMA table_info(site_content)").all().map((c) => c.name);
const migrations = {
  family_line: `ALTER TABLE site_content ADD COLUMN family_line TEXT NOT NULL DEFAULT 'Together with their families'`,
  rsvp_deadline: `ALTER TABLE site_content ADD COLUMN rsvp_deadline TEXT NOT NULL DEFAULT 'October 1st'`,
  story_items: `ALTER TABLE site_content ADD COLUMN story_items TEXT NOT NULL DEFAULT '[]'`,
  schedule_items: `ALTER TABLE site_content ADD COLUMN schedule_items TEXT NOT NULL DEFAULT '[]'`,
  registry_items: `ALTER TABLE site_content ADD COLUMN registry_items TEXT NOT NULL DEFAULT '[]'`,
  dress_colors: `ALTER TABLE site_content ADD COLUMN dress_colors TEXT NOT NULL DEFAULT '[]'`,
  gallery_images: `ALTER TABLE site_content ADD COLUMN gallery_images TEXT NOT NULL DEFAULT '[]'`,
  accommodations_items: `ALTER TABLE site_content ADD COLUMN accommodations_items TEXT NOT NULL DEFAULT '[]'`,
  map_query: `ALTER TABLE site_content ADD COLUMN map_query TEXT NOT NULL DEFAULT ''`,
};
for (const [col, sql] of Object.entries(migrations)) {
  if (!existingCols.includes(col)) db.exec(sql);
}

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
