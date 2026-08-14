const axios = require('axios');
const db = require('./db');

const CHAPA_BASE = 'https://api.chapa.co/v1';

function getSecretKey() {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'chapa_secret_key'").get();
  return row ? row.value : (process.env.CHAPA_SECRET_KEY || '');
}

function setSecretKey(key) {
  db.prepare(
    `INSERT INTO settings (key, value) VALUES ('chapa_secret_key', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run(key);
}

async function initializeTransaction({ amount, currency = 'ETB', email, first_name, last_name, tx_ref, callback_url, return_url, title, description }) {
  const secretKey = getSecretKey();
  if (!secretKey) {
    const err = new Error('Chapa secret key is not configured. Add it in the admin panel under Payment Settings.');
    err.code = 'NO_CHAPA_KEY';
    throw err;
  }
  const resp = await axios.post(
    `${CHAPA_BASE}/transaction/initialize`,
    {
      amount: String(amount),
      currency,
      email,
      first_name,
      last_name,
      tx_ref,
      callback_url,
      return_url,
      customization: {
        title: title || 'Shimehub',
        description: description || 'Wedding site subscription',
      },
    },
    { headers: { Authorization: `Bearer ${secretKey}` } }
  );
  return resp.data; // { status, message, data: { checkout_url } }
}

async function verifyTransaction(tx_ref) {
  const secretKey = getSecretKey();
  if (!secretKey) {
    const err = new Error('Chapa secret key is not configured.');
    err.code = 'NO_CHAPA_KEY';
    throw err;
  }
  const resp = await axios.get(`${CHAPA_BASE}/transaction/verify/${encodeURIComponent(tx_ref)}`, {
    headers: { Authorization: `Bearer ${secretKey}` },
  });
  return resp.data; // { status, data: { status: 'success', ... } }
}

module.exports = { getSecretKey, setSecretKey, initializeTransaction, verifyTransaction };
