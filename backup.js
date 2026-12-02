// Keeps the SQLite database alive on hosts with an ephemeral disk (e.g. Render free).
// On boot: if the DB file is missing, download the last backup from S3-compatible storage.
// While running: upload a consistent snapshot shortly after every write, and on shutdown.
// Works with Cloudflare R2, Backblaze B2, AWS S3, Supabase Storage, etc.
const fs = require('fs');
const os = require('os');
const path = require('path');

const DB_FILE = process.env.DB_PATH || path.join(__dirname, 'shimehub.db');
const KEY = process.env.S3_KEY || 'shimehub.db';
const enabled = !!(process.env.S3_BUCKET && process.env.S3_ENDPOINT &&
  process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY);

let client = null, S3 = null;
function s3() {
  if (!client) {
    S3 = require('@aws-sdk/client-s3');
    client = new S3.S3Client({
      region: process.env.S3_REGION || 'auto',
      endpoint: process.env.S3_ENDPOINT,
      forcePathStyle: true,
      credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY },
    });
  }
  return client;
}

// Call BEFORE the database module is loaded.
async function restore() {
  if (!enabled) {
    console.warn('[backup] S3_* variables not set — database is NOT being backed up.');
    return;
  }
  if (fs.existsSync(DB_FILE)) { console.log('[backup] local database present, skipping restore'); return; }
  try {
    const out = await s3().send(new S3.GetObjectCommand({ Bucket: process.env.S3_BUCKET, Key: KEY }));
    const buf = Buffer.from(await out.Body.transformToByteArray());
    fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
    fs.writeFileSync(DB_FILE, buf);
    console.log(`[backup] restored database (${buf.length} bytes)`);
  } catch (e) {
    if (e.name === 'NoSuchKey' || e.$metadata?.httpStatusCode === 404) {
      console.log('[backup] no backup found yet — starting with a fresh database');
    } else {
      // Never start empty if the backup exists but could not be read: a later backup would overwrite good data.
      console.error('[backup] FAILED to restore, refusing to start:', e.message);
      process.exit(1);
    }
  }
}

let dirty = false, timer = null, running = false;

async function backupNow() {
  if (!enabled || running) return;
  running = true; dirty = false;
  const tmp = path.join(os.tmpdir(), `shimehub-backup-${process.pid}.db`);
  try {
    await require('./db').backup(tmp); // consistent snapshot, safe while the app is writing
    await s3().send(new S3.PutObjectCommand({ Bucket: process.env.S3_BUCKET, Key: KEY, Body: fs.readFileSync(tmp) }));
    console.log('[backup] uploaded');
  } catch (e) {
    dirty = true; // try again next cycle
    console.error('[backup] upload failed:', e.message);
  } finally {
    try { fs.unlinkSync(tmp); } catch (_) {}
    running = false;
  }
}

function markDirty() {
  if (!enabled) return;
  dirty = true;
  if (!timer) timer = setTimeout(() => { timer = null; backupNow(); }, 8000); // batch bursts of writes
}

// Express middleware: any non-GET request may have changed data.
function trackWrites(req, res, next) {
  if (enabled && req.method !== 'GET' && req.method !== 'HEAD') res.on('finish', markDirty);
  next();
}

async function flush() { if (timer) { clearTimeout(timer); timer = null; } if (dirty) await backupNow(); }

function start() {
  if (!enabled) return;
  setInterval(() => { if (dirty) backupNow(); }, 5 * 60 * 1000);
  for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, async () => { await flush(); process.exit(0); });
  backupNow(); // initial snapshot so a fresh DB (with the admin account) is saved right away
}

module.exports = { restore, trackWrites, start, backupNow, enabled };
