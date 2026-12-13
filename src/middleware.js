import { NextResponse } from 'next/server';

const SESSION_COOKIE_NAME = 'auth_session_token';

function base64UrlToUint8Array(base64Url) {
  const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function uint8ArrayToBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function getEdgeAuthSecret() {
  const secret = process.env.ADMIN_SECRET?.trim();
  if (secret) return secret;

  const adminPass = process.env.ADMIN_PASSWORD?.trim();
  if (adminPass) {
    const adminUser = process.env.ADMIN_USERNAME?.trim() || 'admin';
    const data = new TextEncoder().encode(`admin_session_key:${adminUser}:${adminPass}`);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  if (process.env.NODE_ENV === 'production') {
    return '';
  }
  return 'dev_only_local_session_secret_do_not_use_in_prod';
}

async function verifySessionEdge(token) {
  if (!token || !token.includes('.')) return false;
  const secret = await getEdgeAuthSecret();

  if (!secret) return false;

  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [encodedPayload, signature] = parts;

  try {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const sigBuffer = await crypto.subtle.sign('HMAC', key, encoder.encode(encodedPayload));
    const expectedSig = uint8ArrayToBase64Url(new Uint8Array(sigBuffer));

    // Constant-time string compare
    if (signature.length !== expectedSig.length) return false;
    let diff = 0;
    for (let i = 0; i < signature.length; i++) {
      diff |= signature.charCodeAt(i) ^ expectedSig.charCodeAt(i);
    }
    if (diff !== 0) return false;

    const payloadBytes = base64UrlToUint8Array(encodedPayload);
    const payload = JSON.parse(new TextDecoder().decode(payloadBytes));
    if (payload.exp && payload.exp < Date.now()) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function middleware(request) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith('/admin')) {
    const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
    const isValid = await verifySessionEdge(token);

    if (!isValid) {
      const loginUrl = new URL('/login', request.url);
      loginUrl.searchParams.set('next', pathname);
      return NextResponse.redirect(loginUrl);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/admin/:path*'],
};
