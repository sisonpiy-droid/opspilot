// OpsPilot V3 — Two-Way Least-Privilege Helpdesk & Incident Connectors
// Providers: Zendesk, Freshdesk, Intercom, PagerDuty.
// Guarantees:
// 1. Honest `unconnected` status by default until real credentials pass live verification.
// 2. AES-256-GCM encrypted credential storage via `integrations` table.
// 3. Strictly NON-FINANCIAL helpdesk actions ONLY (ingest, internal note, tags, status, assign).
//    Real payment or refund execution is PERMANENTLY PROHIBITED.
// 4. Never marks a ticket resolved unless the external connector confirms execution (HTTP 2xx + receipt).
// 5. Inbound webhooks require HMAC-SHA256 verification and event-ID replay deduplication.

import crypto from 'node:crypto';
import { decryptSecretJson, encryptSecretJson, verifyWebhookSignature } from '../platform/crypto';
import { getDb } from '../platform/db';
import { listOrgIntegrations } from '../platform/integrations';
import { safeFetchExternal } from '../platform/ssrf';
import {
  appendAuditLog,
  deleteDomainRecord,
  hasRoleAtLeast,
  listDomainRecords,
  mutatePlatformState,
  upsertDomainRecord,
} from '../platform/store';
import type { IntegrationConnection, RequestPrincipal } from '../platform/types';
import { redactPii } from './guardrails';
import { analyzeMultilingualTicket, type MultilingualTicketAnalysis } from './multilingual';
import {
  evaluateActionAgainstOrgPolicy,
  getOrgPolicyConfig,
  type PolicyEvaluationDecision,
} from './policyEngine';
import type { IncidentInput } from './types';

export type HelpdeskProvider = 'zendesk' | 'freshdesk' | 'intercom' | 'pagerduty';

export const HELPDESK_PROVIDERS: readonly HelpdeskProvider[] = [
  'zendesk',
  'freshdesk',
  'intercom',
  'pagerduty',
] as const;

export type HelpdeskNonFinancialAction =
  | 'add_internal_note'
  | 'apply_tags'
  | 'update_status'
  | 'assign_incident';

export const PERMITTED_HELPDESK_ACTIONS: readonly HelpdeskNonFinancialAction[] = [
  'add_internal_note',
  'apply_tags',
  'update_status',
  'assign_incident',
] as const;

export const LIVE_TICKET_RECORD_TYPE = 'live_ticket';

export interface WorkspaceTicket {
  id: string;
  orgId: string;
  externalTicketId?: string;
  provider: HelpdeskProvider | 'csv_import' | 'json_import' | 'manual';
  title: string;
  /** Exact verbatim customer complaint text — never silently altered */
  originalTextVerbatim: string;
  customerEmail?: string;
  orderId?: string;
  paymentId?: string;
  channel: 'zendesk' | 'freshdesk' | 'intercom' | 'pagerduty' | 'email' | 'slack';
  status:
    | 'OPEN'
    | 'TRIAGED'
    | 'SHADOW_REVIEWED'
    | 'AWAITING_APPROVAL'
    | 'BLOCKED_SAFE'
    | 'RESOLVED_CONFIRMED';
  externalResolutionConfirmed: boolean;
  tags: string[];
  assignee?: string;
  internalNotes: Array<{
    id: string;
    text: string;
    createdAt: string;
    syncedExternal: boolean;
    receiptId?: string;
  }>;
  alreadyRefunded?: boolean;
  priorRefundId?: string;
  refundsLast30d?: number;
  errorCode?: string;
  ledgerStatus?: string;
  trackingStatus?: string;
  multilingual?: MultilingualTicketAnalysis;
  createdAt: string;
  updatedAt: string;
}

export interface HelpdeskConnectorStatus {
  provider: HelpdeskProvider;
  displayName: string;
  status: IntegrationConnection['status'];
  hasCredentials: boolean;
  hasWebhookSecret: boolean;
  lastVerifiedAt?: string;
  lastSyncAt?: string;
  lastError?: string;
  syncHistory: IntegrationConnection['syncHistory'];
  webhookPath: string;
  allowedOperations: string[];
  prohibitedOperations: string[];
  requiredCredentialFields: Array<{ key: string; label: string; secret?: boolean; placeholder: string }>;
  docsNote: string;
}

export type ConnectorHttpFetcher = (
  url: string,
  init?: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'HEAD';
    headers?: Record<string, string>;
    body?: string;
    timeoutMs?: number;
  }
) => Promise<{ ok: boolean; status: number; body: string; error?: string }>;

const CONNECTOR_SPECS: Record<
  HelpdeskProvider,
  {
    displayName: string;
    requiredCredentialFields: HelpdeskConnectorStatus['requiredCredentialFields'];
    docsNote: string;
  }
