import { NextRequest, NextResponse } from 'next/server';
import { clearSessionCookie, logoutSession } from '@/lib/platform/auth';

export async function POST(req: NextRequest) {
  await logoutSession(req);
  const res = NextResponse.json({ ok: true });
  clearSessionCookie(res);
  return res;
}
