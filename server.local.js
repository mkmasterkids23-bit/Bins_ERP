const http = require('http');
const fs = require('fs');
const path = require('path');
const { IncomingForm } = require('formidable');

const PORT = 8080;
const DIR = __dirname;
const ADMIN_PASSWORD = 'admin123';
const SETTINGS_FILE = path.join(DIR, 'data', 'site-settings.json');
const UPLOADS_DIR = path.join(DIR, 'uploads');

const MIME = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
};

function readSettings() {
  try {
    return JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
  } catch {
    return {};
  }
}

function writeSettings(data) {
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(data, null, 2), 'utf8');
}

function sendJSON(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(JSON.stringify(data));
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try { resolve(JSON.parse(body)); }
      catch { resolve(body); }
    });
    req.on('error', reject);
  });
}

function handleUpload(req) {
  return new Promise((resolve, reject) => {
    if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

    const contentType = req.headers['content-type'] || '';
    if (contentType.includes('multipart/form-data')) {
      const form = new IncomingForm({
        uploadDir: UPLOADS_DIR,
        keepExtensions: true,
        multiples: false,
      });
      form.parse(req, (err, fields, files) => {
        if (err) return reject(err);
        const file = files.file ? files.file[0] : null;
        if (!file) return reject(new Error('No file uploaded'));
        const ext = path.extname(file.originalFilename || file.filepath);
        const newName = Date.now() + ext;
        const newPath = path.join(UPLOADS_DIR, newName);
        fs.renameSync(file.filepath, newPath);
        resolve('uploads/' + newName);
      });
    } else {
      let body = [];
      req.on('data', chunk => body.push(chunk));
      req.on('end', () => {
        const buf = Buffer.concat(body);
        const ext = contentType.includes('png') ? '.png' :
                    contentType.includes('jpeg') || contentType.includes('jpg') ? '.jpg' :
                    contentType.includes('svg') ? '.svg' :
                    contentType.includes('webp') ? '.webp' : '.bin';
        const newName = Date.now() + ext;
        const newPath = path.join(UPLOADS_DIR, newName);
        fs.writeFileSync(newPath, buf);
        resolve('uploads/' + newName);
      });
    }
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const pathname = url.pathname;

  // CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  // === API ROUTES ===

  // Login
  if (pathname === '/api/login' && req.method === 'POST') {
    const body = await parseBody(req);
    if (body.password === ADMIN_PASSWORD) {
      sendJSON(res, 200, { success: true, token: 'admin-token-' + Date.now() });
    } else {
      sendJSON(res, 401, { success: false, error: 'Invalid password' });
    }
    return;
  }

  // Get settings
  if (pathname === '/api/settings' && req.method === 'GET') {
    sendJSON(res, 200, readSettings());
    return;
  }

  // Save settings
  if (pathname === '/api/settings' && req.method === 'POST') {
    const body = await parseBody(req);
    const current = readSettings();
    const merged = { ...current, ...body };
    writeSettings(merged);
    sendJSON(res, 200, { success: true, settings: merged });
    return;
  }

  // Update specific setting
  if (pathname === '/api/settings/update' && req.method === 'POST') {
    const body = await parseBody(req);
    const settings = readSettings();
    if (body.key && body.value !== undefined) {
      const keys = body.key.split('.');
      let obj = settings;
      for (let i = 0; i < keys.length - 1; i++) {
        if (!obj[keys[i]]) obj[keys[i]] = {};
        obj = obj[keys[i]];
      }
      obj[keys[keys.length - 1]] = body.value;
      writeSettings(settings);
    }
    sendJSON(res, 200, { success: true, settings });
    return;
  }

  // Add nav item
  if (pathname === '/api/nav/add' && req.method === 'POST') {
    const body = await parseBody(req);
    const settings = readSettings();
    if (!settings.navItems) settings.navItems = [];
    settings.navItems.push({ label: body.label, href: body.href });
    writeSettings(settings);
    sendJSON(res, 200, { success: true, navItems: settings.navItems });
    return;
  }

  // Update nav item
  if (pathname === '/api/nav/update' && req.method === 'POST') {
    const body = await parseBody(req);
    const settings = readSettings();
    if (settings.navItems && settings.navItems[body.index]) {
      settings.navItems[body.index] = { label: body.label, href: body.href };
      writeSettings(settings);
    }
    sendJSON(res, 200, { success: true, navItems: settings.navItems });
    return;
  }

  // Delete nav item
  if (pathname === '/api/nav/delete' && req.method === 'POST') {
    const body = await parseBody(req);
    const settings = readSettings();
    if (settings.navItems && body.index !== undefined) {
      settings.navItems.splice(body.index, 1);
      writeSettings(settings);
    }
    sendJSON(res, 200, { success: true, navItems: settings.navItems });
    return;
  }

  // Upload file
  if (pathname === '/api/upload' && req.method === 'POST') {
    try {
      const filePath = await handleUpload(req);
      sendJSON(res, 200, { success: true, path: filePath });
    } catch (err) {
      sendJSON(res, 500, { success: false, error: err.message });
    }
    return;
  }

  // Delete uploaded file
  if (pathname === '/api/upload/delete' && req.method === 'POST') {
    const body = await parseBody(req);
    if (body.path) {
      const fullPath = path.join(DIR, body.path);
      if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
    }
    sendJSON(res, 200, { success: true });
    return;
  }

  // === STATIC FILES ===
  let filePath = path.join(DIR, pathname === '/' ? 'index.html' : pathname);
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME[ext] || 'application/octet-stream';

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(data);
  });
});

server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
