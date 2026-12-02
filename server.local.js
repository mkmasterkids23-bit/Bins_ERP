const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('node:crypto');
const { IncomingForm } = require('formidable');
const { hashPassword, validatePassword, verifyPassword } = require('./api/_lib/admin-auth');
const PORT = 8080;
const DIR = __dirname;
const SETTINGS_FILE = process.env.SITE_SETTINGS_FILE || path.join(DIR, 'data', 'site-settings.json');
const UPLOADS_DIR = path.join(DIR, 'uploads');
const CREDENTIALS_FILE = process.env.ADMIN_CREDENTIALS_FILE || path.join(DIR, 'data', 'admin-credentials.json');
const SESSION_COOKIE = 'bins_admin_session';
const activeSessions = {};
function ensureDataDir() {
  const d = path.join(DIR, 'data');
  if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
  if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}
function readJSONFile(file, fallback) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; } }
function writeJSONFile(file, data) { fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8'); }
function sendJSON(res, status, data) { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(data)); }
function parseBody(req) { return new Promise((resolve, reject) => { let b = ''; req.on('data', c => b += c); req.on('end', () => { try { resolve(JSON.parse(b)); } catch { resolve(b); } }); req.on('error', reject); }); }
function getToken(req) { const c = req.headers.cookie || ''; const m = c.match(/(?:^|; )bins_admin_session=([^;]+)/); return m ? m[1] : null; }
function setCookie(res, token, maxAge = 28800) { res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${token || ''}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`); }
function createSession() { const t = crypto.randomBytes(32).toString('base64url'); activeSessions[t] = { exp: Date.now() + 28800000 }; return t; }
function validSession(t) { const s = activeSessions[t]; return Boolean(s && s.exp > Date.now()); }
function delSession(t) { delete activeSessions[t]; }
function cleanup() { const n = Date.now(); for (const [t, s] of Object.entries(activeSessions)) if (s.exp <= n) delete activeSessions[t]; }
function readSettings() { return readJSONFile(SETTINGS_FILE, {}); }
function writeSettings(d) { writeJSONFile(SETTINGS_FILE, d); }
async function getPasswordHash() {
  const credentials = readJSONFile(CREDENTIALS_FILE, null);
  if (credentials && typeof credentials.passwordHash === 'string') return credentials.passwordHash;
  if (!validatePassword(process.env.ADMIN_PASSWORD)) return null;
  const passwordHash = await hashPassword(process.env.ADMIN_PASSWORD);
  ensureDataDir();
  writeJSONFile(CREDENTIALS_FILE, { passwordHash, createdAt: new Date().toISOString() });
  return passwordHash;
}
const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.json': 'application/json' };
function handleUpload(req) {
  return new Promise((resolve, reject) => {
    if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    const ct = req.headers['content-type'] || '';
    if (ct.includes('multipart/form-data')) {
      const form = new IncomingForm({ uploadDir: UPLOADS_DIR, keepExtensions: true, multiples: false });
      form.parse(req, (err, fields, files) => {
        if (err) return reject(err);
        const uploaded = files.file;
        const f = Array.isArray(uploaded) ? uploaded[0] : uploaded;
        if (!f) return reject(new Error('No file uploaded'));
        const ext = path.extname(f.originalFilename || f.filepath);
        const name = Date.now() + ext;
        const np = path.join(UPLOADS_DIR, name);
        fs.renameSync(f.filepath, np);
        resolve('uploads/' + name);
      });
    } else {
      let body = [];
      req.on('data', c => body.push(c));
      req.on('end', () => {
        const buf = Buffer.concat(body);
        const ext = ct.includes('png') ? '.png' : ct.includes('jpeg') || ct.includes('jpg') ? '.jpg' : ct.includes('svg') ? '.svg' : ct.includes('webp') ? '.webp' : '.bin';
        const name = Date.now() + ext;
        const np = path.join(UPLOADS_DIR, name);
        fs.writeFileSync(np, buf);
        resolve('uploads/' + name);
      });
    }
  });
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://' + req.headers.host);
  const pathname = url.pathname;
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  if (pathname === '/api/login' && req.method === 'POST') {
    try {
      const body = await parseBody(req);
      if (!body || typeof body.password !== 'string' || body.password.length === 0) {
        return sendJSON(res, 400, { success: false, error: 'Enter a password.' });
      }
      const passwordHash = await getPasswordHash();
      if (!passwordHash) {
        return sendJSON(res, 503, { success: false, error: 'Set a unique ADMIN_PASSWORD of at least 14 characters.' });
      }
      if (!await verifyPassword(body.password, passwordHash)) {
        return sendJSON(res, 401, { success: false, error: 'Invalid password. Try again.' });
      }
      const t = createSession();
      setCookie(res, t);
      return sendJSON(res, 200, { success: true });
    } catch { return sendJSON(res, 500, { success: false, error: 'Login failed.' }); }
  }

  // SESSION CHECK
  if (pathname === '/api/admin/session' && req.method === 'GET') {
    const t = getToken(req);
    cleanup();
    if (!t || !validSession(t)) return sendJSON(res, 401, { success: false, error: 'Not signed in.' });
    return sendJSON(res, 200, { success: true });
  }

  // LOGOUT
  if (pathname === '/api/admin/logout' && req.method === 'POST') {
    const t = getToken(req);
    if (t) delSession(t);
    setCookie(res, '', 0);
    return sendJSON(res, 200, { success: true });
  }

  if (pathname === '/api/admin/change-password' && req.method === 'POST') {
    try {
      const token = getToken(req);
      if (!token || !validSession(token)) {
        return sendJSON(res, 401, { success: false, error: 'Authentication required.' });
      }
      const body = await parseBody(req);
      if (!body || typeof body !== 'object' ||
          !validatePassword(body.newPassword)) {
        return sendJSON(res, 400, { success: false, error: 'Use a unique password between 14 and 128 characters.' });
      }
      const passwordHash = await getPasswordHash();
      if (!passwordHash || !await verifyPassword(body.currentPassword, passwordHash)) {
        return sendJSON(res, 401, { success: false, error: 'Current password is incorrect.' });
      }
      if (await verifyPassword(body.newPassword, passwordHash)) {
        return sendJSON(res, 400, { success: false, error: 'Choose a password you have not used here.' });
      }

      ensureDataDir();
      writeJSONFile(CREDENTIALS_FILE, {
        passwordHash: await hashPassword(body.newPassword),
        createdAt: new Date().toISOString(),
      });
      for (const activeToken of Object.keys(activeSessions)) delSession(activeToken);
      const newToken = createSession();
      setCookie(res, newToken);
      return sendJSON(res, 200, { success: true });
    } catch { return sendJSON(res, 503, { success: false, error: 'Password service is temporarily unavailable.' }); }
  }

  // PROTECTED API
  if (pathname.startsWith('/api/') && !(pathname === '/api/settings' && req.method === 'GET')) {
    const t = getToken(req);
    cleanup();
    if (!t || !validSession(t)) return sendJSON(res, 401, { success: false, error: 'Not signed in.' });
  }

  // Settings
  if (pathname === '/api/settings' && req.method === 'GET') {
    return sendJSON(res, 200, readSettings());
  }
  if (pathname === '/api/settings' && req.method === 'POST') {
    const body = await parseBody(req);
    const cur = readSettings();
    const merged = Object.assign({}, cur, body);
    writeSettings(merged);
    return sendJSON(res, 200, { success: true, settings: merged });
  }
  if (pathname === '/api/settings/update' && req.method === 'POST') {
    const body = await parseBody(req);
    const s = readSettings();
    if (body.key && body.value !== undefined) {
      const keys = body.key.split('.');
      let o = s;
      for (let i = 0; i < keys.length - 1; i++) { if (!o[keys[i]]) o[keys[i]] = {}; o = o[keys[i]]; }
      o[keys[keys.length - 1]] = body.value;
      writeSettings(s);
    }
    return sendJSON(res, 200, { success: true, settings: s });
  }
  if (pathname === '/api/nav/add' && req.method === 'POST') {
    const body = await parseBody(req);
    const s = readSettings();
    if (!s.navItems) s.navItems = [];
    s.navItems.push({ label: body.label, href: body.href });
    writeSettings(s);
    return sendJSON(res, 200, { success: true, navItems: s.navItems });
  }
  if (pathname === '/api/nav/update' && req.method === 'POST') {
    const body = await parseBody(req);
    const s = readSettings();
    if (s.navItems && s.navItems[body.index] !== undefined) {
      s.navItems[body.index] = { label: body.label, href: body.href };
      writeSettings(s);
    }
    return sendJSON(res, 200, { success: true, navItems: s.navItems });
  }
  if (pathname === '/api/nav/delete' && req.method === 'POST') {
    const body = await parseBody(req);
    const s = readSettings();
    if (s.navItems && body.index !== undefined) { s.navItems.splice(body.index, 1); writeSettings(s); }
    return sendJSON(res, 200, { success: true, navItems: s.navItems });
  }
  if (pathname === '/api/upload' && req.method === 'POST') {
    try { const fp = await handleUpload(req); return sendJSON(res, 200, { success: true, path: fp }); }
    catch (e) { return sendJSON(res, 500, { success: false, error: e.message }); }
  }
  if (pathname === '/api/upload/delete' && req.method === 'POST') {
    const body = await parseBody(req);
    if (body.path) { const fp = path.join(DIR, body.path); if (fs.existsSync(fp)) fs.unlinkSync(fp); }
    return sendJSON(res, 200, { success: true });
  }

  // STATIC FILES
  let fp = path.join(DIR, pathname === '/' ? 'index.html' : pathname);
  const ext = path.extname(fp).toLowerCase();
  const ct = MIME[ext] || 'application/octet-stream';
  fs.readFile(fp, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not Found'); return; }
    res.writeHead(200, { 'Content-Type': ct }); res.end(data);
  });
});

server.listen(PORT, () => { console.log('Server running at http://localhost:' + PORT); });
