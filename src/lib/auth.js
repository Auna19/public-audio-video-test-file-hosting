import crypto from 'crypto';

const SESSION_COOKIE_NAME = 'auth_session_token';

function getAuthSecret() {
  const secret = process.env.ADMIN_SECRET?.trim();
  if (secret) return secret;

  // If ADMIN_SECRET is not explicitly set, derive a deterministic secret from ADMIN_PASSWORD
  // so deployments with ADMIN_USERNAME + ADMIN_PASSWORD work securely without a hardcoded key.
  const adminPass = process.env.ADMIN_PASSWORD?.trim();
  if (adminPass) {
    const adminUser = process.env.ADMIN_USERNAME?.trim() || 'admin';
    return crypto
      .createHash('sha256')
      .update(`admin_session_key:${adminUser}:${adminPass}`)
      .digest('hex');
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('ADMIN_SECRET or ADMIN_PASSWORD environment variable must be configured in production.');
  }
  return 'dev_only_local_session_secret_do_not_use_in_prod';
}

// Lightweight in-memory sliding-window rate limiter for login attempts
const LOGIN_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_LOGIN_ATTEMPTS = 10;
const loginAttempts = new Map();

export function checkLoginRateLimit(ip) {
  const key = String(ip || 'unknown');
  const now = Date.now();
  const entry = loginAttempts.get(key);

  if (!entry || now - entry.windowStart > LOGIN_WINDOW_MS) {
    return { allowed: true, remaining: MAX_LOGIN_ATTEMPTS };
  }

  if (entry.count >= MAX_LOGIN_ATTEMPTS) {
    const retryAfterSec = Math.ceil((LOGIN_WINDOW_MS - (now - entry.windowStart)) / 1000);
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  return { allowed: true, remaining: MAX_LOGIN_ATTEMPTS - entry.count };
}

export function recordFailedLogin(ip) {
  const key = String(ip || 'unknown');
  const now = Date.now();
  const entry = loginAttempts.get(key);

  if (!entry || now - entry.windowStart > LOGIN_WINDOW_MS) {
    loginAttempts.set(key, { count: 1, windowStart: now });
  } else {
    entry.count += 1;
  }

  // Prevent unbounded memory growth
  if (loginAttempts.size > 2000) {
    for (const [k, v] of loginAttempts.entries()) {
      if (now - v.windowStart > LOGIN_WINDOW_MS) {
        loginAttempts.delete(k);
      }
    }
  }
}

export function clearLoginAttempts(ip) {
  loginAttempts.delete(String(ip || 'unknown'));
}

export function signToken(username) {
  const secret = getAuthSecret();
  const payload = JSON.stringify({
    user: username,
    role: 'admin',
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000, // 7 days
  });
  const encodedPayload = Buffer.from(payload).toString('base64url');
  const signature = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');

  return `${encodedPayload}.${signature}`;
}

export function verifyToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;

  let secret;
  try {
    secret = getAuthSecret();
  } catch {
    return null;
  }

  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, signature] = parts;

  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');

  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
    if (payload.exp && payload.exp < Date.now()) {
      return null;
    }
    return {
      username: payload.user,
      user: payload.user,
      role: payload.role || 'admin',
    };
  } catch {
    return null;
  }
}

export function validateCredentials(user, pass) {
  const expectedUser = process.env.ADMIN_USERNAME ? process.env.ADMIN_USERNAME.trim() : '';
  const expectedPass = process.env.ADMIN_PASSWORD ? process.env.ADMIN_PASSWORD.trim() : '';

  // If no credentials configured in environment variables, deny access by default
  if (!expectedUser || !expectedPass) {
    return false;
  }

  // Constant-time length and byte comparison to prevent timing attacks
  const uBuf = Buffer.from(String(user));
  const euBuf = Buffer.from(String(expectedUser));
  const pBuf = Buffer.from(String(pass));
  const epBuf = Buffer.from(String(expectedPass));

  if (uBuf.length !== euBuf.length || pBuf.length !== epBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(uBuf, euBuf) && crypto.timingSafeEqual(pBuf, epBuf);
}

export async function getAuthenticatedAdmin() {
  const { cookies } = await import('next/headers');
  const cookieStore = cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifyToken(token);
}

export { SESSION_COOKIE_NAME };
