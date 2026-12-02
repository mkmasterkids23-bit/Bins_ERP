const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');
const { hashPassword, validatePassword } = require('../api/_lib/admin-auth');

function getDirectConnectionString() {
  const connectionString = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is not configured.');

  const url = new URL(connectionString);
  if (url.hostname.includes('-pooler')) {
    url.hostname = url.hostname.replace('-pooler', '');
  }
  return url.toString();
}

async function migrate() {
  const pool = new Pool({ connectionString: getDirectConnectionString(), max: 1 });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const migration = fs.readFileSync(
      path.join(__dirname, '..', 'db', 'migrations', '001_admin_auth.sql'),
      'utf8'
    );
    await client.query(migration);
    const siteContentMigration = fs.readFileSync(
      path.join(__dirname, '..', 'db', 'migrations', '002_site_content.sql'),
      'utf8'
    );
    await client.query(siteContentMigration);

    const existing = await client.query(
      'SELECT 1 FROM admin_auth_credentials WHERE singleton = 1'
    );
    if (!existing.rowCount) {
      if (!validatePassword(process.env.ADMIN_PASSWORD)) {
        throw new Error('Set a unique ADMIN_PASSWORD of at least 14 characters before initializing the admin account.');
      }
      const passwordHash = await hashPassword(process.env.ADMIN_PASSWORD);
      await client.query(
        'INSERT INTO admin_auth_credentials (singleton, password_hash) VALUES (1, $1)',
        [passwordHash]
      );
    }

    const existingSettings = await client.query(
      'SELECT 1 FROM site_settings WHERE singleton = 1'
    );
    if (!existingSettings.rowCount) {
      const settings = JSON.parse(fs.readFileSync(
        path.join(__dirname, '..', 'data', 'site-settings.json'),
        'utf8'
      ));
      await client.query(
        'INSERT INTO site_settings (singleton, settings) VALUES (1, $1::jsonb) ON CONFLICT (singleton) DO NOTHING',
        [JSON.stringify(settings)]
      );
    }

    await client.query('COMMIT');
    console.log(existing.rowCount
      ? 'Admin authentication and site content are current; existing credential was preserved.'
      : 'Admin authentication and site content are ready; settings were initialized from data/site-settings.json.');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

migrate().catch((error) => {
  console.error(`Admin authentication migration failed: ${error.message}`);
  process.exitCode = 1;
});
