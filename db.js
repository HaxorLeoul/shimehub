const Database = require('better-sqlite3');
const path = require('path');
const bcrypt = require('bcryptjs');

const db = new Database(process.env.DB_PATH || path.join(__dirname, 'shimehub.db'));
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

CREATE TABLE IF NOT EXISTS edit_links (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL,
  last_used_at TEXT,
  revoked INTEGER NOT NULL DEFAULT 0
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
  layout: `ALTER TABLE site_content ADD COLUMN layout TEXT NOT NULL DEFAULT '[]'`,
  translations: `ALTER TABLE site_content ADD COLUMN translations TEXT NOT NULL DEFAULT '{}'`,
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

// Seed one sample client site on first run so there's something to look at immediately.
// Couple: ሊዲያ እና እስራኤል (Lidya & Israel) — wedding Meskerem 10, reception Meskerem 12.
const sampleExists = db.prepare("SELECT id FROM users WHERE site_slug = 'lidya-and-israel'").get();
if (!sampleExists) {
  const sampleHash = bcrypt.hashSync('lidya2026', 10);
  const expires = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
  const info = db.prepare(
    `INSERT INTO users (email, password_hash, full_name, role, site_slug, plan, plan_status, plan_expires_at)
     VALUES (?, ?, ?, 'owner', ?, 'full', 'active', ?)`
  ).run('lidya.israel@shimehub.et', sampleHash, 'ሊዲያ እና እስራኤል', 'lidya-and-israel', expires);

  const storyItems = [
    { year: '2022', title: 'የመጀመሪያ ስብሰባ', text: 'ሊዲያ እና እስራኤል በጋራ ጓደኛቸው ሰርግ ላይ ተገናኙ፤ ከዚያች ምሽት ጀምሮ ልባቸው አንድ ሆነ።' },
    { year: '2025', title: 'ጥያቄው', text: 'እስራኤል በእንጦጦ ተራራ ላይ ፀሐይ ስትጠልቅ ጉልበቱን ተከትሎ ጠየቃት፤ ሊዲያም በደስታ እሺ አለች።' },
    { year: '2026', title: 'ሠርጋችን', text: 'በቤተሰብ፣ በጓደኞችና በእምነት ተከብበን ሁለት ቤተሰቦች አንድ የሚሆኑበትን ቀን አብረውን እንድታከብሩ በአክብሮት እንጠይቃለን።' },
  ];
  const scheduleItems = [
    { day: 'ረቡዕ', time: '4:00 ከሰዓት', title: 'ጭሽር', description: 'የሁለቱ ቤተሰቦች የቅርብ ግንኙነት የሚጀምርበት ባህላዊ ሥነ ሥርዓት።', location: 'የቤተሰብ ቤት, አዲስ አበባ' },
    { day: 'ዓርብ', time: '11:00 ጥዋት', title: 'ጋብቻ ውል', description: 'ባህላዊ የስጦታ ልውውጥና በረከት ከቅርብ ቤተሰብ ጋር።', location: 'ሸራተን አዲስ' },
    { day: 'ቅዳሜ', time: '9:00 ጥዋት', title: 'ሠርግ በቤተ ክርስቲያን', description: 'መስከረም 10 — የተቀደሰው ጋብቻ በቤተ ክርስቲያን ይፈጸማል።', location: 'ሸራተን አዲስ' },
    { day: 'እሁድ', time: '6:00 ማታ', title: 'የደስታ ግብዣ (መልስ)', description: 'መስከረም 12 — በሙዚቃ፣ በጭፈራና በምግብ የተሞላ የደስታ ምሽት።', location: 'ሀያት ርጄንሲ አዲስ አበባ' },
  ];
  const registryItems = [
    { title: 'የጫጉላ ሽርሽር ፈንድ', description: 'ጉዟችንን ወደ ላሊበላና ባህር ዳር እንድናደርግ እርዱን።', bank: 'CBE', account: '1000 2345 6789' },
    { title: 'የመጀመሪያ ቤት ፈንድ', description: 'ለመጀመሪያ ቤታችን ማሟያ አስተዋፅኦ ያድርጉ።', bank: 'Awash Bank', account: '0134 8890 221' },
  ];
  const dressColors = [
    { name: 'ወይን ጠጅ (Burgundy)', hex: '#7C6640' },
    { name: 'ወርቃማ (Gold)', hex: '#A88B5C' },
    { name: 'ዝሆን ጥርስ (Ivory)', hex: '#FBF7F0' },
  ];
  const galleryImages = [
    { url: 'https://images.unsplash.com/photo-1519225421980-715cb0215aed?q=80&w=800&auto=format&fit=crop', category: 'ቡና ስነ ስርዓት' },
    { url: 'https://images.unsplash.com/photo-1520854221256-17451cc331bf?q=80&w=800&auto=format&fit=crop', category: 'ቤተሰብ' },
    { url: 'https://images.unsplash.com/photo-1583939003579-730e3918a45a?q=80&w=800&auto=format&fit=crop', category: 'ፎቶ ግራፍ' },
    { url: 'https://images.unsplash.com/photo-1465495976277-4387d4b0b4c6?q=80&w=800&auto=format&fit=crop', category: 'ግብዣ' },
  ];
  const accommodationsItems = [
    { name: 'ሸራተን አዲስ (Sheraton Addis)', description: 'ሠርጉ የሚከናወንበት ቦታ — ለእንግዶቻችን ልዩ የተቀናጀ ዋጋ ተይዞላቸዋል፤ ሲይዙ ስማችንን ይጥቀሱ።', address: 'ታይቱ ጎዳና, አዲስ አበባ', mapQuery: 'Sheraton Addis, Addis Ababa', priceRange: 'ከ9,000 ብር / ሌሊት', link: '' },
    { name: 'ሀያት ርጄንሲ (Hyatt Regency)', description: 'የመልስ (ግብዣ) ሥነ ሥርዓት የሚካሄድበት ቦታ — በአቅራቢያ ማረፍ ለሚፈልጉ እንግዶች ተመራጭ።', address: 'መስቀል አደባባይ, አዲስ አበባ', mapQuery: 'Hyatt Regency Addis Ababa', priceRange: 'ከ7,500 ብር / ሌሊት', link: '' },
    { name: 'ራዲሰን ብሉ', description: 'ተጨማሪ ምቹ አማራጭ ለሚፈልጉ እንግዶች፣ ከሁለቱም ቦታዎች ቅርብ ርቀት ላይ ይገኛል።', address: 'ካዛንቺስ, አዲስ አበባ', mapQuery: 'Radisson Blu Addis Ababa', priceRange: 'ከ6,200 ብር / ሌሊት', link: '' },
  ];

  db.prepare(
    `INSERT INTO site_content
       (user_id, couple_names, family_line, wedding_date, venue, welcome_message, rsvp_deadline,
        primary_color, accent_color, story_items, schedule_items, registry_items, dress_colors,
        gallery_images, accommodations_items, map_query)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    info.lastInsertRowid,
    'ሊዲያ እና እስራኤል',
    'ከቤተሰቦቻቸው ጋር በመሆን',
    '2026-09-20',
    'ሸራተን አዲስ, አዲስ አበባ',
    'የልባችንን ደስታ አብረውን እንድታካፍሉን በታላቅ ፍቅርና አክብሮት እንጋብዛችኋለን።',
    'መስከረም 12',
    '#4B5240',
    '#A88B5C',
    JSON.stringify(storyItems),
    JSON.stringify(scheduleItems),
    JSON.stringify(registryItems),
    JSON.stringify(dressColors),
    JSON.stringify(galleryImages),
    JSON.stringify(accommodationsItems),
    'Sheraton Addis, Addis Ababa'
  );
}

module.exports = db;
