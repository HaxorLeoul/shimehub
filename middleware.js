function requireAuth(req, res, next) {
  if (!req.session || !req.session.userId) {
    return res.status(401).json({ error: 'Not authenticated. Please log in.' });
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.session || !req.session.userId || req.session.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required.' });
  }
  next();
}

// Content editing: a couple's own session, an admin editing a client (x-client-id),
// or a client with a private details link (x-edit-token, no login needed).
function contentAuth(req, res, next) {
  const db = require('./db');
  const token = req.get('x-edit-token');
  if (token) {
    const row = db.prepare("SELECT user_id FROM edit_links WHERE token = ? AND revoked = 0 AND expires_at > datetime('now')").get(token);
    if (!row) return res.status(401).json({ error: 'This link has expired or was replaced. Please ask your planner for a new one.' });
    db.prepare("UPDATE edit_links SET last_used_at = datetime('now') WHERE token = ?").run(token);
    req.editUserId = row.user_id; return next();
  }
  const cid = req.get('x-client-id');
  if (cid && req.session && req.session.role === 'admin') { req.editUserId = Number(cid); return next(); }
  if (req.session && req.session.userId) { req.editUserId = req.session.userId; return next(); }
  return res.status(401).json({ error: 'Not authenticated. Please log in.' });
}

module.exports = { requireAuth, requireAdmin, contentAuth };
