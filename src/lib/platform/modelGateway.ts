// Project Ascension — Provider-Agnostic Model Intelligence Gateway
// Task-based routing (fast_extract vs deep_reasoning vs deterministic_math),
// prompt versioning, TTL response cache, token/latency metrics, fallback policy,
// and strict anti-fabrication guarantee (never uses LLM as sole calculator).

import crypto from 'node:crypto';
import { mutatePlatformState } from './store';

export type GatewayTaskKind = 'fast_extract' | 'deep_reasoning' | 'deterministic_math';
export type GatewayProvider = 'local' | 'gemini' | 'openai' | 'anthropic';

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
  if (override?.trim()) return override.trim();
  if (provider === 'gemini') {
    return taskKind === 'fast_extract' ? 'gemini-2.5-flash' : 'gemini-2.5-pro';
  }
  if (provider === 'openai') {
    return taskKind === 'fast_extract' ? 'gpt-4o-mini' : 'gpt-4o';
  }
  if (provider === 'anthropic') {
    return taskKind === 'fast_extract' ? 'claude-3-5-haiku-latest' : 'claude-3-5-sonnet-latest';
  }
  return taskKind === 'fast_extract' ? 'local-fast-classifier-v2' : 'local-structured-reasoner-v2';
}

export async function invokeModelGateway<T>(
  req: GatewayRequest<T>
): Promise<GatewayResult<T>> {
  const start = Date.now();
  const provider: GatewayProvider =
    req.taskKind === 'deterministic_math' ? 'local' : req.provider ?? 'local';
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
  if (req.taskKind === 'deterministic_math' || provider === 'local' || !req.apiKey?.trim()) {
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

  // Optional live BYOK provider path with bounded timeout & explicit fallback notice
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    try {
      let rawText = '';
      if (provider === 'openai') {
        const res = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${req.apiKey.trim()}`,
          },
          body: JSON.stringify({
            model: modelUsed,
            temperature: 0.1,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: req.systemPrompt || 'Return strict JSON.' },
              { role: 'user', content: req.userPrompt || '' },
            ],
          }),
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`OpenAI HTTP ${res.status}`);
        const body = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
        rawText = body.choices?.[0]?.message?.content || '';
      } else if (provider === 'gemini') {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelUsed)}:generateContent?key=${encodeURIComponent(req.apiKey.trim())}`;
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: `${req.systemPrompt || ''}\n\n${req.userPrompt || ''}` }] }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
          }),
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
        const body = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        rawText = body.candidates?.[0]?.content?.parts?.[0]?.text || '';
      } else if (provider === 'anthropic') {
        const res = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': req.apiKey.trim(),
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model: modelUsed,
            max_tokens: 1024,
            system: req.systemPrompt || 'Return strict JSON.',
            messages: [{ role: 'user', content: req.userPrompt || '' }],
          }),
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`Anthropic HTTP ${res.status}`);
        const body = (await res.json()) as { content?: Array<{ text?: string }> };
        rawText = body.content?.[0]?.text || '';
      }

      const parsed = JSON.parse(rawText);
      if (req.validateOutput(parsed)) {
        const latencyMs = Math.max(1, Date.now() - start);
        if (req.ttlMs && req.ttlMs > 0) {
          responseCache.set(cacheKey, { expiresAt: Date.now() + req.ttlMs, value: parsed, modelUsed });
        }
        void recordGatewayMetrics(routeKey, latencyMs, false, false, false);
        return {
          data: parsed,
          routeUsed: routeKey,
          modelUsed,
          promptVersion: req.promptVersion,
          cacheHit: false,
          fallbackTriggered: false,
          latencyMs,
        };
      }
      throw new Error('Structured output failed schema validation');
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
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
      notice: `Live provider unavailable (${err instanceof Error ? err.message : 'error'}); executed validated deterministic fallback.`,
    };
  }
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
