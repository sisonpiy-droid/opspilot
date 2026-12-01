import crypto from "node:crypto";
import type {
  TriageSession,
  WebhookDeliveryRecord,
  WebhookProvider,
} from "./types.ts";

export interface SsrfValidationResult {
  valid: boolean;
  reason?: string;
  normalizedUrl?: string;
}

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata",
  "metadata.google.internal",
  "metadata.goog",
  "instance-data",
  "host.docker.internal",
  "gateway.docker.internal",
  "kubernetes.default.svc",
]);

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split(".");
  if (parts.length !== 4) return false;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;

  const [a, b] = nums;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8 RFC1918
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & AWS/GCP/Azure metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 RFC1918
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 RFC1918
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 192 && b === 0) return true; // 192.0.0.0/24 / 192.0.2.0/24
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmark
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function isPrivateOrReservedIpv6(host: string): boolean {
  const clean = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (clean === "::" || clean === "::1" || clean === "0:0:0:0:0:0:0:1") return true;
  if (clean.startsWith("fe80:") || clean.startsWith("fe9") || clean.startsWith("fea") || clean.startsWith("feb")) {
    return true; // link-local fe80::/10
  }
  if (clean.startsWith("fc") || clean.startsWith("fd")) return true; // unique local fc00::/7
  if (clean.startsWith("ff")) return true; // multicast
  // IPv4-mapped IPv6 e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1
  if (clean.includes("::ffff:")) {
    const mapped = clean.split("::ffff:")[1] ?? "";
    if (/^\d+\.\d+\.\d+\.\d+$/.test(mapped)) {
      return isPrivateOrReservedIpv4(mapped);
    }
    // Hex-encoded IPv4-mapped IPv6 (e.g. ::ffff:7f00:1 or ::ffff:a9fe:a9fe)
    const hexParts = mapped.split(":");
    if (hexParts.length === 2) {
      const hi = parseInt(hexParts[0], 16);
      const lo = parseInt(hexParts[1], 16);
      if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
        const ipv4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
        return isPrivateOrReservedIpv4(ipv4);
      }
    }
    return true;
  }
  return false;
}

/**
 * Strict SSRF URL validator: requires HTTPS and blocks loopback, RFC1918 private ranges,
 * link-local / cloud metadata IPs (169.254.169.254), obfuscated numeric IPs, and internal TLDs.
 */
export function validateWebhookUrl(rawUrl: string): SsrfValidationResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, reason: "Webhook URL is required." };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: "Malformed webhook URL." };
  }

  if (parsed.protocol !== "https:") {
    return {
      valid: false,
      reason: `Blocked protocol "${parsed.protocol}" — outbound enterprise webhooks require HTTPS.`,
    };
  }

  if (parsed.username || parsed.password) {
    return {
      valid: false,
      reason: "Embedded URL credentials are prohibited on outbound webhooks.",
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (!host) {
    return { valid: false, reason: "Missing target hostname." };
  }

  if (
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".lan") ||
    host.endsWith(".corp")
  ) {
    return {
      valid: false,
      reason: `SSRF guard blocked internal/loopback hostname "${host}".`,
    };
  }

  // Block raw integer / hex / octal IP representations (e.g. 2130706433, 0x7f000001)
  if (/^(0x[0-9a-f]+|\d+)$/i.test(host)) {
    return {
      valid: false,
      reason: `SSRF guard blocked numeric/obfuscated IP literal "${host}".`,
    };
  }

  // IPv4 literal check
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    if (isPrivateOrReservedIpv4(host)) {
      return {
        valid: false,
        reason: `SSRF guard blocked private, loopback, or metadata IPv4 address "${host}".`,
      };
    }
  }

  // IPv6 literal check
  if (host.includes(":")) {
    if (isPrivateOrReservedIpv6(host)) {
      return {
        valid: false,
        reason: `SSRF guard blocked private/loopback IPv6 address "${host}".`,
      };
    }
  }

  // Must contain a valid public domain dot (rejects bare intranet hostnames like https://redis/hook)
  if (!host.includes(".")) {
    return {
      valid: false,
      reason: `SSRF guard blocked unqualified internal hostname "${host}".`,
    };
  }

  return { valid: true, normalizedUrl: parsed.toString() };
}

