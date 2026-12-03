// Project Ascension V3 — Credential Encryption (AES-256-GCM), Webhook HMAC & CSRF Protection

import crypto from 'node:crypto';
import type { NextRequest } from 'next/server';

const FALLBACK_DEV_KEY_MATERIAL = crypto.randomBytes(32);

function getEncryptionKey(version = 'v1'): Buffer {
  const envKey =
    (version === 'v2' ? process.env.CREDENTIAL_ENCRYPTION_KEY_V2 : undefined) ||
    process.env.CREDENTIAL_ENCRYPTION_KEY ||
    process.env.AUTH_SECRET;
  if (envKey && envKey.trim().length >= 16) {
    return crypto.createHash('sha256').update(`${version}:${envKey.trim()}`).digest();
  }
  return crypto.createHash('sha256').update(`${version}:`).update(FALLBACK_DEV_KEY_MATERIAL).digest();
}

export function isEncryptionKeyConfigured(): boolean {
  const k = process.env.CREDENTIAL_ENCRYPTION_KEY || process.env.AUTH_SECRET;
  return Boolean(k && k.trim().length >= 16);
}

export function encryptSecretJson(payload: Record<string, unknown>, keyVersion = 'v1'): string {
  const key = getEncryptionKey(keyVersion);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf-8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${keyVersion}:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptSecretJson(blob: string): Record<string, unknown> {
  const parts = blob.split(':');
  if (parts.length !== 4) {
    throw new Error('Invalid encrypted credential envelope.');
  }
  const [keyVersion, ivB64, tagB64, dataB64] = parts;
  const key = getEncryptionKey(keyVersion);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64')),
    decipher.final(),
  ]);
  return JSON.parse(decrypted.toString('utf-8')) as Record<string, unknown>;
}

export function signWebhookPayload(rawBody: string, secret: string): string {
  const digest = crypto.createHmac('sha256', secret).update(rawBody, 'utf-8').digest('hex');
  return `sha256=${digest}`;
}

export function verifyWebhookSignature(rawBody: string, signatureHeader: string | null, secret: string): boolean {
  if (!signatureHeader || !secret) return false;
  const expected = signWebhookPayload(rawBody, secret);
  const a = Buffer.from(signatureHeader.trim(), 'utf-8');
  const b = Buffer.from(expected, 'utf-8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function verifySameOriginRequest(req: NextRequest | Request): { ok: boolean; reason?: string } {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return { ok: true };
  }
  const origin = req.headers.get('origin');
  const host = req.headers.get('host');
  // Non-browser API/CLI clients without an Origin header are allowed when authenticated via header/cookie test harnesses
  if (!origin || !host) {
    return { ok: true };
  }
  try {
    const originHost = new URL(origin).host.toLowerCase();
    if (originHost === host.toLowerCase()) {
      return { ok: true };
    }
    return {
      ok: false,
      reason: `CSRF_BLOCKED: Origin "${originHost}" does not match Host "${host}".`,
    };
  } catch {
    return { ok: false, reason: 'CSRF_BLOCKED: Malformed Origin header.' };
  }
}

export function isAuthorizedSchedulerRequest(req: NextRequest | Request): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) return false;
  const auth = req.headers.get('authorization')?.trim() || '';
  const expected = `Bearer ${cronSecret}`;
  const a = Buffer.from(auth, 'utf-8');
  const b = Buffer.from(expected, 'utf-8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
