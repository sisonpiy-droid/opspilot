// Project Ascension — Google-Only OpenRouter Model Intelligence Gateway
// Task-based routing:
//   - fast_extract       -> google/gemini-3.5-flash-lite (via OpenRouter Google Vertex/AI Studio)
//   - deep_reasoning     -> google/gemini-3.1-pro-preview (via OpenRouter Google Vertex/AI Studio)
//   - deterministic_math -> validated local TypeScript calculator (NEVER LLM arithmetic!)
// Enforces prompt versioning, TTL response cache, telemetry, and transparent deterministic fallback.

import crypto from 'node:crypto';
import {
  GEMINI_DIRECT_MODELS,
  callGeminiDirect,
  isGeminiDirectConfigured,
  normalizeGeminiDirectModel,
} from './geminiDirect';
import {
  VERIFIED_GOOGLE_MODELS,
  callGoogleViaOpenRouter,
  getOpenRouterApiKey,
  normalizeGoogleModelId,
} from './openrouter';
import { recordSingleGatewayMetric } from './store';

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
  if (provider === 'gemini') {
    return normalizeGeminiDirectModel(
      override || (tier === 'fast' ? GEMINI_DIRECT_MODELS.fastLite : GEMINI_DIRECT_MODELS.reasoning),
      tier
    );
  }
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
  const explicitKey = req.apiKey?.trim();
  const explicitIsOpenRouter = Boolean(explicitKey && explicitKey.startsWith('sk-or-'));
  const hasGeminiDirect = isGeminiDirectConfigured(explicitIsOpenRouter ? undefined : explicitKey);
  const effectiveOpenRouterKey = getOpenRouterApiKey(explicitIsOpenRouter ? explicitKey : undefined);

  const provider: GatewayProvider =
    req.taskKind === 'deterministic_math'
      ? 'local'
      : req.provider ?? (hasGeminiDirect ? 'gemini' : effectiveOpenRouterKey ? 'openrouter' : 'local');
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
  if (
    req.taskKind === 'deterministic_math' ||
    provider === 'local' ||
    (!hasGeminiDirect && !effectiveOpenRouterKey)
  ) {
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

  let lastError = 'schema mismatch';

  // PRIMARY: Direct Google AI Studio with multi-key failover
  if (hasGeminiDirect && provider !== 'openrouter') {
    const directCall = await callGeminiDirect({
      apiKey: explicitIsOpenRouter ? undefined : explicitKey,
      model: selectModelForTask('gemini', req.taskKind, req.modelOverride),
      tier: req.taskKind === 'fast_extract' ? 'fast' : 'reasoning',
      systemPrompt: req.systemPrompt || 'Return strict JSON matching the requested schema.',
      userPrompt: req.userPrompt || '',
      jsonMode: true,
      timeoutMs: 14_000,
    });

    if (directCall.ok && directCall.text) {
      try {
        const parsed = JSON.parse(stripJsonFence(directCall.text));
        if (req.validateOutput(parsed)) {
          const latencyMs = Math.max(1, Date.now() - start);
          if (req.ttlMs && req.ttlMs > 0) {
            responseCache.set(cacheKey, {
              expiresAt: Date.now() + req.ttlMs,
              value: parsed,
              modelUsed: directCall.modelUsed,
            });
          }
          void recordGatewayMetrics(routeKey, latencyMs, false, false, false);
          return {
            data: parsed,
            routeUsed: `${routeKey}:google-ai-studio-direct`,
            modelUsed: directCall.modelUsed,
            promptVersion: req.promptVersion,
            cacheHit: false,
            fallbackTriggered: false,
            latencyMs,
          };
        }
      } catch {
        // Fall through to secondary or deterministic fallback
      }
    } else if (directCall.error) {
      lastError = directCall.error;
    }
  }

  // SECONDARY: Live Google-only OpenRouter execution (pinned strictly to google-vertex / google-ai-studio)
  if (effectiveOpenRouterKey) {
    const orModel = selectModelForTask('openrouter', req.taskKind, req.modelOverride);
    const call = await callGoogleViaOpenRouter({
      apiKey: effectiveOpenRouterKey,
      model: orModel,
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
    } else if (call.error) {
      lastError = call.error;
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
    notice: `Google AI gateway unavailable (${lastError}); executed validated deterministic fallback.`,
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
    await recordSingleGatewayMetric(routeKey, latencyMs, cacheHit, fallback, failure);
  } catch {
    // Telemetry must never crash primary execution
  }
}
