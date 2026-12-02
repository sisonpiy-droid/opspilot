import { NextRequest, NextResponse } from 'next/server';
import { registerUserAndOrg, setSessionCookie } from '@/lib/platform/auth';

export async function POST(req: NextRequest) {
  let body: { email?: string; password?: string; displayName?: string; orgName?: string };
  try {
    body = (await req.json()) as {
      email?: string;
      password?: string;
      displayName?: string;
      orgName?: string;
    };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  try {
    const { principal, signedToken } = await registerUserAndOrg({
      email: body.email || '',
      password: body.password || '',
      displayName: body.displayName || '',
      orgName: body.orgName || '',
    });
    const res = NextResponse.json({ principal }, { status: 201 });
    setSessionCookie(res, signedToken);
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Registration failed.' },
      { status: 400 }
    );
  }
}
