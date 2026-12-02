const test = require('node:test');
const assert = require('node:assert/strict');
const { hashPassword, validatePassword, verifyPassword } = require('../api/_lib/admin-auth');

test('password policy rejects the old weak default and short passwords', () => {
  assert.equal(validatePassword('admin123'), false);
  assert.equal(validatePassword('short-password'), false);
  assert.equal(validatePassword('A unique phrase with enough length'), true);
});

test('password hashes verify without storing the original password', async () => {
  const password = 'A unique phrase with enough length';
  const encoded = await hashPassword(password);

  assert.match(encoded, /^scrypt\$16384\$8\$1\$/);
  assert.equal(encoded.includes(password), false);
  assert.equal(await verifyPassword(password, encoded), true);
  assert.equal(await verifyPassword('a different passphrase', encoded), false);
});
