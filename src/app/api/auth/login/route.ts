import { NextRequest, NextResponse } from 'next/server';
import { loginWithPassword, setSessionCookie } from '@/lib/platform/auth';

export async function POST(req: NextRequest) {
  let body: { email?: string; password?: string; orgId?: string };
  try {
    body = (await req.json()) as { email?: string; password?: string; orgId?: string };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  try {
    const { principal, signedToken } = await loginWithPassword({
      email: body.email || '',
      password: body.password || '',
      orgId: body.orgId,
    });
    const res = NextResponse.json({ principal });
    setSessionCookie(res, signedToken);
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Login failed.' },
      { status: 401 }
    );
  }
}
