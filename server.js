require('dotenv').config();
const express = require('express');
const session = require('express-session');
const path = require('path');

const backup = require('./backup');

async function main() {
// Restore the database from cloud storage BEFORE anything opens it.
await backup.restore();

const authRoutes = require('./routes/auth');
const subscriptionRoutes = require('./routes/subscription');
const siteRoutes = require('./routes/site');
const adminRoutes = require('./routes/admin');

const app = express();
const PORT = process.env.PORT || 3000;

app.set('trust proxy', 1);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(backup.trackWrites);

app.use(
  session({
    name: 'shimehub.sid',
    secret: process.env.SESSION_SECRET || 'change-this-secret-in-.env',
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      maxAge: 1000 * 60 * 60 * 24 * 30, // 30 days
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
    },
  })
);

app.use('/api/auth', authRoutes);
app.use('/api/subscription', subscriptionRoutes);
app.use('/api/site', siteRoutes);
app.use('/api/admin', adminRoutes);

app.use(express.static(path.join(__dirname, 'public')));

// Public tenant wedding site route: /w/:slug -> site.html (reads the slug from the URL)
app.get('/details/:token', (req, res) => {
  res.set('X-Robots-Tag', 'noindex, nofollow');
  res.set('Referrer-Policy', 'no-referrer');
  res.sendFile(path.join(__dirname, 'public', 'dashboard.html'));
});

app.get('/w/:slug', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'site.html'));
});

app.get('/health', (req, res) => res.json({ ok: true }));

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on our end. Please try again.' });
});

app.listen(PORT, () => {
  console.log(`Shimehub server running on http://localhost:${PORT}`);
  backup.start();
});
}

main().catch(e => { console.error(e); process.exit(1); });
