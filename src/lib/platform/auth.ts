// Project Ascension V3 — Hardened Server-Side Auth, Sessions, Multi-Tenant Isolation & RBAC

import crypto from 'node:crypto';
import type { NextRequest, NextResponse } from 'next/server';
import { APP_PLATFORM_CONFIG } from './appConfig';
import { isAuthorizedSchedulerRequest } from './crypto';
import { getDb } from './db';
import {
  appendAuditLog,
  ensureGuestOrgExists,
  hasRoleAtLeast,
  hashPassword,
  mutatePlatformState,
  verifyPassword,
} from './store';
import type { OrgRole, RequestPrincipal } from './types';

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7;
const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

export function getSessionCookieName(): string {
  return `ascension_sid_${APP_PLATFORM_CONFIG.appSlug.replace(/[^a-z0-9]/gi, '_')}`;
}

export function isAuthSecretConfigured(): boolean {
  return Boolean(process.env.AUTH_SECRET && process.env.AUTH_SECRET.length >= 16);
}

function getSigningSecret(): string {
  return process.env.AUTH_SECRET || EPHEMERAL_SECRET;
}

function signToken(rawToken: string): string {
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(rawToken)
    .digest('hex');
  return `${rawToken}.${sig}`;
}

function verifySignedToken(cookieValue: string): string | null {
  const idx = cookieValue.lastIndexOf('.');
  if (idx <= 0) return null;
  const rawToken = cookieValue.slice(0, idx);
  const providedSig = cookieValue.slice(idx + 1);
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(rawToken)
    .digest('hex');
  const a = Buffer.from(providedSig, 'utf-8');
  const b = Buffer.from(expectedSig, 'utf-8');
  if (a.length !== b.length) return null;
  return crypto.timingSafeEqual(a, b) ? rawToken : null;
}

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function setSessionCookie(res: NextResponse, signedToken: string): void {
  res.cookies.set(getSessionCookieName(), signedToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(getSessionCookieName(), '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
}

function parseCookieFromHeader(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${name}=`)) {
      return decodeURIComponent(trimmed.slice(name.length + 1));
    }
  }
  return null;
}

function parseRoomIds(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(String);
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }
  return [];
}

export async function resolvePrincipal(req?: NextRequest | Request): Promise<RequestPrincipal> {
  const db = await getDb();
  await ensureGuestOrgExists(db);
  const guestOrgId = `org_guest_${APP_PLATFORM_CONFIG.appSlug}`;

  if (req && isAuthorizedSchedulerRequest(req)) {
    const orgsRes = await db.query<{ id: string; name: string; slug: string }>(
      'SELECT id, name, slug FROM organisations ORDER BY created_at ASC'
    );
    const orgs = orgsRes.rows;
    const targetOrg = orgs[0];
    return {
      authenticated: true,
      authMode: 'scheduler-token',
      userId: 'system_scheduler',
      email: 'scheduler@internal.local',
      displayName: 'Authenticated Scheduler',
      orgId: targetOrg ? String(targetOrg.id) : guestOrgId,
      orgName: targetOrg ? String(targetOrg.name) : APP_PLATFORM_CONFIG.appName,
      orgSlug: targetOrg ? String(targetOrg.slug) : `${APP_PLATFORM_CONFIG.appSlug}-onboarding`,
      role: 'admin',
      restrictedRoomIds: [],
      availableOrgs: orgs.map((o) => ({
        id: String(o.id),
        name: String(o.name),
        slug: String(o.slug),
        role: 'admin' as OrgRole,
      })),
    };
  }

  const cookieName = getSessionCookieName();
  let cookieVal: string | null = null;

  if (req) {
    if ('cookies' in req && typeof req.cookies?.get === 'function') {
      cookieVal = req.cookies.get(cookieName)?.value ?? null;
    } else {
      cookieVal = parseCookieFromHeader(req.headers.get('cookie'), cookieName);
    }
  }

  if (cookieVal) {
    const rawToken = verifySignedToken(cookieVal);
    if (rawToken) {
      const tokenHash = hashToken(rawToken);
      const sessRes = await db.query<{
        id: string;
        user_id: string;
        org_id: string;
        csrf_token: string;
        expires_at: string;
      }>(
        'SELECT id, user_id, org_id, csrf_token, expires_at FROM sessions WHERE token_hash = $1 LIMIT 1',
        [tokenHash]
      );
      const session = sessRes.rows[0];
      if (session && new Date(String(session.expires_at)).getTime() > Date.now()) {
        const userId = String(session.user_id);
        const orgId = String(session.org_id);
        const [userRes, memRes] = await Promise.all([
          db.query<{ id: string; email: string; display_name: string }>(
            'SELECT id, email, display_name FROM users WHERE id = $1 LIMIT 1',
            [userId]
          ),
          db.query<{
            org_id: string;
            role: string;
            restricted_room_ids_json: unknown;
            org_name: string;
            org_slug: string;
          }>(
            `SELECT m.org_id, m.role, m.restricted_room_ids_json, o.name AS org_name, o.slug AS org_slug
             FROM memberships m
             INNER JOIN organisations o ON o.id = m.org_id
             WHERE m.user_id = $1
             ORDER BY m.joined_at ASC`,
            [userId]
          ),
        ]);
        const user = userRes.rows[0];
        const activeMem = memRes.rows.find((m) => String(m.org_id) === orgId);
        if (user && activeMem) {
          const availableOrgs = memRes.rows.map((m) => ({
            id: String(m.org_id),
            name: String(m.org_name),
            slug: String(m.org_slug),
            role: String(m.role) as OrgRole,
          }));

          return {
            authenticated: true,
            authMode: 'session-cookie',
            userId: String(user.id),
            email: String(user.email),
            displayName: String(user.display_name),
            orgId: String(activeMem.org_id),
            orgName: String(activeMem.org_name),
            orgSlug: String(activeMem.org_slug),
            role: String(activeMem.role) as OrgRole,
            restrictedRoomIds: parseRoomIds(activeMem.restricted_room_ids_json),
            csrfToken: String(session.csrf_token),
            availableOrgs,
          };
        }
      }
    }
  }

  const guestRes = await db.query<{ id: string; name: string; slug: string }>(
    'SELECT id, name, slug FROM organisations WHERE id = $1 LIMIT 1',
    [guestOrgId]
  );
  const guestOrg = guestRes.rows[0];

  return {
    authenticated: false,
    authMode: 'anonymous-guest',
    userId: 'usr_anonymous_guest',
    email: 'guest@unauthenticated.local',
    displayName: 'Guest (Sign in to create a private workspace)',
    orgId: guestOrg ? String(guestOrg.id) : guestOrgId,
    orgName: guestOrg ? String(guestOrg.name) : `${APP_PLATFORM_CONFIG.appName} — Getting Started`,
    orgSlug: guestOrg ? String(guestOrg.slug) : `${APP_PLATFORM_CONFIG.appSlug}-onboarding`,
    role: 'viewer',
    restrictedRoomIds: [],
    availableOrgs: [],
  };
}

export function assertAuthenticated(principal: RequestPrincipal): void {
  if (!principal.authenticated) {
    throw new Error('UNAUTHORIZED: Sign in or create a workspace account to perform this action.');
  }
}

export function assertRole(principal: RequestPrincipal, minimum: OrgRole): void {
  assertAuthenticated(principal);
  if (!hasRoleAtLeast(principal.role, minimum)) {
    throw new Error(`FORBIDDEN: Requires at least "${minimum}" role (current: "${principal.role}").`);
  }
}

export async function registerUserAndOrg(input: {
  email: string;
  password: string;
  displayName: string;
  orgName: string;
}): Promise<{ principal: RequestPrincipal; signedToken: string }> {
  const email = input.email.trim().toLowerCase();
  const displayName = input.displayName.trim();
  const orgName = input.orgName.trim();
  if (!email || !email.includes('@')) throw new Error('Valid work email is required.');
  if (input.password.length < 8) throw new Error('Password must be at least 8 characters.');
  if (!displayName) throw new Error('Display name is required.');
  if (!orgName) throw new Error('Organisation name is required.');

  return mutatePlatformState((state) => {
    if (state.users.some((u) => u.email === email)) {
      throw new Error('An account with this email already exists.');
    }

    const now = new Date().toISOString();
    const userId = `usr_${crypto.randomBytes(6).toString('hex')}`;
    const orgId = `org_${crypto.randomBytes(6).toString('hex')}`;
    const baseSlug =
      orgName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 32) || 'workspace';
    const slug = `${baseSlug}-${crypto.randomBytes(2).toString('hex')}`;
    const cred = hashPassword(input.password);

    state.organisations.push({
      id: orgId,
      slug,
      name: orgName,
      appSlug: APP_PLATFORM_CONFIG.appSlug,
      retentionDays: 365,
      createdAt: now,
      updatedAt: now,
      settings: { uxDefaultLayer: 'executive', strictEvidenceMode: true },
    });

    state.users.push({
      id: userId,
      email,
      displayName,
      passwordHash: cred.hash,
      passwordSalt: cred.salt,
      createdAt: now,
    });

    state.memberships.push({
      orgId,
      userId,
      role: 'admin',
      restrictedRoomIds: ['room_ic_confidential', 'room_board_sensitive'],
      joinedAt: now,
    });

    const rawToken = crypto.randomBytes(32).toString('hex');
    const csrfToken = crypto.randomBytes(16).toString('hex');
    state.sessions.push({
      id: `ses_${crypto.randomBytes(6).toString('hex')}`,
      userId,
      orgId,
      tokenHash: hashToken(rawToken),
      csrfToken,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
      createdAt: now,
    });

    appendAuditLog(state, {
      orgId,
      actorId: userId,
      actorRole: 'admin',
      action: 'auth.register_org',
      resourceType: 'organisation',
      resourceId: orgId,
      details: { orgName, email },
    });

    return {
      signedToken: signToken(rawToken),
      principal: {
        authenticated: true,
        authMode: 'session-cookie',
        userId,
        email,
        displayName,
        orgId,
        orgName,
        orgSlug: slug,
        role: 'admin',
        restrictedRoomIds: ['room_ic_confidential', 'room_board_sensitive'],
        csrfToken,
        availableOrgs: [{ id: orgId, name: orgName, slug, role: 'admin' }],
      },
    };
  });
}

export async function loginWithPassword(input: {
  email: string;
  password: string;
  orgId?: string;
}): Promise<{ principal: RequestPrincipal; signedToken: string }> {
  const email = input.email.trim().toLowerCase();
  if (!email || !input.password) throw new Error('Email and password are required.');

  return mutatePlatformState((state) => {
    const user = state.users.find((u) => u.email === email);
    if (!user || !verifyPassword(input.password, user.passwordSalt, user.passwordHash)) {
      throw new Error('Invalid email or password.');
    }

    const userMemberships = state.memberships.filter((m) => m.userId === user.id);
    if (userMemberships.length === 0) {
      throw new Error('User has no active organisation memberships.');
    }
    const membership =
      (input.orgId ? userMemberships.find((m) => m.orgId === input.orgId) : undefined) ??
      userMemberships[0];
    const org = state.organisations.find((o) => o.id === membership.orgId);
    if (!org) throw new Error('Organisation not found.');

    const rawToken = crypto.randomBytes(32).toString('hex');
    const csrfToken = crypto.randomBytes(16).toString('hex');
    const now = new Date().toISOString();
    state.sessions.push({
      id: `ses_${crypto.randomBytes(6).toString('hex')}`,
      userId: user.id,
      orgId: org.id,
      tokenHash: hashToken(rawToken),
      csrfToken,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
      createdAt: now,
    });

    appendAuditLog(state, {
      orgId: org.id,
      actorId: user.id,
      actorRole: membership.role,
      action: 'auth.login',
      resourceType: 'session',
      details: { email },
    });

    const availableOrgs = userMemberships
      .map((m) => {
        const o = state.organisations.find((item) => item.id === m.orgId);
        return o ? { id: o.id, name: o.name, slug: o.slug, role: m.role } : null;
      })
      .filter((x): x is { id: string; name: string; slug: string; role: OrgRole } => Boolean(x));

    return {
      signedToken: signToken(rawToken),
      principal: {
        authenticated: true,
        authMode: 'session-cookie',
        userId: user.id,
        email: user.email,
        displayName: user.displayName,
        orgId: org.id,
        orgName: org.name,
        orgSlug: org.slug,
        role: membership.role,
        restrictedRoomIds: membership.restrictedRoomIds,
        csrfToken,
        availableOrgs,
      },
    };
  });
}

export async function logoutSession(req: NextRequest): Promise<void> {
  const cookieVal = req.cookies.get(getSessionCookieName())?.value;
  if (!cookieVal) return;
  const rawToken = verifySignedToken(cookieVal);
  if (!rawToken) return;
  const tokenHash = hashToken(rawToken);
  await mutatePlatformState((state) => {
    state.sessions = state.sessions.filter((s) => s.tokenHash !== tokenHash);
  });
}

export async function inviteOrgMember(
  principal: RequestPrincipal,
  input: {
    email: string;
    displayName: string;
    role: OrgRole;
    restrictedRoomIds?: string[];
    temporaryPassword?: string;
  }
): Promise<{ userId: string; email: string; role: OrgRole; orgId: string; temporaryPasswordIssued?: string }> {
  assertRole(principal, 'partner');
  const email = input.email.trim().toLowerCase();
  if (!email || !email.includes('@')) throw new Error('Valid email required.');

  return mutatePlatformState((state) => {
    const now = new Date().toISOString();
    let user = state.users.find((u) => u.email === email);
    let generatedTemp: string | undefined;
    if (!user) {
      const secretPass =
        input.temporaryPassword && input.temporaryPassword.length >= 8
          ? input.temporaryPassword
          : `Asc-${crypto.randomBytes(12).toString('base64url')}`;
      generatedTemp = input.temporaryPassword ? undefined : secretPass;
      const cred = hashPassword(secretPass);
      user = {
        id: `usr_${crypto.randomBytes(6).toString('hex')}`,
        email,
        displayName: input.displayName.trim() || email.split('@')[0],
        passwordHash: cred.hash,
        passwordSalt: cred.salt,
        createdAt: now,
      };
      state.users.push(user);
    }

    const existing = state.memberships.find(
      (m) => m.orgId === principal.orgId && m.userId === user!.id
    );
    if (existing) {
      existing.role = input.role;
      if (input.restrictedRoomIds) existing.restrictedRoomIds = input.restrictedRoomIds;
    } else {
      state.memberships.push({
        orgId: principal.orgId,
        userId: user.id,
        role: input.role,
        restrictedRoomIds: input.restrictedRoomIds ?? [],
        invitedBy: principal.userId,
        joinedAt: now,
      });
    }

    appendAuditLog(state, {
      orgId: principal.orgId,
      actorId: principal.userId,
      actorRole: principal.role,
      action: 'org.invite_member',
      resourceType: 'membership',
      resourceId: user.id,
      details: { email, role: input.role, restrictedRoomIds: input.restrictedRoomIds ?? [] },
    });

    return {
      userId: user.id,
      email: user.email,
      role: input.role,
      orgId: principal.orgId,
      temporaryPasswordIssued: generatedTemp,
    };
  });
}

export async function switchActiveOrg(
  req: NextRequest,
  principal: RequestPrincipal,
  targetOrgId: string
): Promise<{ principal: RequestPrincipal; signedToken: string }> {
  assertAuthenticated(principal);
  return mutatePlatformState((state) => {
    const membership = state.memberships.find(
      (m) => m.userId === principal.userId && m.orgId === targetOrgId
    );
    if (!membership) {
      throw new Error('FORBIDDEN: You do not belong to the requested organisation.');
    }
    const org = state.organisations.find((o) => o.id === targetOrgId);
    const user = state.users.find((u) => u.id === principal.userId);
    if (!org || !user) throw new Error('Organisation or user not found.');

    const rawToken = crypto.randomBytes(32).toString('hex');
    const csrfToken = crypto.randomBytes(16).toString('hex');
    const now = new Date().toISOString();
    state.sessions.push({
      id: `ses_${crypto.randomBytes(6).toString('hex')}`,
      userId: user.id,
      orgId: org.id,
      tokenHash: hashToken(rawToken),
      csrfToken,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
      createdAt: now,
    });

    const availableOrgs = state.memberships
      .filter((m) => m.userId === user.id)
      .map((m) => {
        const o = state.organisations.find((item) => item.id === m.orgId);
        return o ? { id: o.id, name: o.name, slug: o.slug, role: m.role } : null;
      })
      .filter((x): x is { id: string; name: string; slug: string; role: OrgRole } => Boolean(x));

    const oldCookie = req.cookies.get(getSessionCookieName())?.value;
    if (oldCookie) {
      const oldRaw = verifySignedToken(oldCookie);
      if (oldRaw) {
        const oldHash = hashToken(oldRaw);
        state.sessions = state.sessions.filter((s) => s.tokenHash !== oldHash);
      }
    }

    appendAuditLog(state, {
      orgId: org.id,
      actorId: user.id,
      actorRole: membership.role,
      action: 'org.switch',
      resourceType: 'organisation',
      resourceId: org.id,
      details: { orgSlug: org.slug },
    });

    return {
      signedToken: signToken(rawToken),
      principal: {
        authenticated: true,
        authMode: 'session-cookie',
        userId: user.id,
        email: user.email,
        displayName: user.displayName,
        orgId: org.id,
        orgName: org.name,
        orgSlug: org.slug,
        role: membership.role,
        restrictedRoomIds: membership.restrictedRoomIds,
        csrfToken,
        availableOrgs,
      },
    };
  });
}
