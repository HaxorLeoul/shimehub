const db = require('./db');

function slugify(str) {
  return String(str)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 40);
}

function uniqueSlug(base) {
  let slug = base || 'couple';
  let n = 0;
  const exists = (s) => db.prepare('SELECT 1 FROM users WHERE site_slug = ?').get(s);
  while (exists(slug)) {
    n += 1;
    slug = `${base}-${n}`;
  }
  return slug;
}

module.exports = { slugify, uniqueSlug };
