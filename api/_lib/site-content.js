const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const { IncomingForm } = require('formidable');
const {
  getPool,
  isSameOrigin,
  readJsonBody,
  requireAdmin,
  sendJSON,
} = require('./admin-auth');

const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set([
  'image/gif',
  'image/jpeg',
  'image/png',
  'image/svg+xml',
  'image/webp',
  'image/x-icon',
  'image/vnd.microsoft.icon',
]);

async function settings(req, res) {
  if (req.method === 'GET') {
    try {
      const result = await getPool().query(
        'SELECT settings FROM site_settings WHERE singleton = 1'
      );
      return sendJSON(res, 200, result.rows[0] ? result.rows[0].settings : {});
    } catch {
      console.error('Site settings could not be loaded.');
      return sendJSON(res, 503, { success: false, error: 'Site settings are temporarily unavailable.' });
    }
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return sendJSON(res, 405, { success: false, error: 'Method not allowed.' });
  }
  if (!isSameOrigin(req)) return sendJSON(res, 403, { success: false, error: 'Request origin is not allowed.' });
  if (!await requireAdmin(req, res)) return;

  let body;
  try {
    body = await readJsonBody(req, 1024 * 1024);
  } catch {
    return sendJSON(res, 400, { success: false, error: 'Settings must be valid JSON under 1 MB.' });
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return sendJSON(res, 400, { success: false, error: 'Settings must be a JSON object.' });
  }

  try {
    const result = await getPool().query(
      `INSERT INTO site_settings (singleton, settings)
       VALUES (1, $1::jsonb)
       ON CONFLICT (singleton) DO UPDATE
       SET settings = site_settings.settings || EXCLUDED.settings, updated_at = now()
       RETURNING settings`,
      [JSON.stringify(body)]
    );
    return sendJSON(res, 200, { success: true, settings: result.rows[0].settings });
  } catch {
    console.error('Site settings could not be saved.');
    return sendJSON(res, 503, { success: false, error: 'Site settings could not be saved.' });
  }
}

function parseUpload(req) {
  return new Promise((resolve, reject) => {
    const form = new IncomingForm({
      maxFiles: 1,
      maxFileSize: MAX_UPLOAD_BYTES,
      multiples: false,
    });
    form.parse(req, (error, fields, files) => {
      if (error) return reject(error);
      const uploaded = files.file;
      const file = Array.isArray(uploaded) ? uploaded[0] : uploaded;
      if (!file) return reject(Object.assign(new Error('Choose an image to upload.'), { statusCode: 400 }));
      resolve(file);
    });
  });
}

async function upload(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJSON(res, 405, { success: false, error: 'Method not allowed.' });
  }
  if (!isSameOrigin(req)) return sendJSON(res, 403, { success: false, error: 'Request origin is not allowed.' });
  if (!await requireAdmin(req, res)) return;

  let file;
  try {
    file = await parseUpload(req);
    if (file.size > MAX_UPLOAD_BYTES || !ALLOWED_IMAGE_TYPES.has(file.mimetype)) {
      return sendJSON(res, 400, { success: false, error: 'Upload a supported image no larger than 3 MB.' });
    }
    const content = await fs.readFile(file.filepath);
    const id = crypto.randomUUID();
    await getPool().query(
      'INSERT INTO site_uploads (id, content_type, content) VALUES ($1, $2, $3)',
      [id, file.mimetype, content]
    );
    return sendJSON(res, 200, { success: true, path: `/api/uploads/${id}` });
  } catch (error) {
    console.error('Site image could not be uploaded.');
    const status = error.httpCode === 413 || error.code === 1009 ||
      error.code === 'LIMIT_FILE_SIZE' ? 413 : error.statusCode || 503;
    return sendJSON(res, status, {
      success: false,
      error: status === 413
        ? 'Image must be no larger than 3 MB.'
        : status === 400 ? error.message : 'Image upload is temporarily unavailable.',
    });
  } finally {
    if (file && file.filepath) await fs.unlink(file.filepath).catch(() => {});
  }
}

async function getUpload(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return sendJSON(res, 405, { success: false, error: 'Method not allowed.' });
  }
  const id = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id || '')) {
    return sendJSON(res, 404, { success: false, error: 'Image not found.' });
  }

  try {
    const result = await getPool().query(
      'SELECT content_type, content FROM site_uploads WHERE id = $1',
      [id]
    );
    if (!result.rows.length) return sendJSON(res, 404, { success: false, error: 'Image not found.' });
    res.statusCode = 200;
    res.setHeader('Content-Type', result.rows[0].content_type);
    res.setHeader('Content-Length', result.rows[0].content.length);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.end(req.method === 'HEAD' ? undefined : result.rows[0].content);
  } catch {
    console.error('Site image could not be loaded.');
    return sendJSON(res, 503, { success: false, error: 'Image is temporarily unavailable.' });
  }
}

module.exports = { getUpload, settings, upload };
