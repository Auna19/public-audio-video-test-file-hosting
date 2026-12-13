import test from 'node:test';
import assert from 'node:assert/strict';

import {
  validateMediaFile,
  detectFileSignature,
  sanitizeFilename,
} from '../src/lib/validator.js';
import {
  signToken,
  verifyToken,
  validateCredentials,
  checkLoginRateLimit,
  recordFailedLogin,
  clearLoginAttempts,
} from '../src/lib/auth.js';
import {
  isPrivateOrReservedIp,
  validateSafeExternalUrl,
} from '../src/lib/ssrf.js';
import { extractTextFromBuffer } from '../src/lib/textExtractor.js';

test('validator: accepts .weba with WebM magic bytes', () => {
  const webmBuf = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, ...Buffer.from('webm')]);
  const res = validateMediaFile('sample.weba', webmBuf.length, webmBuf);
  assert.equal(res.valid, true);
  assert.equal(res.mediaType, 'audio');
});

test('validator: accepts .m4a with generic MP4 ftyp header', () => {
  const mp4Buf = Buffer.from([0x00, 0x00, 0x00, 0x20, ...Buffer.from('ftypisom')]);
  const res = validateMediaFile('voice.m4a', mp4Buf.length, mp4Buf);
  assert.equal(res.valid, true);
  assert.equal(res.mediaType, 'audio');
});

test('validator: rejects audio file disguised with AVI video signature', () => {
  const aviBuf = Buffer.from('RIFF1234AVI ');
  const res = validateMediaFile('fake.mp3', aviBuf.length, aviBuf);
  assert.equal(res.valid, false);
  assert.match(res.error, /signature mismatch/i);
});

test('validator: rejects empty, oversized, and unsupported files', () => {
  assert.equal(validateMediaFile('empty.mp3', 0).valid, false);
  assert.equal(validateMediaFile('huge.mp4', 200 * 1024 * 1024, null, 100 * 1024 * 1024).valid, false);
  assert.equal(validateMediaFile('script.exe', 1024).valid, false);
});

test('validator: detects PDF and sanitizes traversal filenames', () => {
  const pdfSig = detectFileSignature(Buffer.from('%PDF-1.4\n'));
  assert.equal(pdfSig.ext, '.pdf');
  assert.equal(sanitizeFilename('../../etc/passwd/../My Audio (1).MP3'), 'my_audio_1.mp3');
});

test('auth: signs, verifies, and rejects tampered tokens', () => {
  process.env.ADMIN_SECRET = 'test_secret_key_for_unit_tests_12345';
  const token = signToken('admin');
  const verified = verifyToken(token);
  assert.equal(verified?.username, 'admin');

  const tampered = token.slice(0, -1) + (token.endsWith('a') ? 'b' : 'a');
  assert.equal(verifyToken(tampered), null);
  assert.equal(verifyToken('invalid_token'), null);

  // Also works in production when ADMIN_SECRET is omitted by deriving from ADMIN_PASSWORD
  const prevSecret = process.env.ADMIN_SECRET;
  const prevEnv = process.env.NODE_ENV;
  delete process.env.ADMIN_SECRET;
  process.env.NODE_ENV = 'production';
  process.env.ADMIN_USERNAME = 'admin';
  process.env.ADMIN_PASSWORD = 'prod-password-only';
  const derivedToken = signToken('admin');
  assert.equal(verifyToken(derivedToken)?.username, 'admin');
  process.env.ADMIN_SECRET = prevSecret;
  process.env.NODE_ENV = prevEnv;
});

test('auth: validates credentials and enforces login rate limit', () => {
  process.env.ADMIN_USERNAME = 'admin';
  process.env.ADMIN_PASSWORD = 'secret-password';
  assert.equal(validateCredentials('admin', 'secret-password'), true);
  assert.equal(validateCredentials('admin', 'wrong'), false);

  const testIp = '203.0.113.99';
  clearLoginAttempts(testIp);
  for (let i = 0; i < 10; i++) {
    assert.equal(checkLoginRateLimit(testIp).allowed, true);
    recordFailedLogin(testIp);
  }
  const blocked = checkLoginRateLimit(testIp);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec > 0);
  clearLoginAttempts(testIp);
});

test('ssrf: blocks private, loopback, link-local, and metadata IPs', async () => {
  assert.equal(isPrivateOrReservedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrReservedIp('10.0.0.5'), true);
  assert.equal(isPrivateOrReservedIp('172.16.0.1'), true);
  assert.equal(isPrivateOrReservedIp('192.168.1.10'), true);
  assert.equal(isPrivateOrReservedIp('::1'), true);
  assert.equal(isPrivateOrReservedIp('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('8.8.8.8'), false);

  assert.equal((await validateSafeExternalUrl('file:///etc/passwd')).safe, false);
  assert.equal((await validateSafeExternalUrl('http://169.254.169.254/latest/meta-data/a.mp3')).safe, false);
  assert.equal((await validateSafeExternalUrl('http://localhost:3000/test.mp3')).safe, false);
  assert.equal((await validateSafeExternalUrl('https://user:pass@example.com/a.mp3')).safe, false);
});

test('textExtractor: extracts UTF-8 plain text cleanly', () => {
  const sample = 'Barka da safiya! Èdè Yorùbá & Asụsụ Igbo.';
  const extracted = extractTextFromBuffer(Buffer.from(sample, 'utf8'), 'greeting.txt');
  assert.equal(extracted, sample);
});
