const http = require('http');
const crypto = require('node:crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ADMIN_PASSWORD = crypto.randomBytes(24).toString('base64url');
const NEW_ADMIN_PASSWORD = crypto.randomBytes(24).toString('base64url');
const CREDENTIALS_FILE = path.join(os.tmpdir(), `axonerp-admin-auth-${process.pid}.json`);
const SETTINGS_FILE = path.join(os.tmpdir(), `axonerp-site-settings-${process.pid}.json`);
let sessionCookie = null;
let failures = 0;

function req(method, path, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const options = {
      hostname: 'localhost',
      port: 8080,
      path,
      method,
      headers: {
        'Content-Type': 'application/json',
        'Cookie': sessionCookie || '',
        ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}),
      },
    };
    const r = http.request(options, (res) => {
      let raw = '';
      res.on('data', (c) => { raw += c; });
      res.on('end', () => {
        // Capture Set-Cookie
        const sc = res.headers['set-cookie'];
        if (sc) {
          const m = sc[0].match(/(bins_admin_session=[^;]+)/);
          if (m) sessionCookie = m[1];
        }
        resolve({ status: res.statusCode, body: raw });
      });
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}

async function t(name, method, path, body, expectedStatus, expectedBodyPart) {
  try {
    const r = await req(method, path, body);
    const bodyOk = expectedBodyPart === undefined || expectedBodyPart === null || r.body.includes(expectedBodyPart);
    const ok = r.status === expectedStatus && bodyOk;
    if (ok) {
      console.log(`PASS: ${name} (${r.status})`);
    } else {
      console.log(`FAIL: ${name} (${r.status}) body=${r.body}`);
      failures++;
    }
  } catch (e) {
    console.log(`FAIL: ${name} error=${e.message}`);
    failures++;
  }
}

async function main() {
  // Start server
  const { spawn } = require('child_process');
  const server = spawn('node', ['server.local.js'], {
    cwd: __dirname,
    env: {
      ...process.env,
      ADMIN_PASSWORD,
      ADMIN_CREDENTIALS_FILE: CREDENTIALS_FILE,
      SITE_SETTINGS_FILE: SETTINGS_FILE,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', () => {}); // suppress
  server.stderr.on('data', () => {}); // suppress
  await new Promise((r) => setTimeout(r, 2000));

  try {
    console.log('=== Admin Sign-In Verification ===\n');

    await t('1. Public settings can be read without signing in', 'GET', '/api/settings', null, 200, null);
    await t('2. Settings cannot be changed without signing in', 'POST', '/api/settings', {}, 401, 'Not signed in');
    await t('3. Wrong password → 401', 'POST', '/api/login', { password: 'wrong-password' }, 401, 'Invalid password');
    await t('4. Correct password → 200 success', 'POST', '/api/login', { password: ADMIN_PASSWORD }, 200, 'success');
    await t('5. Session valid with cookie', 'GET', '/api/admin/session', null, 200, 'success');
    await t('6. Settings can be read after login', 'GET', '/api/settings', null, 200, null);
    await t('7. Settings can be saved while signed in', 'POST', '/api/settings', { siteTitle: 'Admin portal test' }, 200, 'Admin portal test');
    await t('8. Admin password can be changed', 'POST', '/api/admin/change-password', {
      currentPassword: ADMIN_PASSWORD,
      newPassword: NEW_ADMIN_PASSWORD,
    }, 200, 'success');
    await t('9. Session remains active after changing password', 'GET', '/api/admin/session', null, 200, 'success');
    await t('10. Logout', 'POST', '/api/admin/logout', null, 200, 'success');
    await t('11. Session invalid after logout → 401', 'GET', '/api/admin/session', null, 401, 'Not signed in');
    await t('12. Changed password invalidates the old password', 'POST', '/api/login', { password: ADMIN_PASSWORD }, 401, 'Invalid password');
    await t('13. Changed password allows sign-in', 'POST', '/api/login', { password: NEW_ADMIN_PASSWORD }, 200, 'success');
  } finally {
    server.kill();
    if (server.exitCode === null) {
      await new Promise((resolve) => server.once('exit', resolve));
    }
    if (fs.existsSync(CREDENTIALS_FILE)) fs.unlinkSync(CREDENTIALS_FILE);
    if (fs.existsSync(SETTINGS_FILE)) fs.unlinkSync(SETTINGS_FILE);
  }

  console.log(`\n=== ${failures === 0 ? 'ALL TESTS PASSED' : failures + ' FAILURES'} ===`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => { console.error(e); process.exit(1); });