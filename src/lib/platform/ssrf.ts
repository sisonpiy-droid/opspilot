// Project Ascension V3 — SSRF-Hardened External HTTP Fetcher
// Blocks private/loopback/link-local/metadata IPs, non-HTTP(S) schemes, and DNS rebinding to private ranges.

import dns from 'node:dns/promises';
import net from 'node:net';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata.goog',
  '169.254.169.254',
  '100.100.100.200',
  '0.0.0.0',
  '::1',
]);

export function isPrivateIpAddress(ip: string): boolean {
  const clean = ip.trim().toLowerCase();
  if (!clean) return true;
  if (clean === '::1' || clean === '::' || clean.startsWith('fc') || clean.startsWith('fd') || clean.startsWith('fe80:')) {
    return true;
  }
  // IPv4-mapped IPv6
  const v4 = clean.startsWith('::ffff:') ? clean.slice(7) : clean;
  if (net.isIPv4(v4)) {
    const parts = v4.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // AWS/GCP link-local metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast / reserved
  }
  return false;
}

export async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('SSRF_BLOCKED: Invalid URL format.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`SSRF_BLOCKED: Protocol "${parsed.protocol}" is not permitted (HTTP/HTTPS only).`);
  }

  const host = parsed.hostname.toLowerCase();
  if (
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    throw new Error(`SSRF_BLOCKED: Host "${host}" is restricted.`);
  }

  if (net.isIP(host)) {
    if (isPrivateIpAddress(host)) {
      throw new Error(`SSRF_BLOCKED: Direct private/reserved IP "${host}" is not permitted.`);
    }
    return parsed;
  }

  // DNS resolution check to prevent DNS rebinding onto loopback/RFC1918/metadata IPs
  try {
    const records = await dns.lookup(host, { all: true, verbatim: true });
    if (records.length === 0) {
      throw new Error(`SSRF_BLOCKED: Host "${host}" did not resolve.`);
    }
    for (const rec of records) {
      if (isPrivateIpAddress(rec.address)) {
        throw new Error(`SSRF_BLOCKED: Host "${host}" resolved to restricted IP ${rec.address}.`);
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('SSRF_BLOCKED:')) {
      throw err;
    }
    // DNS failures handled by fetch error path, never bypass explicit private IP block
  }

  return parsed;
}

export interface SafeFetchResult {
  ok: boolean;
  url: string;
  finalUrl: string;
  status: number;
  contentType: string;
  body: string;
  latencyMs: number;
  blockedReason?: string;
  error?: string;
}

export async function safeFetchExternal(
  rawUrl: string,
  options?: {
    method?: 'GET' | 'HEAD' | 'POST';
    headers?: Record<string, string>;
    body?: string;
    timeoutMs?: number;
    maxBytes?: number;
  }
): Promise<SafeFetchResult> {
  const started = performance.now();
  let parsed: URL;
  try {
    parsed = await assertSafeExternalUrl(rawUrl);
  } catch (err) {
    return {
      ok: false,
      url: rawUrl,
      finalUrl: rawUrl,
      status: 0,
      contentType: '',
      body: '',
      latencyMs: Math.round(performance.now() - started),
      blockedReason: err instanceof Error ? err.message : 'SSRF_BLOCKED',
      error: err instanceof Error ? err.message : 'SSRF_BLOCKED',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options?.timeoutMs ?? 9000);
  const maxBytes = options?.maxBytes ?? 350_000;

  try {
    const res = await fetch(parsed.toString(), {
      method: options?.method ?? 'GET',
      headers: {
        'User-Agent': 'AscensionResearchBot/3.0 (+https://github.com/sisonpiy-droid; public-metadata-check)',
        Accept: 'text/html,application/json,application/xml,text/plain;q=0.9,*/*;q=0.5',
        ...(options?.headers ?? {}),
      },
      body: options?.body,
      redirect: 'follow',
      signal: controller.signal,
    });

    // Re-validate final redirect target against SSRF
    if (res.url && res.url !== parsed.toString()) {
      await assertSafeExternalUrl(res.url);
    }

    const contentType = res.headers.get('content-type') || '';
    const buf = await res.arrayBuffer();
    const sliced = buf.byteLength > maxBytes ? buf.slice(0, maxBytes) : buf;
    const text = new TextDecoder('utf-8', { fatal: false }).decode(sliced);
    const latencyMs = Math.round(performance.now() - started);

    return {
      ok: res.ok,
      url: parsed.toString(),
      finalUrl: res.url || parsed.toString(),
      status: res.status,
      contentType,
      body: text,
      latencyMs,
      error: res.ok ? undefined : `Upstream returned HTTP ${res.status}`,
    };
  } catch (err) {
    const latencyMs = Math.round(performance.now() - started);
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      url: parsed.toString(),
      finalUrl: parsed.toString(),
      status: 0,
      contentType: '',
      body: '',
      latencyMs,
      error: isAbort
        ? `Request timed out after ${options?.timeoutMs ?? 9000}ms`
        : err instanceof Error
          ? err.message
          : 'Network error fetching external URL',
    };
  } finally {
    clearTimeout(timer);
  }
}

export function extractCanonicalReadableText(htmlOrText: string): {
  title: string;
  text: string;
  metaDescription: string;
} {
  const titleMatch = htmlOrText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = (titleMatch?.[1] || '').replace(/\s+/g, ' ').trim();
  const descMatch = htmlOrText.match(
    /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i
  );
  const metaDescription = (descMatch?.[1] || '').replace(/\s+/g, ' ').trim();

  const stripped = htmlOrText
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();

  return {
    title,
    text: stripped.slice(0, 40_000),
    metaDescription,
  };
}
