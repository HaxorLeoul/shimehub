// Automatic English <-> Amharic translation using Google Translate.
//  - If GOOGLE_TRANSLATE_API_KEY is set, the official Cloud Translation API (v2) is used.
//  - Otherwise the public Google Translate web endpoint is used as a free fallback.
const axios = require('axios');

const KEY = () => process.env.GOOGLE_TRANSLATE_API_KEY || '';
const ETHIOPIC = /[\u1200-\u139F\u2D80-\u2DDF\uAB00-\uAB2F]/;
const cache = new Map(); // "src>tgt|text" -> translated

const hasAmharic = (s) => ETHIOPIC.test(String(s || ''));

async function viaCloudApi(texts, source, target) {
  const { data } = await axios.post(
    'https://translation.googleapis.com/language/translate/v2',
    { q: texts, source, target, format: 'text' },
    { params: { key: KEY() }, timeout: 15000 }
  );
  return data.data.translations.map((t) => t.translatedText);
}

async function viaFreeEndpoint(text, source, target) {
  let lastErr;
  for (const host of ['translate.googleapis.com', 'translate.google.com', 'clients5.google.com']) {
    try {
      const { data } = await axios.get(`https://${host}/translate_a/single`, {
        params: { client: 'gtx', sl: source, tl: target, dt: 't', q: text },
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Shimehub)' },
        timeout: 8000,
      });
      const out = (data[0] || []).map((seg) => seg[0]).join('');
      if (out) return out;
    } catch (e) { lastErr = e; }
  }
  // last resort: MyMemory
  try {
    const { data } = await axios.get('https://api.mymemory.translated.net/get', { params: { q: text.slice(0, 450), langpair: `${source}|${target}` }, timeout: 8000 });
    const out = data?.responseData?.translatedText;
    if (out && !/MYMEMORY WARNING/i.test(out)) return out;
  } catch (e) { lastErr = e; }
  throw lastErr || new Error('no translation');
}

// texts: string[] -> string[] (same order). On any failure a text comes back as '' so callers can retry later.
async function translateMany(texts, source, target) {
  const out = new Array(texts.length).fill('');
  const todo = [];
  texts.forEach((t, i) => {
    const s = String(t || '').trim();
    if (!s) return;
    const hit = cache.get(`${source}>${target}|${s}`);
    if (hit !== undefined) out[i] = hit; else todo.push(i);
  });
  if (!todo.length) return out;

  const store = (i, val) => { if (val) { out[i] = val; cache.set(`${source}>${target}|${String(texts[i]).trim()}`, val); } };

  if (KEY()) {
    try {
      for (let k = 0; k < todo.length; k += 100) {
        const chunk = todo.slice(k, k + 100);
        const res = await viaCloudApi(chunk.map((i) => String(texts[i]).trim()), source, target);
        chunk.forEach((i, j) => store(i, res[j]));
      }
      return out;
    } catch (e) { console.error('Cloud Translation failed, falling back:', e.response?.data?.error?.message || e.message); }
  }
  // free endpoint: a few at a time
  let failed = 0, lastErr = '';
  for (let k = 0; k < todo.length; k += 5) {
    await Promise.all(todo.slice(k, k + 5).map(async (i) => {
      try { store(i, await viaFreeEndpoint(String(texts[i]).trim(), source, target)); }
      catch (e) { failed++; lastErr = e.message; }
    }));
  }
  if (failed) console.error(`Translate: ${failed} of ${todo.length} failed (${lastErr})`);
  return out;
}

// ---------------- content walker ----------------
const TOP_FIELDS = ['couple_names', 'family_line', 'venue', 'welcome_message', 'rsvp_deadline'];
const ITEM_FIELDS = {
  story_items: ['title', 'text'],
  schedule_items: ['day', 'title', 'description', 'location'],
  registry_items: ['title', 'description'],
  dress_colors: ['name'],
  accommodations_items: ['name', 'address', 'description', 'priceRange'],
  gallery_images: ['category'],
};

// For every (object, field) pair makes sure BOTH `field` (English) and `field_am` (Amharic) are filled.
//  - English only          -> Amharic is generated
//  - Amharic only          -> English is generated
//  - Amharic typed in the English box -> moved to the Amharic box, English generated
//  - Amharic that was auto-generated earlier is regenerated when the English text changes;
//    Amharic edited by hand is never overwritten.
async function fillTranslations(content) {
  const jobs = []; // { obj, f, dir: 'en2am' | 'am2en', text }
  const visit = (obj, f) => {
    if (!obj || typeof obj !== 'object') return;
    let en = String(obj[f] ?? '').trim();
    let am = String(obj[f + '_am'] ?? '').trim();
    const auto = obj[f + '_am_auto'], src = obj[f + '_am_src'];
    // Amharic typed into the English box: keep it there until the English translation succeeds (never blank a field).
    if (en && hasAmharic(en)) {
      if (!hasAmharic(am)) { obj[f + '_am'] = am = en; delete obj[f + '_am_auto']; delete obj[f + '_am_src']; }
      if (am === en) { jobs.push({ obj, f, dir: 'am2en', text: am }); return; }
    }
    if (en && !am) jobs.push({ obj, f, dir: 'en2am', text: en });
    else if (en && am && auto !== undefined && am === auto && src !== en) jobs.push({ obj, f, dir: 'en2am', text: en });
    else if (!en && am) jobs.push({ obj, f, dir: 'am2en', text: am });
  };
  for (const f of TOP_FIELDS) visit(content, f);
  for (const [arr, fields] of Object.entries(ITEM_FIELDS)) {
    if (!Array.isArray(content[arr])) continue;
    for (const item of content[arr]) for (const f of fields) visit(item, f);
  }
  if (!jobs.length) return false;

  let changed = false;
  for (const dir of ['en2am', 'am2en']) {
    const list = jobs.filter((j) => j.dir === dir);
    if (!list.length) continue;
    const res = await translateMany(list.map((j) => j.text), dir === 'en2am' ? 'en' : 'am', dir === 'en2am' ? 'am' : 'en');
    list.forEach((j, i) => {
      if (!res[i]) return;
      changed = true;
      if (dir === 'en2am') { j.obj[j.f + '_am'] = res[i]; j.obj[j.f + '_am_auto'] = res[i]; j.obj[j.f + '_am_src'] = j.text; }
      else j.obj[j.f] = res[i];
    });
  }
  return changed;
}

module.exports = { translateMany, fillTranslations, hasAmharic, TOP_FIELDS, ITEM_FIELDS };