> = {
  zendesk: {
    displayName: 'Zendesk Support',
    requiredCredentialFields: [
      { key: 'subdomain', label: 'Subdomain', placeholder: 'acme (for acme.zendesk.com)' },
      { key: 'email', label: 'Agent Email', placeholder: 'ops-bot@acme.com' },
      { key: 'apiToken', label: 'API Token', secret: true, placeholder: 'Zendesk API token' },
    ],
    docsNote: 'Least-privilege Zendesk Support v2 REST API (ticket read, internal notes, tags, status, assignee).',
  },
  freshdesk: {
    displayName: 'Freshdesk',
    requiredCredentialFields: [
      { key: 'domain', label: 'Freshdesk Domain', placeholder: 'acme (for acme.freshdesk.com)' },
      { key: 'apiKey', label: 'API Key', secret: true, placeholder: 'Freshdesk API key' },
    ],
    docsNote: 'Least-privilege Freshdesk v2 REST API (ticket read, private notes, tags, status, responder).',
  },
  intercom: {
    displayName: 'Intercom',
    requiredCredentialFields: [
      { key: 'accessToken', label: 'Access Token', secret: true, placeholder: 'Intercom Bearer token' },
      { key: 'adminId', label: 'Admin ID (for notes/assignment)', placeholder: 'e.g. 5129041' },
    ],
    docsNote: 'Least-privilege Intercom REST API (conversations read, internal note, tag, assign, close).',
  },
  pagerduty: {
    displayName: 'PagerDuty',
    requiredCredentialFields: [
      { key: 'apiKey', label: 'REST API Token', secret: true, placeholder: 'PagerDuty v2 REST token' },
      { key: 'fromEmail', label: 'From Email Header', placeholder: 'oncall@acme.com' },
    ],
    docsNote: 'Least-privilege PagerDuty v2 REST API (incident read, notes, acknowledge/resolve, assign).',
  },
};

const ALLOWED_OPERATIONS = [
  'ingest_tickets',
  'add_internal_note',
  'apply_tags',
  'update_status',
  'assign_incident',
];

const PROHIBITED_OPERATIONS = [
  'execute_payment',
  'execute_refund',
  'issue_direct_payout',
  'delete_ticket',
];

export function isHelpdeskProvider(value: unknown): value is HelpdeskProvider {
  return typeof value === 'string' && (HELPDESK_PROVIDERS as readonly string[]).includes(value);
}

async function defaultHttpFetch(
  url: string,
  init?: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'HEAD';
    headers?: Record<string, string>;
    body?: string;
    timeoutMs?: number;
  }
): Promise<{ ok: boolean; status: number; body: string; error?: string }> {
  const method = init?.method ?? 'GET';
  if (method === 'GET' || method === 'HEAD') {
    const res = await safeFetchExternal(url, {
      method,
      headers: init?.headers,
      timeoutMs: init?.timeoutMs ?? 8000,
    });
    return { ok: res.ok, status: res.status, body: res.body, error: res.error };
  }

  // For POST/PUT/PATCH, validate URL via SSRF guard first then perform bounded fetch
  const { assertSafeExternalUrl } = await import('../platform/ssrf');
  const safeUrl = await assertSafeExternalUrl(url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), init?.timeoutMs ?? 8000);
  try {
    const res = await fetch(safeUrl.toString(), {
      method,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(init?.headers ?? {}),
      },
      body: init?.body,
      redirect: 'error',
      signal: controller.signal,
    });
    const text = await res.text();
    return {
      ok: res.ok,
      status: res.status,
      body: text.slice(0, 100_000),
      error: res.ok ? undefined : `Upstream returned HTTP ${res.status}`,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      body: '',
      error: err instanceof Error ? err.message : 'External connector request failed',
    };
  } finally {
    clearTimeout(timer);
  }
}

function sanitizeSubdomain(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\.(zendesk|freshdesk)\.com.*$/i, '')
    .replace(/[^a-z0-9-]/g, '');
}

function buildProviderAuth(
  provider: HelpdeskProvider,
  creds: Record<string, unknown>
): { baseUrl: string; probeUrl: string; headers: Record<string, string> } | { error: string } {
  if (provider === 'zendesk') {
    const sub = sanitizeSubdomain(String(creds.subdomain ?? ''));
    const email = String(creds.email ?? '').trim();
    const token = String(creds.apiToken ?? creds.apiKey ?? '').trim();
    if (!sub || !email || !token) {
      return { error: 'Zendesk requires subdomain, email, and apiToken.' };
    }
    const baseUrl = `https://${sub}.zendesk.com/api/v2`;
    return {
      baseUrl,
      probeUrl: `${baseUrl}/users/me.json`,
      headers: {
        Authorization: `Basic ${Buffer.from(`${email}/token:${token}`).toString('base64')}`,
        Accept: 'application/json',
      },
    };
  }

  if (provider === 'freshdesk') {
    const dom = sanitizeSubdomain(String(creds.domain ?? creds.subdomain ?? ''));
    const apiKey = String(creds.apiKey ?? '').trim();
    if (!dom || !apiKey) {
      return { error: 'Freshdesk requires domain and apiKey.' };
    }
    const baseUrl = `https://${dom}.freshdesk.com/api/v2`;
    return {
      baseUrl,
      probeUrl: `${baseUrl}/agents/me`,
      headers: {
        Authorization: `Basic ${Buffer.from(`${apiKey}:X`).toString('base64')}`,
        Accept: 'application/json',
      },
    };
  }

  if (provider === 'intercom') {
    const token = String(creds.accessToken ?? creds.apiKey ?? '').trim();
    if (!token) {
      return { error: 'Intercom requires accessToken.' };
    }
    const baseUrl = 'https://api.intercom.io';
    return {
      baseUrl,
      probeUrl: `${baseUrl}/me`,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        'Intercom-Version': '2.11',
      },
    };
  }

  // pagerduty
  const apiKey = String(creds.apiKey ?? '').trim();
  const fromEmail = String(creds.fromEmail ?? '').trim();
  if (!apiKey) {
    return { error: 'PagerDuty requires apiKey.' };
  }
  const baseUrl = 'https://api.pagerduty.com';
  return {
    baseUrl,
    probeUrl: `${baseUrl}/abilities`,
    headers: {
      Authorization: `Token token=${apiKey}`,
      Accept: 'application/vnd.pagerduty+json;version=2',
      ...(fromEmail ? { From: fromEmail } : {}),
    },
  };
}

