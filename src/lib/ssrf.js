import dns from 'dns';
import net from 'net';

/**
 * Checks whether an IPv4 or IPv6 address belongs to a private, loopback,
 * link-local, multicast, or otherwise reserved/non-public range.
 */
export function isPrivateOrReservedIp(ip) {
  if (!ip || typeof ip !== 'string') return true;
  const trimmed = ip.trim().toLowerCase();

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  if (trimmed.startsWith('::ffff:')) {
    const v4 = trimmed.slice(7);
    if (net.isIPv4(v4)) {
      return isPrivateOrReservedIp(v4);
    }
  }

  if (net.isIPv4(trimmed)) {
    const parts = trimmed.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }

  if (net.isIPv6(trimmed)) {
    if (trimmed === '::' || trimmed === '::1') return true;
    if (trimmed.startsWith('fc') || trimmed.startsWith('fd')) return true; // ULA fc00::/7
    if (
      trimmed.startsWith('fe8') ||
      trimmed.startsWith('fe9') ||
      trimmed.startsWith('fea') ||
      trimmed.startsWith('feb')
    ) {
      return true; // Link-local fe80::/10
    }
    if (trimmed.startsWith('ff')) return true; // Multicast
    return false;
  }

  return true;
}

/**
 * Validates that a URL is safe to fetch from the server (prevents SSRF).
 * In non-production environments, permits same-origin localhost URLs if allowOrigin is provided.
 */
export async function validateSafeExternalUrl(rawUrl, { allowOrigin = null } = {}) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { safe: false, error: 'Invalid URL format' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { safe: false, error: 'Only HTTP and HTTPS URLs are allowed.' };
  }

  if (parsed.username || parsed.password) {
    return { safe: false, error: 'URLs with embedded credentials are not allowed.' };
  }

  const hostname = parsed.hostname.toLowerCase();

  // Allow local dev testing against this own app origin only outside production
  if (
    process.env.NODE_ENV !== 'production' &&
    allowOrigin &&
    parsed.origin === allowOrigin
  ) {
    return { safe: true, parsed };
  }

  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    return { safe: false, error: 'Access to local or internal hostnames is blocked.' };
  }

  // Direct IP literal check
  const bareHost = hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(bareHost)) {
    if (isPrivateOrReservedIp(bareHost)) {
      return { safe: false, error: 'Access to private or reserved IP addresses is blocked.' };
    }
    return { safe: true, parsed };
  }

  // DNS resolution check to prevent DNS rebinding / internal resolution
  try {
    const addresses = await dns.promises.lookup(bareHost, { all: true });
    if (!addresses || addresses.length === 0) {
      return { safe: false, error: 'Could not resolve target hostname.' };
    }
    for (const addr of addresses) {
      if (isPrivateOrReservedIp(addr.address)) {
        return {
          safe: false,
          error: 'Target hostname resolves to a private or restricted IP address.',
        };
      }
    }
  } catch {
    return { safe: false, error: 'DNS resolution failed for target hostname.' };
  }

  return { safe: true, parsed };
}
