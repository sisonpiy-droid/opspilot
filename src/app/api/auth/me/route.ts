import { NextRequest, NextResponse } from 'next/server';
import { isAuthSecretConfigured, resolvePrincipal } from '@/lib/platform/auth';
import { getStorageMode } from '@/lib/platform/store';

export async function GET(req: NextRequest) {
  const principal = await resolvePrincipal(req);
  return NextResponse.json({
    principal,
    storageMode: getStorageMode(),
    authSecretConfigured: isAuthSecretConfigured(),
  });
}
