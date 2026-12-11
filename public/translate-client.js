// Browser-side English <-> Amharic translation (Google Translate), used when the server could not translate.
// It only ADDS missing text; it never clears or overwrites anything the couple wrote.
(function () {
  const ETH = /[\u1200-\u139F\u2D80-\u2DDF\uAB00-\uAB2F]/;
  const TOP = ['couple_names', 'family_line', 'venue', 'welcome_message', 'rsvp_deadline'];
  const ITEMS = {
    story_items: ['title', 'text'], schedule_items: ['day', 'title', 'description', 'location'],
    registry_items: ['title', 'description'], dress_colors: ['name'],
    accommodations_items: ['name', 'address', 'description', 'priceRange'], gallery_images: ['category'],
  };
  const LS = 'shime_tr_v1';
  let cache = {}; try { cache = JSON.parse(localStorage.getItem(LS) || '{}'); } catch (e) {}
  const save = () => { try { localStorage.setItem(LS, JSON.stringify(cache)); } catch (e) {} };
  const HOSTS = ['https://translate.googleapis.com/translate_a/single', 'https://clients5.google.com/translate_a/t'];

  async function one(text, sl, tl) {
    const key = sl + '>' + tl + '|' + text;
    if (cache[key]) return cache[key];
    let out = '';
    try {
      const r = await fetch(HOSTS[0] + '?client=gtx&dt=t&sl=' + sl + '&tl=' + tl + '&q=' + encodeURIComponent(text));
      const j = await r.json(); out = (j[0] || []).map((x) => x[0]).join('');
    } catch (e) {}
    if (!out) {
      try {
        const r = await fetch(HOSTS[1] + '?client=dict-chrome-ex&sl=' + sl + '&tl=' + tl + '&q=' + encodeURIComponent(text));
        const j = await r.json(); const first = Array.isArray(j) ? j[0] : j; out = Array.isArray(first) ? first[0] : (first && first.sentences ? first.sentences.map((s) => s.trans).join('') : '');
      } catch (e) {}
    }
    if (out) { cache[key] = out; save(); }
    return out;
  }

  // dir: 'en' (guest wants English), 'am' (guest wants Amharic) or 'both' (editor)
  async function fill(content, dir) {
    if (!content) return false;
    const jobs = [];
    const visit = (o, f) => {
      if (!o || typeof o !== 'object') return;
      const en = String(o[f] ?? '').trim(), am = String(o[f + '_am'] ?? '').trim();
      if (en && ETH.test(en)) {                        // Amharic sitting in the English box
        if (!am) o[f + '_am'] = en;
        if ((!am || am === en) && dir !== 'am') jobs.push({ o, f, to: 'en', text: en });
      } else if (!en && am) { if (dir !== 'am') jobs.push({ o, f, to: 'en', text: am }); }
      else if (en && !am && dir !== 'en') jobs.push({ o, f, to: 'am', text: en });
    };
    TOP.forEach((f) => visit(content, f));
    for (const [arr, fields] of Object.entries(ITEMS)) (content[arr] || []).forEach((it) => fields.forEach((f) => visit(it, f)));
    let changed = false, i = 0;
    const worker = async () => {
      while (i < jobs.length) {
        const j = jobs[i++]; const res = await one(j.text, j.to === 'en' ? 'am' : 'en', j.to);
        if (!res) continue;
        if (j.to === 'en') j.o[j.f] = res; else { j.o[j.f + '_am'] = res; j.o[j.f + '_am_auto'] = res; j.o[j.f + '_am_src'] = j.text; }
        changed = true;
      }
    };
    await Promise.all([worker(), worker(), worker(), worker(), worker()]);
    return changed;
  }
  window.ShimeTranslate = { fill };
})();
