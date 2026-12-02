const crypto = require('node:crypto');
const { Pool } = require('pg');
const { attachDatabasePool } = require('@vercel/functions');

const SESSION_TTL_SECONDS = 8 * 60 * 60;
const PASSWORD_MIN_LENGTH = 14;
const PASSWORD_MAX_LENGTH = 128;
const SECURE_COOKIE = '__Host-bins_admin_session';
const LOCAL_COOKIE = 'bins_admin_session';
let pool;

function getPool() {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is not configured.');
  }

  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 5,
      idleTimeoutMillis: 10000,
    });
    if (process.env.VERCEL) attachDatabasePool(pool);
  }

  return pool;
}

function validatePassword(password) {
  if (typeof password !== 'string' || password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) {
    return false;
  }
  const normalized = password.toLowerCase();
  return !['admin123', 'password', 'qwerty'].some((weakValue) => normalized.includes(weakValue));
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, {
      N: 16384,
      r: 8,
      p: 1,
      maxmem: 64 * 1024 * 1024,
    }, (error, derivedKey) => {
      if (error) return reject(error);
      resolve(`scrypt$16384$8$1$${salt.toString('hex')}$${derivedKey.toString('hex')}`);
    });
  });
}

function verifyPassword(password, encodedHash) {
  if (typeof password !== 'string' || typeof encodedHash !== 'string') return Promise.resolve(false);
  const [algorithm, n, r, p, saltHex, keyHex] = encodedHash.split('$');
  if (algorithm !== 'scrypt' || n !== '16384' || r !== '8' || p !== '1' ||
      !/^[a-f0-9]{32}$/i.test(saltHex || '') || !/^[a-f0-9]{128}$/i.test(keyHex || '')) {
    return Promise.resolve(false);
  }

  const salt = Buffer.from(saltHex, 'hex');
  const expectedKey = Buffer.from(keyHex, 'hex');
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, expectedKey.length, {
      N: 16384,
      r: 8,
      p: 1,
      maxmem: 64 * 1024 * 1024,
    }, (error, derivedKey) => {
      if (error) return reject(error);
      resolve(crypto.timingSafeEqual(expectedKey, derivedKey));
    });
  });
}

function getCookieName(req) {
  const isSecure = process.env.VERCEL_ENV === 'production' ||
    req.headers['x-forwarded-proto'] === 'https' ||
    Boolean(req.socket && req.socket.encrypted);
  return isSecure ? SECURE_COOKIE : LOCAL_COOKIE;
}

function getSessionToken(req) {
  const cookies = (req.headers.cookie || '').split(';');
  for (const cookie of cookies) {
    const separator = cookie.indexOf('=');
    if (separator < 0) continue;
    const name = cookie.slice(0, separator).trim();
    if (name === SECURE_COOKIE || name === LOCAL_COOKIE) {
      return cookie.slice(separator + 1).trim();
    }
  }
  return null;
}

