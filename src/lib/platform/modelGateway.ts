// Project Ascension — Google-Only OpenRouter Model Intelligence Gateway
// Task-based routing:
//   - fast_extract       -> google/gemini-3.5-flash-lite (via OpenRouter Google Vertex/AI Studio)
//   - deep_reasoning     -> google/gemini-3.1-pro-preview (via OpenRouter Google Vertex/AI Studio)
//   - deterministic_math -> validated local TypeScript calculator (NEVER LLM arithmetic!)
// Enforces prompt versioning, TTL response cache, telemetry, and transparent deterministic fallback.

import crypto from 'node:crypto';
import {
  VERIFIED_GOOGLE_MODELS,
  callGoogleViaOpenRouter,
  getOpenRouterApiKey,
  normalizeGoogleModelId,
} from './openrouter';
import { mutatePlatformState } from './store';

export type GatewayTaskKind = 'fast_extract' | 'deep_reasoning' | 'deterministic_math';
export type GatewayProvider = 'local' | 'openrouter' | 'gemini';

export interface GatewayRequest<T> {
  taskKind: GatewayTaskKind;
  promptVersion: string;
  cacheKeyPayload: unknown;
  ttlMs?: number;
  provider?: GatewayProvider;
  apiKey?: string;
  modelOverride?: string;
  systemPrompt?: string;
  userPrompt?: string;
  deterministicCompute: () => T;
  validateOutput: (data: unknown) => data is T;
}

export interface GatewayResult<T> {
  data: T;
  routeUsed: string;
  modelUsed: string;
  promptVersion: string;
  cacheHit: boolean;
  fallbackTriggered: boolean;
  latencyMs: number;
  notice?: string;
}

const responseCache = new Map<string, { expiresAt: number; value: unknown; modelUsed: string }>();

export function selectModelForTask(
  provider: GatewayProvider,
  taskKind: GatewayTaskKind,
  override?: string
): string {
  if (taskKind === 'deterministic_math') return 'deterministic-ts-calculator-v2';
  if (provider === 'local') {
    return taskKind === 'fast_extract' ? 'local-fast-classifier-v2' : 'local-structured-reasoner-v2';
  }
  const tier = taskKind === 'fast_extract' ? 'fast' : 'reasoning';
  return normalizeGoogleModelId(
    override || (tier === 'fast' ? VERIFIED_GOOGLE_MODELS.fastLite : VERIFIED_GOOGLE_MODELS.reasoning),
    tier
  );
}

function stripJsonFence(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

export async function invokeModelGateway<T>(
  req: GatewayRequest<T>
): Promise<GatewayResult<T>> {
  const start = Date.now();
  const effectiveKey = getOpenRouterApiKey(req.apiKey);
  const provider: GatewayProvider =
    req.taskKind === 'deterministic_math'
      ? 'local'
      : req.provider ?? (effectiveKey ? 'openrouter' : 'local');
  const modelUsed = selectModelForTask(provider, req.taskKind, req.modelOverride);
  const routeKey = `${req.taskKind}:${provider}`;

  const cacheKey = crypto
    .createHash('sha256')
    .update(JSON.stringify({ routeKey, promptVersion: req.promptVersion, payload: req.cacheKeyPayload }))
    .digest('hex');

  const cached = responseCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() && req.validateOutput(cached.value)) {
    const latencyMs = Math.max(1, Date.now() - start);
    void recordGatewayMetrics(routeKey, latencyMs, true, false, false);
    return {
      data: cached.value,
      routeUsed: routeKey,
      modelUsed: cached.modelUsed,
      promptVersion: req.promptVersion,
      cacheHit: true,
      fallbackTriggered: false,
      latencyMs,
    };
  }

  // Numerical/financial metrics ALWAYS execute deterministically in validated code
  if (req.taskKind === 'deterministic_math' || provider === 'local' || !effectiveKey) {
    const data = req.deterministicCompute();
    if (!req.validateOutput(data)) {
      throw new Error(`ModelGateway schema validation failed for ${routeKey}`);
    }
    const latencyMs = Math.max(1, Date.now() - start);
    if (req.ttlMs && req.ttlMs > 0) {
      responseCache.set(cacheKey, { expiresAt: Date.now() + req.ttlMs, value: data, modelUsed });
    }
    void recordGatewayMetrics(routeKey, latencyMs, false, false, false);
    return {
      data,
      routeUsed: routeKey,
      modelUsed,
      promptVersion: req.promptVersion,
      cacheHit: false,
      fallbackTriggered: false,
      latencyMs,
    };
  }

  // Live Google-only OpenRouter execution (pinned strictly to google-vertex / google-ai-studio)
  const call = await callGoogleViaOpenRouter({
    apiKey: effectiveKey,
    model: modelUsed,
    tier: req.taskKind === 'fast_extract' ? 'fast' : 'reasoning',
    systemPrompt: req.systemPrompt || 'Return strict JSON matching the requested schema.',
    userPrompt: req.userPrompt || '',
    jsonMode: true,
    timeoutMs: 14_000,
  });

  if (call.ok && call.text) {
    try {
      const parsed = JSON.parse(stripJsonFence(call.text));
      if (req.validateOutput(parsed)) {
        const latencyMs = Math.max(1, Date.now() - start);
        if (req.ttlMs && req.ttlMs > 0) {
          responseCache.set(cacheKey, {
            expiresAt: Date.now() + req.ttlMs,
            value: parsed,
            modelUsed: call.modelUsed,
          });
        }
        void recordGatewayMetrics(routeKey, latencyMs, false, false, false);
        return {
          data: parsed,
          routeUsed: `${routeKey}:${call.providerServed || 'google'}`,
          modelUsed: call.modelUsed,
          promptVersion: req.promptVersion,
          cacheHit: false,
          fallbackTriggered: false,
          latencyMs,
        };
      }
    } catch {
      // Fall through to transparent deterministic fallback
    }
  }

  // Explicit transparent fallback — never silently pretend live model succeeded
  const fallbackData = req.deterministicCompute();
  const latencyMs = Math.max(1, Date.now() - start);
  void recordGatewayMetrics(routeKey, latencyMs, false, true, true);
  return {
    data: fallbackData,
    routeUsed: `${routeKey}->deterministic_fallback`,
    modelUsed: 'deterministic-fallback-v2',
    promptVersion: req.promptVersion,
    cacheHit: false,
    fallbackTriggered: true,
    latencyMs,
    notice: `OpenRouter Google gateway unavailable (${call.error || 'schema mismatch'}); executed validated deterministic fallback.`,
  };
}

async function recordGatewayMetrics(
  routeKey: string,
  latencyMs: number,
  cacheHit: boolean,
  fallback: boolean,
  failure: boolean
): Promise<void> {
  try {
    await mutatePlatformState((state) => {
      const m = state.gatewayMetrics;
      const prevTotal = m.totalCalls;
      m.totalCalls += 1;
      if (cacheHit) m.cacheHits += 1;
      if (fallback) m.fallbackCount += 1;
      if (failure) m.failureCount += 1;
      m.avgLatencyMs = Number(((m.avgLatencyMs * prevTotal + latencyMs) / m.totalCalls).toFixed(1));
      m.routes[routeKey] = (m.routes[routeKey] ?? 0) + 1;
    });
  } catch {
    // Telemetry must never crash primary execution
  }
}