export function isPrivateIpAddress(ip: string): boolean {
  if (ip.includes(":")) return isPrivateOrReservedIpv6(ip);
  return isPrivateOrReservedIpv4(ip);
}

export function signWebhookPayload(payloadJson: string, secret?: string): string {
  const key = secret?.trim() || "opspilot-v3-signing-key";
  const digest = crypto.createHmac("sha256", key).update(payloadJson).digest("hex");
  return `sha256=${digest}`;
}

export function buildWebhookPayload(
  provider: WebhookProvider,
  session: TriageSession
): Record<string, unknown> {
  const baseMeta = {
    incident_id: session.postMortem.incidentId,
    session_id: session.sessionId,
    trace_id: session.traceId,
    severity: session.classification.severity,
    status: session.status,
    order_id: session.entities.orderId,
    blast_radius_accounts: session.blastRadius.affectedAccountsCount,
    revenue_at_risk_inr: session.blastRadius.estimatedRevenueAtRiskInr,
    guardrails_blocked: session.metrics.guardrailsBlocked,
    hitl_required: session.metrics.hitlTriggered,
    engine_version: session.engineVersion,
  };

  if (provider === "slack") {
    return {
      text: `[${session.classification.severity}] OpsPilot ${session.status}: ${session.input.title}`,
      blocks: [
        {
          type: "header",
          text: {
            type: "plain_text",
            text: `${session.classification.severity} · ${session.postMortem.incidentId} (${session.status})`,
          },
        },
        {
          type: "section",
          fields: [
            { type: "mrkdwn", text: `*Order:* \`${session.entities.orderId ?? "N/A"}\`` },
            { type: "mrkdwn", text: `*Trace:* \`${session.traceId}\`` },
            {
              type: "mrkdwn",
              text: `*Blast Radius:* ${session.blastRadius.affectedAccountsCount} acct(s)`,
            },
            {
              type: "mrkdwn",
              text: `*Churn Risk:* ${session.classification.churnRiskScore}/100`,
            },
          ],
        },
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: `*Root Cause:* ${session.rootCause}`,
          },
        },
      ],
      metadata: baseMeta,
    };
  }

  if (provider === "pagerduty") {
    const pdSeverity =
      session.classification.severity === "P0"
        ? "critical"
        : session.classification.severity === "P1"
          ? "error"
          : session.classification.severity === "P2"
            ? "warning"
            : "info";

    return {
      event_action: session.status === "RESOLVED" ? "resolve" : "trigger",
      dedup_key: session.postMortem.incidentId,
      payload: {
        summary: `[${session.classification.severity}] ${session.input.title}`,
        source: "opspilot-v3",
        severity: pdSeverity,
        timestamp: session.updatedAt,
        component: session.classification.incidentCategory,
        custom_details: {
          ...baseMeta,
          root_cause: session.rootCause,
          causal_chain: session.causalChain,
          automated_actions: session.postMortem.automatedActions,
          blocked_actions: session.postMortem.blockedActions,
        },
      },
    };
  }

  if (provider === "linear") {
    return {
      action: "create",
      type: "Issue",
      data: {
        teamKey: "OPS",
        title: `[${session.classification.severity}] ${session.input.title}`,
        priority: session.classification.severity === "P0" ? 1 : session.classification.severity === "P1" ? 2 : 3,
        labels: [
          session.classification.incidentCategory.toLowerCase(),
          session.blastRadius.scope.toLowerCase(),
        ],
        description: `**Incident:** ${session.postMortem.incidentId}\n**Trace:** \`${session.traceId}\`\n\n### Root Cause\n${session.rootCause}\n\n### Follow-Ups\n${session.postMortem.preventiveFollowUps.map((f) => `- [ ] ${f}`).join("\n")}`,
        metadata: baseMeta,
      },
    };
  }

  return {
    event: "opspilot.incident.escalation",
    timestamp: new Date().toISOString(),
    incident: baseMeta,
    rootCause: session.rootCause,
    causalChain: session.causalChain,
    postMortem: session.postMortem,
  };
}