function sessionCookie(req, token, maxAge = SESSION_TTL_SECONDS) {
  const name = getCookieName(req);
  const secure = name === SECURE_COOKIE ? '; Secure' : '';
  return `${name}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

function hashSessionToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function sendJSON(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

function isSameOrigin(req) {
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

async function readJsonBody(req, maxBytes = 8192) {
  if (req.body !== undefined) {
    const body = typeof req.body === 'string' || Buffer.isBuffer(req.body)
      ? JSON.parse(req.body.toString())
      : req.body;
    if (Buffer.byteLength(JSON.stringify(body)) > maxBytes) {
      throw new Error('Request body is too large.');
    }
    return body;
  }

  let body = '';
  for await (const chunk of req) {
    body += chunk.toString();
    if (body.length > maxBytes) throw new Error('Request body is too large.');
  }
  return JSON.parse(body);
}

async function getPasswordHash(database) {
  let result = await database.query(
    'SELECT password_hash FROM admin_auth_credentials WHERE singleton = 1'
  );
  if (result.rows.length) return result.rows[0].password_hash;

  const initialPassword = process.env.ADMIN_PASSWORD;
  if (!validatePassword(initialPassword)) {
    throw new Error(`Set a unique ADMIN_PASSWORD of at least ${PASSWORD_MIN_LENGTH} characters in Vercel.`);
  }
  const initialHash = await hashPassword(initialPassword);
  await database.query(
    'INSERT INTO admin_auth_credentials (singleton, password_hash) VALUES (1, $1) ON CONFLICT (singleton) DO NOTHING',
    [initialHash]
  );
  result = await database.query(
    'SELECT password_hash FROM admin_auth_credentials WHERE singleton = 1'
  );
  if (!result.rows.length) throw new Error('Admin credential initialization failed.');
  return result.rows[0].password_hash;
}

async function requireAdmin(req, res) {
  const token = getSessionToken(req);
  if (!token || !/^[A-Za-z0-9_-]{40,50}$/.test(token)) {
    sendJSON(res, 401, { success: false, error: 'Authentication required.' });
    return false;
  }

  try {
    const database = getPool();
    const result = await database.query(
      'SELECT 1 FROM admin_auth_sessions WHERE session_hash = $1 AND expires_at > now()',
      [hashSessionToken(token)]
    );
    if (!result.rowCount) {
      sendJSON(res, 401, { success: false, error: 'Authentication required.' });
      return false;
    }
    return true;
  } catch {
    console.error('Admin authorization could not be completed.');
    sendJSON(res, 503, { success: false, error: 'Sign-in service is temporarily unavailable.' });
    return false;
  }
}

async function login(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJSON(res, 405, { success: false, error: 'Method not allowed.' });
  }
  if (!isSameOrigin(req)) return sendJSON(res, 403, { success: false, error: 'Request origin is not allowed.' });

  try {
    const body = await readJsonBody(req);
    if (!body || typeof body !== 'object' ||
        typeof body.password !== 'string' || body.password.length > PASSWORD_MAX_LENGTH) {
      return sendJSON(res, 400, { success: false, error: 'Enter a valid password.' });
    }
    const database = getPool();
    const storedHash = await getPasswordHash(database);
    if (!await verifyPassword(body.password, storedHash)) {
      return sendJSON(res, 401, { success: false, error: 'Invalid password. Try again.' });
    }

    const token = crypto.randomBytes(32).toString('base64url');
    await database.query(
      'INSERT INTO admin_auth_sessions (session_hash, expires_at) VALUES ($1, now() + ($2 * interval \'1 second\'))',
      [hashSessionToken(token), SESSION_TTL_SECONDS]
    );
    await database.query('DELETE FROM admin_auth_sessions WHERE expires_at <= now()');
    res.setHeader('Set-Cookie', sessionCookie(req, token));
    return sendJSON(res, 200, { success: true });
  } catch (error) {
    const status = error.message && error.message.startsWith('Set a unique ADMIN_PASSWORD') ? 503 : 500;
    console.error('Admin login could not be completed.');
    return sendJSON(res, status, {
      success: false,
      error: status === 503 ? error.message : 'Sign-in service is temporarily unavailable.',
    });
  }
}

async function session(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return sendJSON(res, 405, { success: false, error: 'Method not allowed.' });
  }
  try {
    if (!await requireAdmin(req, res)) return;
    return sendJSON(res, 200, { success: true });
  } catch {
    console.error('Admin session could not be verified.');
    return sendJSON(res, 503, { success: false, error: 'Sign-in service is temporarily unavailable.' });
  }
}

async function logout(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJSON(res, 405, { success: false, error: 'Method not allowed.' });
  }
  if (!isSameOrigin(req)) return sendJSON(res, 403, { success: false, error: 'Request origin is not allowed.' });

  try {
    const token = getSessionToken(req);
    if (token) {
      await getPool().query('DELETE FROM admin_auth_sessions WHERE session_hash = $1', [hashSessionToken(token)]);
    }
    res.setHeader('Set-Cookie', sessionCookie(req, '', 0));
    return sendJSON(res, 200, { success: true });
  } catch {
    console.error('Admin logout could not be completed.');
    return sendJSON(res, 503, { success: false, error: 'Sign-out service is temporarily unavailable.' });
  }
}

async function changePassword(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJSON(res, 405, { success: false, error: 'Method not allowed.' });
  }
  if (!isSameOrigin(req)) return sendJSON(res, 403, { success: false, error: 'Request origin is not allowed.' });

  let database;
  let client;
  try {
    const body = await readJsonBody(req);
    if (!body || typeof body !== 'object' || !validatePassword(body.newPassword)) {
      return sendJSON(res, 400, {
        success: false,
        error: `Use a unique password between ${PASSWORD_MIN_LENGTH} and ${PASSWORD_MAX_LENGTH} characters.`,
      });
    }
    const token = getSessionToken(req);
    if (!token || !/^[A-Za-z0-9_-]{40,50}$/.test(token)) {
      return sendJSON(res, 401, { success: false, error: 'Authentication required.' });
    }

    database = getPool();
    client = await database.connect();
    await client.query('BEGIN');
    const activeSession = await client.query(
      'SELECT 1 FROM admin_auth_sessions WHERE session_hash = $1 AND expires_at > now() FOR UPDATE',
      [hashSessionToken(token)]
    );
    if (!activeSession.rowCount) {
      await client.query('ROLLBACK');
      return sendJSON(res, 401, { success: false, error: 'Authentication required.' });
    }
    const credential = await client.query(
      'SELECT password_hash FROM admin_auth_credentials WHERE singleton = 1 FOR UPDATE'
    );
    if (!credential.rowCount || !await verifyPassword(body.currentPassword, credential.rows[0].password_hash)) {
      await client.query('ROLLBACK');
      return sendJSON(res, 401, { success: false, error: 'Current password is incorrect.' });
    }
    if (await verifyPassword(body.newPassword, credential.rows[0].password_hash)) {
      await client.query('ROLLBACK');
      return sendJSON(res, 400, { success: false, error: 'Choose a password you have not used here.' });
    }

    const newHash = await hashPassword(body.newPassword);
    const newToken = crypto.randomBytes(32).toString('base64url');
    await client.query(
      'UPDATE admin_auth_credentials SET password_hash = $1, updated_at = now() WHERE singleton = 1',
      [newHash]
    );
    await client.query('DELETE FROM admin_auth_sessions');
    await client.query(
      'INSERT INTO admin_auth_sessions (session_hash, expires_at) VALUES ($1, now() + ($2 * interval \'1 second\'))',
      [hashSessionToken(newToken), SESSION_TTL_SECONDS]
    );
    await client.query('COMMIT');
    res.setHeader('Set-Cookie', sessionCookie(req, newToken));
    return sendJSON(res, 200, { success: true });
  } catch {
    if (client) await client.query('ROLLBACK').catch(() => {});
    console.error('Admin password change could not be completed.');
    return sendJSON(res, 503, { success: false, error: 'Password service is temporarily unavailable.' });
  } finally {
    if (client) client.release();
  }
}

module.exports = {
  changePassword,
  getPool,
  hashPassword,
  login,
  logout,
  requireAdmin,
  isSameOrigin,
  readJsonBody,
  sendJSON,
  session,
  validatePassword,
  verifyPassword,
};