// ============================================================================
// LIVE WORKSPACE TICKET STORE (Per-Org in domain_records — ZERO FAKE SEEDS)
// ============================================================================

export async function listLiveWorkspaceTickets(
  principal: Pick<RequestPrincipal, 'orgId' | 'role' | 'restrictedRoomIds'>
): Promise<WorkspaceTicket[]> {
  const rows = await listDomainRecords<WorkspaceTicket>(principal, LIVE_TICKET_RECORD_TYPE);
  return rows
    .map((r) => r.payload)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function upsertLiveWorkspaceTickets(
  principal: RequestPrincipal,
  inputs: Array<
    IncidentInput & {
      id?: string;
      externalTicketId?: string;
      tags?: string[];
      alreadyRefunded?: boolean;
      priorRefundId?: string;
      refundsLast30d?: number;
      errorCode?: string;
      ledgerStatus?: string;
      trackingStatus?: string;
    }
  >,
  sourceProvider: WorkspaceTicket['provider']
): Promise<WorkspaceTicket[]> {
  const policy = await getOrgPolicyConfig(principal);
  const now = new Date().toISOString();
  const saved: WorkspaceTicket[] = [];

  for (const item of inputs) {
    // Preserve exact customer text verbatim without altering wording/script
    const verbatim = String(item.message ?? '');
    if (!verbatim.trim()) continue;

    const id =
      item.id?.trim() ||
      (item.externalTicketId ? `${sourceProvider}_${item.externalTicketId}` : `tkt_${crypto.randomBytes(5).toString('hex')}`);

    const multilingual = await analyzeMultilingualTicket(verbatim, {
      title: item.title,
      customInjectionPatterns: policy.customInjectionPatterns,
      customPiiRules: policy.privacyPiiRules.customPiiRules,
    });

    const channelMap = (ch?: string): WorkspaceTicket['channel'] => {
      if (ch === 'zendesk' || ch === 'freshdesk' || ch === 'intercom' || ch === 'pagerduty' || ch === 'email' || ch === 'slack') {
        return ch;
      }
      if (sourceProvider === 'zendesk' || sourceProvider === 'freshdesk' || sourceProvider === 'intercom' || sourceProvider === 'pagerduty') {
        return sourceProvider;
      }
      return 'intercom';
    };

    const ticket: WorkspaceTicket = {
      id,
      orgId: principal.orgId,
      externalTicketId: item.externalTicketId,
      provider: sourceProvider,
      title: item.title?.trim() || `Support Ticket ${id}`,
      originalTextVerbatim: verbatim,
      customerEmail: item.customerEmail?.trim() || multilingual.extractedEntities.emails[0],
      orderId: item.orderId?.trim() || multilingual.extractedEntities.orderIds[0],
      paymentId: item.paymentId?.trim() || multilingual.extractedEntities.paymentIds[0],
      channel: channelMap(item.channel),
      status: 'OPEN',
      externalResolutionConfirmed: false,
      tags: Array.isArray(item.tags) ? item.tags : [],
      internalNotes: [],
      alreadyRefunded: item.alreadyRefunded,
      priorRefundId: item.priorRefundId,
      refundsLast30d: item.refundsLast30d,
      errorCode: item.errorCode || multilingual.extractedEntities.errorCodes[0],
      ledgerStatus: item.ledgerStatus,
      trackingStatus: item.trackingStatus,
      multilingual,
      createdAt: now,
      updatedAt: now,
    };

    await upsertDomainRecord(principal, LIVE_TICKET_RECORD_TYPE, ticket.id, ticket);
    saved.push(ticket);
  }

  if (saved.length > 0) {
    await mutatePlatformState((state) => {
      appendAuditLog(state, {
        orgId: principal.orgId,
        actorId: principal.userId,
        actorRole: principal.role,
        action: 'tickets.ingested',
        resourceType: LIVE_TICKET_RECORD_TYPE,
        details: { count: saved.length, provider: sourceProvider },
      });
    });
  }

  return saved;
}

export async function deleteLiveWorkspaceTicket(
  principal: RequestPrincipal,
  ticketId: string
): Promise<boolean> {
  if (principal.authenticated && !hasRoleAtLeast(principal.role, 'analyst')) {
    throw new Error('FORBIDDEN: Analyst role or higher required to delete workspace tickets.');
  }
  return deleteDomainRecord(principal, LIVE_TICKET_RECORD_TYPE, ticketId);
}

// ============================================================================
// CONNECTOR STATUS, LIVE CONNECTIVITY TEST & CREDENTIAL VAULT
// ============================================================================

export async function listHelpdeskConnectors(
  principal: RequestPrincipal
): Promise<HelpdeskConnectorStatus[]> {
  const [all, db] = await Promise.all([listOrgIntegrations(principal), getDb()]);
  const secretRows = await db.query<{ provider: string; webhook_secret_hash: string | null }>(
    'SELECT provider, webhook_secret_hash FROM integrations WHERE org_id = $1',
    [principal.orgId]
  );
  const webhookSecretMap = new Map<string, boolean>();
  for (const r of secretRows.rows) {
    webhookSecretMap.set(String(r.provider), Boolean(r.webhook_secret_hash));
  }

  return HELPDESK_PROVIDERS.map((provider) => {
    const spec = CONNECTOR_SPECS[provider];
    const row = all.find((i) => i.provider === provider);
    return {
      provider,
      displayName: spec.displayName,
      status: row?.status ?? 'unconnected',
      hasCredentials: row?.hasCredentials ?? false,
      hasWebhookSecret: webhookSecretMap.get(provider) ?? false,
      lastVerifiedAt: row?.lastVerifiedAt,
      lastSyncAt: row?.lastSyncAt,
      lastError: row?.lastError,
      syncHistory: row?.syncHistory ?? [],
      webhookPath: `/api/connectors/webhook/${provider}`,
      allowedOperations: [...ALLOWED_OPERATIONS],
      prohibitedOperations: [...PROHIBITED_OPERATIONS],
      requiredCredentialFields: spec.requiredCredentialFields,
      docsNote: spec.docsNote,
    };
  });
}

export async function connectAndVerifyHelpdeskConnector(
  principal: RequestPrincipal,
  input: {
    provider: HelpdeskProvider;
    credentials?: Record<string, string>;
    webhookSecret?: string;
    disconnect?: boolean;
    customFetcher?: ConnectorHttpFetcher;
  }
): Promise<HelpdeskConnectorStatus> {
  if (principal.authenticated && !hasRoleAtLeast(principal.role, 'partner')) {
    throw new Error('FORBIDDEN: Only Partner or Admin roles may configure helpdesk connectors.');
  }
  const spec = CONNECTOR_SPECS[input.provider];
  const db = await getDb();
  const now = new Date().toISOString();

  if (input.disconnect) {
    await db.query('DELETE FROM integrations WHERE org_id = $1 AND provider = $2', [
      principal.orgId,
      input.provider,
    ]);
    await mutatePlatformState((state) => {
      appendAuditLog(state, {
        orgId: principal.orgId,
        actorId: principal.userId,
        actorRole: principal.role,
        action: 'connector.disconnected',
        resourceType: 'integration',
        resourceId: input.provider,
        details: { provider: input.provider },
      });
    });
    const list = await listHelpdeskConnectors(principal);
    return list.find((c) => c.provider === input.provider)!;
  }

  const creds: Record<string, string> = { ...(input.credentials ?? {}) };
  if (input.webhookSecret?.trim()) {
    creds.__webhookSecret = input.webhookSecret.trim();
  }

  const authBuilt = buildProviderAuth(input.provider, creds);
  let status: IntegrationConnection['status'] = 'unconnected';
  let lastVerifiedAt: string | undefined;
  let lastError: string | undefined;

  if ('error' in authBuilt) {
    status = 'unconnected';
    lastError = authBuilt.error;
  } else {
    const fetcher = input.customFetcher ?? defaultHttpFetch;
    const probe = await fetcher(authBuilt.probeUrl, {
      method: 'GET',
      headers: authBuilt.headers,
      timeoutMs: 7000,
    });
    if (probe.ok) {
      status = 'connected';
      lastVerifiedAt = now;
    } else if (probe.status === 401 || probe.status === 403) {
      status = 'auth_error';
      lastError = `${spec.displayName} rejected credentials (HTTP ${probe.status}).`;
    } else {
      status = 'degraded';
      lastError = probe.error || `${spec.displayName} connectivity probe returned HTTP ${probe.status}.`;
    }
  }

  const credsToStore: Record<string, string> = { ...creds };
  if (input.webhookSecret?.trim()) {
    credsToStore.webhookSecret = input.webhookSecret.trim();
  }
  const hasAnyCred = Object.values(credsToStore).some((v) => v.trim().length > 0);
  const encrypted = hasAnyCred ? encryptSecretJson(credsToStore, 'v1') : null;
  const webhookSecretHash = input.webhookSecret?.trim()
    ? crypto.createHash('sha256').update(input.webhookSecret.trim()).digest('hex')
    : null;

  const history = [
    {
      timestamp: now,
      status: status === 'connected' ? ('ok' as const) : ('error' as const),
      recordsSynced: 0,
      message:
        status === 'connected'
          ? `Live least-privilege connectivity verified against ${spec.displayName}.`
          : lastError || 'Unverified credentials.',
    },
  ];

  const id = `int_${crypto.randomBytes(5).toString('hex')}`;
  await db.query(
    `INSERT INTO integrations (
      id, org_id, provider, display_name, category, status, auth_type, encrypted_config, key_version,
      field_mapping_json, webhook_secret_hash, last_verified_at, last_sync_at, last_error, sync_history_json, updated_at
    ) VALUES ($1,$2,$3,$4,'helpdesk',$5,'api_key',$6,'v1',$7::jsonb,$8,$9,$10,$11,$12::jsonb,$13)
    ON CONFLICT (org_id, provider) DO UPDATE SET
      status=EXCLUDED.status,
      encrypted_config=COALESCE(EXCLUDED.encrypted_config, integrations.encrypted_config),
      webhook_secret_hash=COALESCE(EXCLUDED.webhook_secret_hash, integrations.webhook_secret_hash),
      last_verified_at=EXCLUDED.last_verified_at,
      last_error=EXCLUDED.last_error,
      sync_history_json=EXCLUDED.sync_history_json,
      updated_at=EXCLUDED.updated_at`,
    [
      id,
      principal.orgId,
      input.provider,
      spec.displayName,
      status,
      encrypted,
      JSON.stringify({ allowedOperations: ALLOWED_OPERATIONS, prohibitedOperations: PROHIBITED_OPERATIONS }),
      webhookSecretHash,
      lastVerifiedAt ?? null,
      null,
      lastError ?? null,
      JSON.stringify(history),
      now,
    ]
  );

  await mutatePlatformState((state) => {
    appendAuditLog(state, {
      orgId: principal.orgId,
      actorId: principal.userId,
      actorRole: principal.role,
      action: 'connector.verified',
      resourceType: 'integration',
      resourceId: input.provider,
      details: { provider: input.provider, status, lastError: lastError ?? null },
    });
  });

  const list = await listHelpdeskConnectors(principal);
  return list.find((c) => c.provider === input.provider)!;
}

async function loadVerifiedConnectorRecord(
  orgId: string,
  provider: HelpdeskProvider
): Promise<{
  status: string;
  creds: Record<string, unknown> | null;
} | null> {
  const db = await getDb();
  const res = await db.query<{ status: string; encrypted_config: string | null }>(
    'SELECT status, encrypted_config FROM integrations WHERE org_id = $1 AND provider = $2',
    [orgId, provider]
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    status: String(row.status),
    creds: row.encrypted_config ? decryptSecretJson(String(row.encrypted_config)) : null,
  };
}

// ============================================================================
// TICKET INGESTION FROM CONNECTED HELPDESK
// ============================================================================

function mapVendorItemsToTicketInputs(
  provider: HelpdeskProvider,
  rawJson: unknown
): Array<IncidentInput & { externalTicketId: string; tags?: string[] }> {
  const out: Array<IncidentInput & { externalTicketId: string; tags?: string[] }> = [];
  if (!rawJson || typeof rawJson !== 'object') return out;
  const obj = rawJson as Record<string, unknown>;

  if (provider === 'zendesk') {
    const items = Array.isArray(obj.tickets) ? obj.tickets : [];
    for (const raw of items) {
      if (!raw || typeof raw !== 'object') continue;
      const t = raw as Record<string, unknown>;
      const desc = String(t.description ?? t.comment ?? '');
      if (!desc.trim()) continue;
      out.push({
        externalTicketId: String(t.id ?? crypto.randomBytes(4).toString('hex')),
        title: String(t.subject ?? 'Zendesk Ticket'),
        message: desc, // Preserved verbatim
        customerEmail:
          typeof t.requester_email === 'string'
            ? t.requester_email
            : typeof (t.requester as Record<string, unknown> | undefined)?.email === 'string'
              ? String((t.requester as Record<string, unknown>).email)
              : undefined,
        channel: 'zendesk',
        tags: Array.isArray(t.tags) ? t.tags.map(String) : [],
      });
    }
  } else if (provider === 'freshdesk') {
    const items = Array.isArray(rawJson) ? rawJson : Array.isArray(obj.results) ? obj.results : [];
    for (const raw of items) {
      if (!raw || typeof raw !== 'object') continue;
      const t = raw as Record<string, unknown>;
      const desc = String(t.description_text ?? t.description ?? '');
      if (!desc.trim()) continue;
      out.push({
        externalTicketId: String(t.id ?? crypto.randomBytes(4).toString('hex')),
        title: String(t.subject ?? 'Freshdesk Ticket'),
        message: desc,
        customerEmail: typeof t.email === 'string' ? t.email : undefined,
        channel: 'intercom',
        tags: Array.isArray(t.tags) ? t.tags.map(String) : [],
      });
    }
  } else if (provider === 'intercom') {
    const items = Array.isArray(obj.conversations) ? obj.conversations : [];
    for (const raw of items) {
      if (!raw || typeof raw !== 'object') continue;
      const c = raw as Record<string, unknown>;
      const src = (c.source ?? {}) as Record<string, unknown>;
      const author = (src.author ?? {}) as Record<string, unknown>;
      const body = String(src.body ?? c.body ?? '');
      if (!body.trim()) continue;
      out.push({
        externalTicketId: String(c.id ?? crypto.randomBytes(4).toString('hex')),
        title: String(c.title ?? src.subject ?? 'Intercom Conversation'),
        message: body,
        customerEmail: typeof author.email === 'string' ? author.email : undefined,
        channel: 'intercom',
        tags: [],
      });
    }
  } else if (provider === 'pagerduty') {
    const items = Array.isArray(obj.incidents) ? obj.incidents : [];
    for (const raw of items) {
      if (!raw || typeof raw !== 'object') continue;
      const inc = raw as Record<string, unknown>;
      const bodyObj = (inc.body ?? {}) as Record<string, unknown>;
      const desc = String(bodyObj.details ?? inc.description ?? inc.summary ?? inc.title ?? '');
      if (!desc.trim()) continue;
      out.push({
        externalTicketId: String(inc.id ?? crypto.randomBytes(4).toString('hex')),
        title: String(inc.title ?? inc.summary ?? 'PagerDuty Incident'),
        message: desc,
        channel: 'pagerduty',
        tags: [String(inc.urgency ?? 'high')],
      });
    }
  }

  return out;
}

export async function ingestTicketsFromConnector(
  principal: RequestPrincipal,
  provider: HelpdeskProvider,
  options?: { limit?: number; customFetcher?: ConnectorHttpFetcher }
): Promise<{
  ok: boolean;
  provider: HelpdeskProvider;
  ingestedCount: number;
  tickets: WorkspaceTicket[];
  error?: string;
}> {
  const savedConn = await loadVerifiedConnectorRecord(principal.orgId, provider);
  if (!savedConn || savedConn.status !== 'connected' || !savedConn.creds) {
    return {
      ok: false,
      provider,
      ingestedCount: 0,
      tickets: [],
      error: `CONNECTOR_UNCONNECTED: ${CONNECTOR_SPECS[provider].displayName} is not connected and verified. Save verified credentials first.`,
    };
  }

  const authBuilt = buildProviderAuth(provider, savedConn.creds);
  if ('error' in authBuilt) {
    return { ok: false, provider, ingestedCount: 0, tickets: [], error: authBuilt.error };
  }

  const limit = Math.max(1, Math.min(50, options?.limit ?? 20));
  const listUrl =
    provider === 'zendesk'
      ? `${authBuilt.baseUrl}/tickets.json?per_page=${limit}`
      : provider === 'freshdesk'
        ? `${authBuilt.baseUrl}/tickets?per_page=${limit}&include=description`
        : provider === 'intercom'
          ? `${authBuilt.baseUrl}/conversations?per_page=${limit}`
          : `${authBuilt.baseUrl}/incidents?limit=${limit}&statuses[]=triggered&statuses[]=acknowledged`;

  const fetcher = options?.customFetcher ?? defaultHttpFetch;
  const res = await fetcher(listUrl, { method: 'GET', headers: authBuilt.headers, timeoutMs: 8000 });
  if (!res.ok) {
    return {
      ok: false,
      provider,
      ingestedCount: 0,
      tickets: [],
      error: res.error || `Failed to fetch tickets from ${provider} (HTTP ${res.status}).`,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(res.body);
  } catch {
    return {
      ok: false,
      provider,
      ingestedCount: 0,
      tickets: [],
      error: `${provider} returned non-JSON ticket list.`,
    };
  }

  const mapped = mapVendorItemsToTicketInputs(provider, parsed);
  const tickets = await upsertLiveWorkspaceTickets(principal, mapped, provider);

  const db = await getDb();
  const now = new Date().toISOString();
  await db.query(
    'UPDATE integrations SET last_sync_at = $1, updated_at = $2 WHERE org_id = $3 AND provider = $4',
    [now, now, principal.orgId, provider]
  );

  return {
    ok: true,
    provider,
    ingestedCount: tickets.length,
    tickets,
  };
}

// ============================================================================
// TWO-WAY PERMITTED NON-FINANCIAL HELPDESK ACTIONS (VERIFIED RECEIPT REQUIRED)
// ============================================================================

export async function executePermittedHelpdeskAction(
  principal: RequestPrincipal,
  input: {
    provider: HelpdeskProvider;
    externalTicketId: string;
    ticketRecordId?: string;
    actionType: string;
    noteBody?: string;
    tags?: string[];
    statusValue?: string;
    assignee?: string;
    hasHumanApproval?: boolean;
    customFetcher?: ConnectorHttpFetcher;
  }
): Promise<{
  ok: boolean;
  confirmed: boolean;
  ticketMarkedResolved: boolean;
  provider: HelpdeskProvider;
  actionType: string;
  status: 'confirmed' | 'blocked_policy' | 'unconnected' | 'failed';
  receiptId?: string;
  httpStatus?: number;
  error?: string;
  policyDecision?: PolicyEvaluationDecision;
}> {
  const policy = await getOrgPolicyConfig(principal);
  const savedConn = await loadVerifiedConnectorRecord(principal.orgId, input.provider);
  const connectorVerified = Boolean(savedConn && savedConn.status === 'connected' && savedConn.creds);

  const policyDecision = evaluateActionAgainstOrgPolicy(policy, {
    actionType: input.actionType,
    hasHumanApproval: input.hasHumanApproval,
    connectorVerified,
  });

  if (!policyDecision.allowed) {
    return {
      ok: false,
      confirmed: false,
      ticketMarkedResolved: false,
      provider: input.provider,
      actionType: input.actionType,
      status: policyDecision.hardInvariantTriggered ? 'blocked_policy' : connectorVerified ? 'blocked_policy' : 'unconnected',
      error: policyDecision.blockedReasons.join(' '),
      policyDecision,
    };
  }

  if (!(PERMITTED_HELPDESK_ACTIONS as readonly string[]).includes(input.actionType)) {
    return {
      ok: false,
      confirmed: false,
      ticketMarkedResolved: false,
      provider: input.provider,
      actionType: input.actionType,
      status: 'blocked_policy',
      error: `ACTION_NOT_PERMITTED: Only non-financial helpdesk actions (${PERMITTED_HELPDESK_ACTIONS.join(', ')}) are supported.`,
      policyDecision,
    };
  }

  if (!connectorVerified || !savedConn?.creds) {
    return {
      ok: false,
      confirmed: false,
      ticketMarkedResolved: false,
      provider: input.provider,
      actionType: input.actionType,
      status: 'unconnected',
      error: `CONNECTOR_UNCONNECTED: ${CONNECTOR_SPECS[input.provider].displayName} is not connected. Cannot mutate external ticket.`,
      policyDecision,
    };
  }

  const authBuilt = buildProviderAuth(input.provider, savedConn.creds);
  if ('error' in authBuilt) {
    return {
      ok: false,
      confirmed: false,
      ticketMarkedResolved: false,
      provider: input.provider,
      actionType: input.actionType,
      status: 'unconnected',
      error: authBuilt.error,
      policyDecision,
    };
  }

  // Always redact PII before any outbound note leaves OpsPilot
  const safeNote = input.noteBody
    ? redactPii(input.noteBody, policy.privacyPiiRules.customPiiRules).redactedText
    : '';
  const extId = encodeURIComponent(input.externalTicketId.trim());
  const action = input.actionType as HelpdeskNonFinancialAction;

  let url = '';
  let method: 'POST' | 'PUT' = 'PUT';
  let payload: Record<string, unknown> = {};

  if (input.provider === 'zendesk') {
    url = `${authBuilt.baseUrl}/tickets/${extId}.json`;
    method = 'PUT';
    if (action === 'add_internal_note') {
      payload = { ticket: { comment: { body: safeNote, public: false } } };
    } else if (action === 'apply_tags') {
      payload = { ticket: { additional_tags: input.tags ?? [] } };
    } else if (action === 'update_status') {
      payload = { ticket: { status: input.statusValue ?? 'open' } };
    } else {
      payload = { ticket: { assignee_email: input.assignee } };
    }
  } else if (input.provider === 'freshdesk') {
    if (action === 'add_internal_note') {
      url = `${authBuilt.baseUrl}/tickets/${extId}/notes`;
      method = 'POST';
      payload = { body: safeNote, private: true };
    } else {
      url = `${authBuilt.baseUrl}/tickets/${extId}`;
      method = 'PUT';
      if (action === 'apply_tags') payload = { tags: input.tags ?? [] };
      else if (action === 'update_status') payload = { status: input.statusValue === 'resolved' ? 4 : 2 };
      else payload = { responder_id: input.assignee };
    }
  } else if (input.provider === 'intercom') {
    const adminId = String(savedConn.creds.adminId ?? 'opspilot_admin');
    if (action === 'add_internal_note') {
      url = `${authBuilt.baseUrl}/conversations/${extId}/reply`;
      method = 'POST';
      payload = { message_type: 'note', type: 'admin', admin_id: adminId, body: safeNote };
    } else if (action === 'apply_tags') {
      url = `${authBuilt.baseUrl}/conversations/${extId}/tags`;
      method = 'POST';
      payload = { id: (input.tags ?? ['opspilot_triaged'])[0], admin_id: adminId };
    } else if (action === 'assign_incident') {
      url = `${authBuilt.baseUrl}/conversations/${extId}/parts`;
      method = 'POST';
      payload = { message_type: 'assignment', type: 'admin', admin_id: adminId, assignee_id: input.assignee };
    } else {
      url = `${authBuilt.baseUrl}/conversations/${extId}/parts`;
      method = 'POST';
      payload = {
        message_type: input.statusValue === 'closed' || input.statusValue === 'resolved' ? 'close' : 'open',
        type: 'admin',
        admin_id: adminId,
      };
    }
  } else {
    // pagerduty
    if (action === 'add_internal_note') {
      url = `${authBuilt.baseUrl}/incidents/${extId}/notes`;
      method = 'POST';
      payload = { note: { content: safeNote } };
    } else {
      url = `${authBuilt.baseUrl}/incidents/${extId}`;
      method = 'PUT';
      if (action === 'update_status') {
        payload = {
          incident: {
            type: 'incident_reference',
            status: input.statusValue === 'resolved' ? 'resolved' : 'acknowledged',
          },
        };
      } else if (action === 'assign_incident') {
        payload = {
          incident: {
            type: 'incident_reference',
            assignments: [{ assignee: { id: input.assignee, type: 'user_reference' } }],
          },
        };
      } else {
        payload = { incident: { type: 'incident_reference', title: `[${(input.tags ?? []).join(',')}]` } };
      }
    }
  }

  const fetcher = input.customFetcher ?? defaultHttpFetch;
  const response = await fetcher(url, {
    method,
    headers: authBuilt.headers,
    body: JSON.stringify(payload),
    timeoutMs: 8000,
  });

  if (!response.ok) {
    // HONESTY INVARIANT: Never mark ticket resolved when external API fails!
    await mutatePlatformState((state) => {
      appendAuditLog(state, {
        orgId: principal.orgId,
        actorId: principal.userId,
        actorRole: principal.role,
        action: 'connector.action_failed',
        resourceType: 'live_ticket',
        resourceId: input.ticketRecordId ?? input.externalTicketId,
        details: {
          provider: input.provider,
          actionType: action,
          httpStatus: response.status,
          error: response.error ?? 'Upstream rejected request',
        },
      });
    });
    return {
      ok: false,
      confirmed: false,
      ticketMarkedResolved: false,
      provider: input.provider,
      actionType: action,
      status: 'failed',
      httpStatus: response.status,
      error: response.error || `${CONNECTOR_SPECS[input.provider].displayName} returned HTTP ${response.status} — ticket NOT marked resolved.`,
      policyDecision,
    };
  }

  // Extract confirmation receipt ID from provider response
  let receiptId = `rcpt_${input.provider}_${crypto.randomBytes(4).toString('hex')}`;
  try {
    const parsed = JSON.parse(response.body) as Record<string, unknown>;
    const candidate =
      parsed.id ??
      (parsed.ticket as Record<string, unknown> | undefined)?.id ??
      (parsed.note as Record<string, unknown> | undefined)?.id ??
      (parsed.incident as Record<string, unknown> | undefined)?.id;
    if (candidate !== undefined && candidate !== null && String(candidate).trim()) {
      receiptId = `${input.provider}:${String(candidate)}`;
    }
  } catch {
    // Keep generated correlation receipt for 204/empty 2xx responses
  }

  const wantsResolve =
    action === 'update_status' &&
    ['resolved', 'solved', 'closed'].includes((input.statusValue ?? '').toLowerCase());

  // Update persisted live ticket record if present
  if (input.ticketRecordId) {
    const existing = (await listLiveWorkspaceTickets(principal)).find(
      (t) => t.id === input.ticketRecordId
    );
    if (existing) {
      const now = new Date().toISOString();
      const updated: WorkspaceTicket = {
        ...existing,
        updatedAt: now,
        tags:
          action === 'apply_tags'
            ? [...new Set([...existing.tags, ...(input.tags ?? [])])]
            : existing.tags,
        assignee: action === 'assign_incident' ? input.assignee : existing.assignee,
        status: wantsResolve ? 'RESOLVED_CONFIRMED' : existing.status,
        externalResolutionConfirmed: wantsResolve ? true : existing.externalResolutionConfirmed,
        internalNotes:
          action === 'add_internal_note'
            ? [
                {
                  id: `note_${crypto.randomBytes(4).toString('hex')}`,
                  text: safeNote,
                  createdAt: now,
                  syncedExternal: true,
                  receiptId,
                },
                ...existing.internalNotes,
              ]
            : existing.internalNotes,
      };
      await upsertDomainRecord(principal, LIVE_TICKET_RECORD_TYPE, updated.id, updated);
    }
  }

  await mutatePlatformState((state) => {
    appendAuditLog(state, {
      orgId: principal.orgId,
      actorId: principal.userId,
      actorRole: principal.role,
      action: 'connector.action_confirmed',
      resourceType: 'live_ticket',
      resourceId: input.ticketRecordId ?? input.externalTicketId,
      details: {
        provider: input.provider,
        actionType: action,
        receiptId,
        httpStatus: response.status,
        ticketMarkedResolved: wantsResolve,
      },
    });
  });

  return {
    ok: true,
    confirmed: true,
    ticketMarkedResolved: wantsResolve,
    provider: input.provider,
    actionType: action,
    status: 'confirmed',
    receiptId,
    httpStatus: response.status,
    policyDecision,
  };
}

// ============================================================================
// INBOUND HMAC-VERIFIED WEBHOOK INGESTION
// ============================================================================

export async function handleInboundHelpdeskWebhook(input: {
  orgId: string;
  provider: HelpdeskProvider;
  rawBody: string;
  signatureHeader: string | null;
  eventId?: string;
}): Promise<{
  ok: boolean;
  verified: boolean;
  deduplicated: boolean;
  ticket?: WorkspaceTicket;
  error?: string;
  httpStatus: number;
}> {
  const savedConn = await loadVerifiedConnectorRecord(input.orgId, input.provider);
  const webhookSecret =
    typeof savedConn?.creds?.__webhookSecret === 'string'
      ? savedConn.creds.__webhookSecret.trim()
      : '';

  if (!savedConn || !webhookSecret) {
    return {
      ok: false,
      verified: false,
      deduplicated: false,
      error: `WEBHOOK_UNCONFIGURED: No webhook signing secret saved for ${input.provider} in org ${input.orgId}.`,
      httpStatus: 401,
    };
  }

  const rawSig = (input.signatureHeader ?? '').trim();
  const normalizedSig = rawSig.startsWith('sha256=') ? rawSig : `sha256=${rawSig}`;
  if (!rawSig || !verifyWebhookSignature(input.rawBody, normalizedSig, webhookSecret)) {
    return {
      ok: false,
      verified: false,
      deduplicated: false,
      error: 'INVALID_WEBHOOK_SIGNATURE: HMAC-SHA256 verification failed.',
      httpStatus: 401,
    };
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(input.rawBody) as Record<string, unknown>;
  } catch {
    return {
      ok: false,
      verified: true,
      deduplicated: false,
      error: 'Invalid JSON webhook body.',
      httpStatus: 400,
    };
  }

  const payloadHash = crypto.createHash('sha256').update(input.rawBody).digest('hex');
  const eventId =
    input.eventId?.trim() ||
    String(parsed.event_id ?? parsed.id ?? `evt_${payloadHash.slice(0, 16)}`);

  const db = await getDb();
  const existing = await db.query<{ id: string }>(
    'SELECT id FROM webhook_deliveries WHERE org_id = $1 AND provider = $2 AND event_id = $3',
    [input.orgId, input.provider, eventId]
  );
  if (existing.rows.length > 0) {
    return {
      ok: true,
      verified: true,
      deduplicated: true,
      httpStatus: 200,
    };
  }

  const now = new Date().toISOString();
  await db.query(
    `INSERT INTO webhook_deliveries (id, org_id, provider, event_id, payload_hash, verified, received_at)
     VALUES ($1,$2,$3,$4,$5,1,$6)`,
    [`whd_${crypto.randomBytes(5).toString('hex')}`, input.orgId, input.provider, eventId, payloadHash, now]
  );

  // Normalize single webhook event into WorkspaceTicket preserving verbatim text
  const ticketObj = (parsed.ticket ?? parsed.incident ?? parsed.conversation ?? parsed) as Record<
    string,
    unknown
  >;
  const sourceObj = (ticketObj.source ?? {}) as Record<string, unknown>;
  const message = String(
    ticketObj.description_text ??
      ticketObj.description ??
      ticketObj.message ??
      sourceObj.body ??
      ticketObj.body ??
      ''
  );
  const title = String(
    ticketObj.subject ?? ticketObj.title ?? sourceObj.subject ?? `${CONNECTOR_SPECS[input.provider].displayName} Event`
  );
  const externalTicketId = String(ticketObj.id ?? eventId);

  const syntheticPrincipal: RequestPrincipal = {
    authenticated: true,
    authMode: 'scheduler-token',
    userId: `webhook:${input.provider}`,
    email: `webhook@${input.provider}.local`,
    displayName: `${CONNECTOR_SPECS[input.provider].displayName} Webhook`,
    orgId: input.orgId,
    orgName: input.orgId,
    orgSlug: input.orgId,
    role: 'analyst',
    restrictedRoomIds: [],
    availableOrgs: [],
  };

  const saved = await upsertLiveWorkspaceTickets(
    syntheticPrincipal,
    [
      {
        externalTicketId,
        title,
        message: message || title,
        customerEmail:
          typeof ticketObj.requester_email === 'string'
            ? ticketObj.requester_email
            : typeof ticketObj.email === 'string'
              ? ticketObj.email
              : undefined,
        channel: input.provider,
        tags: Array.isArray(ticketObj.tags) ? ticketObj.tags.map(String) : ['webhook_ingested'],
      },
    ],
    input.provider
  );

  return {
    ok: true,
    verified: true,
    deduplicated: false,
    ticket: saved[0],
    httpStatus: 201,
  };
}