export async function dispatchEscalationWebhook(params: {
  targetName: string;
  provider: WebhookProvider;
  url: string;
  secret?: string;
  dryRun: boolean;
  session: TriageSession;
}): Promise<WebhookDeliveryRecord> {
  const start = performance.now();
  const id = `whd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const timestamp = new Date().toISOString();
  const payload = buildWebhookPayload(params.provider, params.session);
  const payloadJson = JSON.stringify(payload);
  const signature = signWebhookPayload(payloadJson, params.secret);

  const ssrf = validateWebhookUrl(params.url);
  if (!ssrf.valid || !ssrf.normalizedUrl) {
    return {
      id,
      timestamp,
      targetName: params.targetName,
      provider: params.provider,
      url: params.url,
      dryRun: params.dryRun,
      status: "BLOCKED_SSRF",
      latencyMs: Number((performance.now() - start).toFixed(1)),
      signature,
      payload,
      error: ssrf.reason ?? "Blocked by SSRF guard.",
    };
  }

  if (params.dryRun) {
    return {
      id,
      timestamp,
      targetName: params.targetName,
      provider: params.provider,
      url: ssrf.normalizedUrl,
      dryRun: true,
      status: "DRY_RUN_OK",
      httpStatus: 200,
      latencyMs: Number(Math.max(1.2, performance.now() - start).toFixed(1)),
      signature,
      payload,
    };
  }

  // Secondary DNS-rebinding guard prior to live outbound HTTP request
  try {
    const dns = await import("node:dns/promises");
    const parsedHost = new URL(ssrf.normalizedUrl).hostname;
    const records = await dns.lookup(parsedHost, { all: true });
    for (const rec of records) {
      if (isPrivateIpAddress(rec.address)) {
        return {
          id,
          timestamp,
          targetName: params.targetName,
          provider: params.provider,
          url: ssrf.normalizedUrl,
          dryRun: false,
          status: "BLOCKED_SSRF",
          latencyMs: Number((performance.now() - start).toFixed(1)),
          signature,
          payload,
          error: `SSRF DNS guard blocked resolved private IP ${rec.address} for host "${parsedHost}".`,
        };
      }
    }
  } catch (err) {
    return {
      id,
      timestamp,
      targetName: params.targetName,
      provider: params.provider,
      url: ssrf.normalizedUrl,
      dryRun: false,
      status: "FAILED",
      latencyMs: Number((performance.now() - start).toFixed(1)),
      signature,
      payload,
      error: `DNS lookup failed: ${err instanceof Error ? err.message : "host unreachable"}`,
    };
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(ssrf.normalizedUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "OpsPilot-Webhook/3.0",
        "X-OpsPilot-Signature": signature,
        "X-OpsPilot-Event": "incident.escalation",
        "X-OpsPilot-Delivery": id,
      },
      body: payloadJson,
      signal: controller.signal,
    });
    clearTimeout(timeout);

    return {
      id,
      timestamp,
      targetName: params.targetName,
      provider: params.provider,
      url: ssrf.normalizedUrl,
      dryRun: false,
      status: res.ok ? "DELIVERED" : "FAILED",
      httpStatus: res.status,
      latencyMs: Number((performance.now() - start).toFixed(1)),
      signature,
      payload,
      error: res.ok ? undefined : `Remote endpoint returned HTTP ${res.status}`,
    };
  } catch (err) {
    return {
      id,
      timestamp,
      targetName: params.targetName,
      provider: params.provider,
      url: ssrf.normalizedUrl,
      dryRun: false,
      status: "FAILED",
      latencyMs: Number((performance.now() - start).toFixed(1)),
      signature,
      payload,
      error: err instanceof Error ? err.message : "Network dispatch failed",
    };
  }
}
