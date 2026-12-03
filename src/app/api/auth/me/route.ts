import { NextRequest, NextResponse } from 'next/server';
import { isAuthSecretConfigured, resolvePrincipal } from '@/lib/platform/auth';
import { isEncryptionKeyConfigured } from '@/lib/platform/crypto';
import { getDbStatusSummary, getStorageMode } from '@/lib/platform/store';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const principal = await resolvePrincipal(req);
  const databaseStatus = getDbStatusSummary();
  return NextResponse.json({
    principal,
    storageMode: getStorageMode(),
    databaseStatus,
    authSecretConfigured: isAuthSecretConfigured(),
    encryptionKeyConfigured: isEncryptionKeyConfigured(),
  });
}
