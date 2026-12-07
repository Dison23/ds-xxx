// DSXxx - servidor Node.js + Express + SQLite (node:sqlite, sin dependencias nativas)
// Español. Requiere Node >= 22.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const { DatabaseSync } = require('node:sqlite');

const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const UPLOAD_DIR = path.join(__dirname, 'uploads');
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'dsxxx.db'));
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, handle TEXT NOT NULL,
  password_hash TEXT NOT NULL, password_salt TEXT NOT NULL,
  birthdate TEXT NOT NULL, photo TEXT DEFAULT '', description TEXT DEFAULT '',
  verified INTEGER DEFAULT 0, created_at TEXT NOT NULL,
  failed_logins INTEGER DEFAULT 0, locked_until INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS videos (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL,
  title TEXT NOT NULL, description TEXT DEFAULT '', category TEXT DEFAULT 'Entretenimiento',
  tags TEXT DEFAULT '', visibility TEXT DEFAULT 'public', file TEXT NOT NULL,
  thumbnail TEXT DEFAULT '', duration INTEGER DEFAULT 0, quality TEXT DEFAULT '720p',
  views INTEGER DEFAULT 0, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS video_likes (video_id INTEGER, user_id INTEGER, PRIMARY KEY(video_id, user_id));
CREATE TABLE IF NOT EXISTS saved_videos (video_id INTEGER, user_id INTEGER, PRIMARY KEY(video_id, user_id));
CREATE TABLE IF NOT EXISTS follows (follower_id INTEGER, followed_id INTEGER, created_at TEXT, PRIMARY KEY(follower_id, followed_id));
CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT, video_id INTEGER NOT NULL, user_id INTEGER NOT NULL,
  parent_id INTEGER DEFAULT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS comment_likes (comment_id INTEGER, user_id INTEGER, PRIMARY KEY(comment_id, user_id));
CREATE TABLE IF NOT EXISTS verification_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL UNIQUE,
  status TEXT DEFAULT 'pending', created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
`);

const app = express();
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static(UPLOAD_DIR));
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.static(__dirname)); // por si los archivos de public se subieron sueltos a la raíz del repo
app.get('/', (req, res) => {
  const candidates = [path.join(__dirname, 'public', 'index.html'), path.join(__dirname, 'index.html')];
  for (const f of candidates) { if (fs.existsSync(f)) return res.sendFile(f); }
  res.status(404).send('Falta public/index.html en el repositorio. Sube los archivos de la carpeta public.');
});

// ---------- helpers ----------
const nowISO = () => new Date().toISOString();
const hashPassword = (pw, salt) => crypto.pbkdf2Sync(pw, salt, 100000, 64, 'sha512').toString('hex');
const validPassword = pw => typeof pw === 'string' && pw.length >= 8 && /[A-Za-z]/.test(pw) && /[0-9]/.test(pw);
const isAdult = birthdate => {
  const b = new Date(birthdate); if (isNaN(b)) return false;
  const d = new Date(); let age = d.getFullYear() - b.getFullYear();
  const m = d.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && d.getDate() < b.getDate())) age--;
  return age >= 18;
};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const getSetting = k => { const r = db.prepare('SELECT value FROM settings WHERE key=?').get(k); return r ? r.value : ''; };
const setSetting = (k, v) => db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, v);
const getOwnerId = () => { const v = getSetting('owner_user_id'); return v ? parseInt(v, 10) : null; };
const extractHashtags = text => { const m = String(text || '').match(/#[\p{L}\p{N}_]+/gu); return m ? [...new Set(m.map(h => h.toLowerCase()))] : []; };

function auth(req, res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) { req.user = null; return next(); }
  const s = db.prepare('SELECT * FROM sessions WHERE token=?').get(token);
  if (!s || s.expires_at < Date.now()) { req.user = null; return next(); }
  req.user = db.prepare('SELECT * FROM users WHERE id=?').get(s.user_id) || null;
  next();
}
app.use(auth);
const requireAuth = (req, res, next) => req.user ? next() : res.status(401).json({ ok: false, error: 'Inicia sesión primero.' });
const requireOwner = (req, res, next) => {
  if (!req.user) return res.status(401).json({ ok: false, error: 'Inicia sesión primero.' });
  if (req.user.id !== getOwnerId()) return res.status(403).json({ ok: false, error: 'Solo el dueño de la página puede hacer eso.' });
  next();
};
function publicUser(u) {
  if (!u) return null;
  const ownerId = getOwnerId();
  return {
    id: u.id, name: u.name, photo: u.photo, description: u.description,
    verified: !!u.verified, isOwner: u.id === ownerId,
    followers: db.prepare('SELECT COUNT(*) c FROM follows WHERE followed_id=?').get(u.id).c,
    videos: db.prepare("SELECT COUNT(*) c FROM videos WHERE user_id=? AND visibility='public'").get(u.id).c,
    created_at: u.created_at
  };
}
function videoJSON(v, me) {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(v.user_id);
  const likes = db.prepare('SELECT COUNT(*) c FROM video_likes WHERE video_id=?').get(v.id).c;
  const comments = db.prepare('SELECT COUNT(*) c FROM comments WHERE video_id=?').get(v.id).c;
  return {
    id: v.id, title: v.title, description: v.description, category: v.category,
    tags: v.tags, visibility: v.visibility, file: '/uploads/' + v.file,
    thumbnail: v.thumbnail ? '/uploads/' + v.thumbnail : '', duration: v.duration,
    quality: v.quality, views: v.views, likes, comments, created_at: v.created_at,
    hashtags: extractHashtags(v.title + ' ' + v.description + ' ' + v.tags),
    engagement: v.views + likes * 5 + comments * 3,
    liked: me ? !!db.prepare('SELECT 1 FROM video_likes WHERE video_id=? AND user_id=?').get(v.id, me.id) : false,
    saved: me ? !!db.prepare('SELECT 1 FROM saved_videos WHERE video_id=? AND user_id=?').get(v.id, me.id) : false,
    uploader: publicUser(u)
  };
}
const canSeeVideo = (v, me) => v.visibility === 'public' || (me && me.id === v.user_id);

// ---------- auth ----------
app.post('/api/register', (req, res) => {
  const { name, email, password, birthdate } = req.body || {};
  if (!name || !email || !password || !birthdate) return res.json({ ok: false, error: 'Completa todos los campos.' });
  if (!isAdult(birthdate)) return res.json({ ok: false, error: 'Debes tener 18 años o más para registrarte.' });
  if (!validPassword(password)) return res.json({ ok: false, error: 'La contraseña debe tener mínimo 8 caracteres, con letras y números.' });
  const dup = db.prepare('SELECT 1 FROM users WHERE LOWER(name)=LOWER(?) OR LOWER(email)=LOWER(?)').get(name.trim(), email.trim());
  if (dup) {
    const nameTaken = db.prepare('SELECT 1 FROM users WHERE LOWER(name)=LOWER(?)').get(name.trim());
    return res.json({ ok: false, error: nameTaken ? 'Ese nombre ya está en uso por otro canal. Elige otro nombre.' : 'Ese correo ya está registrado.' });
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const handle = '@' + email.trim().toLowerCase().split('@')[0].replace(/[^a-z0-9._]/g, '');
  const r = db.prepare('INSERT INTO users(name,email,handle,password_hash,password_salt,birthdate,created_at) VALUES(?,?,?,?,?,?,?)')
    .run(name.trim(), email.trim().toLowerCase(), handle, hashPassword(password, salt), salt, birthdate, nowISO());
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(token, r.lastInsertRowid, Date.now() + 30 * 24 * 3600 * 1000);
  res.json({ ok: true, token, user: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(r.lastInsertRowid)) });
});

app.post('/api/login', (req, res) => {
  const { email, password } = req.body || {};
  const u = db.prepare('SELECT * FROM users WHERE LOWER(email)=LOWER(?)').get(String(email || '').trim());
  if (!u) return res.json({ ok: false, error: 'Correo o contraseña incorrectos.' });
  if (u.locked_until && u.locked_until > Date.now())
    return res.json({ ok: false, error: 'Cuenta bloqueada por intentos fallidos. Inténtalo en 15 minutos.' });
  if (hashPassword(password || '', u.password_salt) !== u.password_hash) {
    const fails = (u.failed_logins || 0) + 1;
    const locked = fails >= 5 ? Date.now() + 15 * 60 * 1000 : 0;
    db.prepare('UPDATE users SET failed_logins=?, locked_until=? WHERE id=?').run(fails, locked, u.id);
    return res.json({ ok: false, error: fails >= 5 ? 'Demasiados intentos. Cuenta bloqueada 15 minutos.' : 'Correo o contraseña incorrectos.' });
  }
  db.prepare('UPDATE users SET failed_logins=0, locked_until=0 WHERE id=?').run(u.id);
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(token, u.id, Date.now() + 30 * 24 * 3600 * 1000);
  res.json({ ok: true, token, user: publicUser(u) });
});

app.post('/api/logout', requireAuth, (req, res) => {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  db.prepare('DELETE FROM sessions WHERE token=?').run(token);
  res.json({ ok: true });
});
app.get('/api/me', (req, res) => res.json({ ok: true, user: req.user ? publicUser(req.user) : null, isOwner: req.user ? req.user.id === getOwnerId() : false, ownerExists: !!getOwnerId() }));

// ---------- videos ----------
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => cb(null, Date.now() + '-' + crypto.randomBytes(6).toString('hex') + path.extname(file.originalname || ''))
});
const upload = multer({
  storage,
  limits: { fileSize: 500 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.fieldname === 'video' && !file.mimetype.startsWith('video/')) return cb(new Error('El archivo debe ser un video.'));
    if (file.fieldname === 'thumbnail' && !file.mimetype.startsWith('image/')) return cb(new Error('La miniatura debe ser una imagen.'));
    cb(null, true);
  }
});
const ALLOWED_CATEGORIES = ['Entretenimiento', 'Música', 'Educación', 'Estilo de vida', 'Otros'];

app.post('/api/videos', requireAuth, upload.fields([{ name: 'video', maxCount: 1 }, { name: 'thumbnail', maxCount: 1 }]), (req, res) => {
  const { title, description, category, tags, visibility, duration, quality } = req.body || {};
  if (!req.files || !req.files.video) return res.json({ ok: false, error: 'Sube un archivo de video.' });
  if (!title || !title.trim()) return res.json({ ok: false, error: 'Ponle un título al video.' });
  const r = db.prepare('INSERT INTO videos(user_id,title,description,category,tags,visibility,file,thumbnail,duration,quality,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
    .run(req.user.id, title.trim(), description || '', ALLOWED_CATEGORIES.includes(category) ? category : 'Entretenimiento',
      tags || '', visibility === 'private' ? 'private' : 'public', req.files.video[0].filename,
      req.files.thumbnail ? req.files.thumbnail[0].filename : '', parseInt(duration, 10) || 0, quality || '720p', nowISO());
  res.json({ ok: true, video: videoJSON(db.prepare('SELECT * FROM videos WHERE id=?').get(r.lastInsertRowid), req.user) });
});

app.get('/api/videos', (req, res) => {
  const { sort = 'recent', q = '', hashtag = '', user_id = '', category = '' } = req.query;
  let rows = db.prepare('SELECT * FROM videos ORDER BY created_at DESC').all()
    .filter(v => canSeeVideo(v, req.user));
  if (user_id) rows = rows.filter(v => v.user_id === parseInt(user_id, 10));
  if (category) rows = rows.filter(v => v.category === category);
  if (q) { const s = q.toLowerCase(); rows = rows.filter(v => (v.title + ' ' + v.description + ' ' + (db.prepare('SELECT name FROM users WHERE id=?').get(v.user_id)?.name || '')).toLowerCase().includes(s)); }
  if (hashtag) { const h = hashtag.toLowerCase().replace(/^#/, ''); rows = rows.filter(v => extractHashtags(v.title + ' ' + v.description + ' ' + v.tags).includes('#' + h)); }
  const mapped = rows.map(v => videoJSON(v, req.user));
  if (sort === 'views') mapped.sort((a, b) => b.views - a.views);
  else if (sort === 'likes') mapped.sort((a, b) => b.likes - a.likes);
  else if (sort === 'trending') mapped.sort((a, b) => b.engagement - a.engagement);
  res.json({ ok: true, videos: mapped });
});
app.get('/api/videos/:id', (req, res) => {
  const v = db.prepare('SELECT * FROM videos WHERE id=?').get(req.params.id);
  if (!v || !canSeeVideo(v, req.user)) return res.status(404).json({ ok: false, error: 'Video no encontrado.' });
  res.json({ ok: true, video: videoJSON(v, req.user) });
});
app.post('/api/videos/:id/view', (req, res) => {
  const v = db.prepare('SELECT * FROM videos WHERE id=?').get(req.params.id);
  if (!v) return res.status(404).json({ ok: false });
  db.prepare('UPDATE videos SET views=views+1 WHERE id=?').run(v.id);
  res.json({ ok: true });
});
app.post('/api/videos/:id/like', requireAuth, (req, res) => {
  const v = db.prepare('SELECT * FROM videos WHERE id=?').get(req.params.id);
  if (!v) return res.status(404).json({ ok: false });
  const has = db.prepare('SELECT 1 FROM video_likes WHERE video_id=? AND user_id=?').get(v.id, req.user.id);
  if (has) db.prepare('DELETE FROM video_likes WHERE video_id=? AND user_id=?').run(v.id, req.user.id);
  else db.prepare('INSERT INTO video_likes VALUES(?,?)').run(v.id, req.user.id);
  res.json({ ok: true, liked: !has });
});
app.post('/api/videos/:id/save', requireAuth, (req, res) => {
  const v = db.prepare('SELECT * FROM videos WHERE id=?').get(req.params.id);
  if (!v) return res.status(404).json({ ok: false });
  const has = db.prepare('SELECT 1 FROM saved_videos WHERE video_id=? AND user_id=?').get(v.id, req.user.id);
  if (has) db.prepare('DELETE FROM saved_videos WHERE video_id=? AND user_id=?').run(v.id, req.user.id);
  else db.prepare('INSERT INTO saved_videos VALUES(?,?)').run(v.id, req.user.id);
  res.json({ ok: true, saved: !has });
});
app.get('/api/saved', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT v.* FROM videos v JOIN saved_videos s ON s.video_id=v.id WHERE s.user_id=? ORDER BY v.created_at DESC').all(req.user.id);
  res.json({ ok: true, videos: rows.map(v => videoJSON(v, req.user)) });
});
app.get('/api/trending', (req, res) => {
  const rows = db.prepare('SELECT * FROM videos ORDER BY created_at DESC').all().filter(v => canSeeVideo(v, req.user));
  const mapped = rows.map(v => videoJSON(v, req.user)).sort((a, b) => b.engagement - a.engagement).slice(0, 10);
  const tags = {};
  rows.forEach(v => videoJSON(v, req.user).hashtags.forEach(h => { tags[h] = (tags[h] || 0) + 1; }));
  const trendingTags = Object.entries(tags).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([tag, count]) => ({ tag, count }));
  res.json({ ok: true, videos: mapped, hashtags: trendingTags });
});

// ---------- channels / follows ----------
app.get('/api/channels', (req, res) => {
  const users = db.prepare('SELECT * FROM users ORDER BY created_at ASC').all();
  const list = users.map(u => {
    const p = publicUser(u);
    p.totalViews = db.prepare("SELECT COALESCE(SUM(views),0) s FROM videos WHERE user_id=? AND visibility='public'").get(u.id).s;
    return p;
  }).sort((a, b) => b.followers - a.followers);
  res.json({ ok: true, channels: list });
});
app.get('/api/channels/:id', (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(req.params.id);
  if (!u) return res.status(404).json({ ok: false });
  const p = publicUser(u);
  p.isFollowing = req.user ? !!db.prepare('SELECT 1 FROM follows WHERE follower_id=? AND followed_id=?').get(req.user.id, u.id) : false;
  p.followersList = db.prepare('SELECT u.* FROM users u JOIN follows f ON f.follower_id=u.id WHERE f.followed_id=?').all(u.id).map(publicUser);
  p.totalViews = db.prepare("SELECT COALESCE(SUM(views),0) s FROM videos WHERE user_id=? AND visibility='public'").get(u.id).s;
  p.totalLikes = db.prepare("SELECT COUNT(*) c FROM video_likes l JOIN videos v ON v.id=l.video_id WHERE v.user_id=? AND v.visibility='public'").get(u.id).c;
  p.totalComments = db.prepare("SELECT COUNT(*) c FROM comments c JOIN videos v ON v.id=c.video_id WHERE v.user_id=? AND v.visibility='public'").get(u.id).c;
  res.json({ ok: true, channel: p });
});
app.post('/api/channels/:id/follow', requireAuth, (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (id === req.user.id) return res.json({ ok: false, error: 'No puedes seguirte a ti mismo.' });
  const has = db.prepare('SELECT 1 FROM follows WHERE follower_id=? AND followed_id=?').get(req.user.id, id);
  if (has) db.prepare('DELETE FROM follows WHERE follower_id=? AND followed_id=?').run(req.user.id, id);
  else db.prepare('INSERT INTO follows VALUES(?,?,?)').run(req.user.id, id, nowISO());
  res.json({ ok: true, following: !has });
});
app.post('/api/channel/edit', requireAuth, upload.single('photo'), (req, res) => {
  const { name, description } = req.body || {};
  if (name && name.trim().toLowerCase() !== req.user.name.toLowerCase()) {
    const dup = db.prepare('SELECT 1 FROM users WHERE LOWER(name)=LOWER(?) AND id<>?').get(name.trim(), req.user.id);
    if (dup) return res.json({ ok: false, error: 'Ese nombre ya está en uso por otro canal. Elige otro nombre.' });
  }
  db.prepare('UPDATE users SET name=COALESCE(?,name), description=COALESCE(?,description), photo=COALESCE(?,photo) WHERE id=?')
    .run(name && name.trim() ? name.trim() : null, description ?? null, req.file ? req.file.filename : null, req.user.id);
  res.json({ ok: true, user: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id)) });
});

// ---------- comments ----------
app.get('/api/videos/:id/comments', (req, res) => {
  const v = db.prepare('SELECT * FROM videos WHERE id=?').get(req.params.id);
  if (!v || !canSeeVideo(v, req.user)) return res.status(404).json({ ok: false });
  const rows = db.prepare('SELECT * FROM comments WHERE video_id=? ORDER BY created_at ASC').all(v.id);
  const map = c => {
    const u = db.prepare('SELECT * FROM users WHERE id=?').get(c.user_id);
    return { id: c.id, parent_id: c.parent_id, text: c.text, created_at: c.created_at,
      likes: db.prepare('SELECT COUNT(*) c FROM comment_likes WHERE comment_id=?').get(c.id).c,
      liked: req.user ? !!db.prepare('SELECT 1 FROM comment_likes WHERE comment_id=? AND user_id=?').get(c.id, req.user.id) : false,
      user: publicUser(u), replies: rows.filter(r => r.parent_id === c.id).map(map) };
  };
  res.json({ ok: true, comments: rows.filter(c => !c.parent_id).map(map) });
});
app.post('/api/videos/:id/comments', requireAuth, (req, res) => {
  const { text, parent_id } = req.body || {};
  if (!text || !text.trim()) return res.json({ ok: false, error: 'Escribe un comentario.' });
  const r = db.prepare('INSERT INTO comments(video_id,user_id,parent_id,text,created_at) VALUES(?,?,?,?,?)')
    .run(req.params.id, req.user.id, parent_id || null, text.trim(), nowISO());
  res.json({ ok: true, id: r.lastInsertRowid });
});
app.post('/api/comments/:id/like', requireAuth, (req, res) => {
  const has = db.prepare('SELECT 1 FROM comment_likes WHERE comment_id=? AND user_id=?').get(req.params.id, req.user.id);
  if (has) db.prepare('DELETE FROM comment_likes WHERE comment_id=? AND user_id=?').run(req.params.id, req.user.id);
  else db.prepare('INSERT INTO comment_likes VALUES(?,?)').run(req.params.id, req.user.id);
  res.json({ ok: true, liked: !has });
});
app.delete('/api/comments/:id', requireAuth, (req, res) => {
  const c = db.prepare('SELECT * FROM comments WHERE id=?').get(req.params.id);
  if (!c) return res.status(404).json({ ok: false });
  const v = db.prepare('SELECT * FROM videos WHERE id=?').get(c.video_id);
  const allowed = c.user_id === req.user.id || (v && v.user_id === req.user.id) || req.user.id === getOwnerId();
  if (!allowed) return res.status(403).json({ ok: false, error: 'No puedes borrar este comentario.' });
  db.prepare('DELETE FROM comments WHERE id=? OR parent_id=?').run(c.id, c.id);
  res.json({ ok: true });
});

// ---------- verificación ----------
app.post('/api/verification/request', requireAuth, (req, res) => {
  if (req.user.verified) return res.json({ ok: false, error: 'Tu cuenta ya está verificada.' });
  db.prepare("INSERT INTO verification_requests(user_id,status,created_at) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET status='pending'").run(req.user.id, 'pending', nowISO());
  res.json({ ok: true });
});
app.get('/api/verification/requests', requireOwner, (req, res) => {
  const rows = db.prepare("SELECT * FROM verification_requests WHERE status='pending'").all();
  res.json({ ok: true, requests: rows.map(r => ({ ...r, user: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(r.user_id)) })) });
});
app.post('/api/verification/:id/approve', requireOwner, (req, res) => {
  const r = db.prepare('SELECT * FROM verification_requests WHERE id=?').get(req.params.id);
  if (!r) return res.status(404).json({ ok: false });
  db.prepare('UPDATE users SET verified=1 WHERE id=?').run(r.user_id);
  db.prepare("UPDATE verification_requests SET status='approved' WHERE id=?").run(r.id);
  res.json({ ok: true });
});
app.post('/api/verification/:id/reject', requireOwner, (req, res) => {
  db.prepare("UPDATE verification_requests SET status='rejected' WHERE id=?").run(req.params.id);
  res.json({ ok: true });
});

// ---------- anuncios (solo el dueño) ----------
app.get('/api/ads', (req, res) => {
  // Lo que ve el público: solo si hay código configurado (para mostrar el anuncio real).
  res.json({ ok: true, hasAds: !!getSetting('exoclick_code'), code: getSetting('exoclick_code'), publisherId: getSetting('publisher_id') });
});
app.get('/api/ads/config', requireOwner, (req, res) => {
  res.json({ ok: true, code: getSetting('exoclick_code'), publisherId: getSetting('publisher_id'), ownerId: getOwnerId() });
});
app.post('/api/ads/config', requireAuth, (req, res) => {
  const ownerId = getOwnerId();
  if (ownerId && ownerId !== req.user.id) return res.status(403).json({ ok: false, error: 'Solo el dueño de la página puede cambiar los anuncios.' });
  if (!ownerId) setSetting('owner_user_id', String(req.user.id)); // la primera cuenta que guarda la config queda como dueña
  setSetting('exoclick_code', req.body.code || '');
  setSetting('publisher_id', req.body.publisherId || '');
  res.json({ ok: true, isOwner: true });
});
app.get('/api/stats', requireOwner, (req, res) => {
  res.json({ ok: true, stats: {
    users: db.prepare('SELECT COUNT(*) c FROM users').get().c,
    videos: db.prepare('SELECT COUNT(*) c FROM videos').get().c,
    views: db.prepare('SELECT COALESCE(SUM(views),0) s FROM videos').get().s,
    likes: db.prepare('SELECT COUNT(*) c FROM video_likes').get().c,
    comments: db.prepare('SELECT COUNT(*) c FROM comments').get().c
  }});
});

// ---------- copia de seguridad diaria (solo el dueño la puede descargar) ----------
const BACKUP_DIR = path.join(__dirname, 'data', 'backups');
fs.mkdirSync(BACKUP_DIR, { recursive: true });
function makeBackup() {
  const tables = ['users','sessions','videos','video_likes','saved_videos','follows','comments','comment_likes','verification_requests','settings'];
  const data = { app: 'DSXxx', date: new Date().toISOString(), tables: {} };
  for (const t of tables) { try { data.tables[t] = db.prepare(`SELECT * FROM ${t}`).all(); } catch (e) { data.tables[t] = []; } }
  const day = new Date().toISOString().slice(0, 10);
  const file = path.join(BACKUP_DIR, `backup-${day}.json`);
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
  // guardar solo los últimos 7 días
  try { fs.readdirSync(BACKUP_DIR).filter(f => f.startsWith('backup-')).sort().slice(0, -7).forEach(f => fs.unlinkSync(path.join(BACKUP_DIR, f))); } catch (e) {}
  return file;
}
makeBackup();
setInterval(makeBackup, 60 * 60 * 1000); // revisar cada hora; si cambió el día, crea la copia de ese día
app.get('/api/backup', requireOwner, (req, res) => {
  const file = makeBackup();
  res.download(file, path.basename(file));
});
app.post('/api/restore', (req, res, next) => {
  // Si la base se borró al actualizar, todavía no hay dueño: deja restaurar a cualquier cuenta con sesión.
  if (!getOwnerId()) return next();
  return requireOwner(req, res, next);
}, (req, res) => {
  const data = req.body && req.body.tables ? req.body : null;
  if (!data) return res.status(400).json({ ok: false, error: 'Archivo de copia no válido.' });
  const tables = ['users','sessions','videos','video_likes','saved_videos','follows','comments','comment_likes','verification_requests','settings'];
  try {
    for (const t of tables) {
      const rows = data.tables[t] || [];
      for (const r of rows) {
        const cols = Object.keys(r); if (!cols.length) continue;
        const placeholders = cols.map(() => '?').join(',');
        db.prepare(`INSERT OR REPLACE INTO ${t} (${cols.join(',')}) VALUES (${placeholders})`).run(...cols.map(c => r[c]));
      }
    }
    makeBackup();
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ ok: false, error: 'No se pudo restaurar: ' + e.message }); }
});
app.get('/api/backups', requireOwner, (req, res) => {
  const list = fs.readdirSync(BACKUP_DIR).filter(f => f.startsWith('backup-')).sort().reverse();
  res.json({ ok: true, backups: list });
});

app.use((err, req, res, next) => { console.error(err); res.status(400).json({ ok: false, error: err.message || 'Error en el servidor.' }); });
app.listen(PORT, () => console.log('DSXxx en http://localhost:' + PORT));
