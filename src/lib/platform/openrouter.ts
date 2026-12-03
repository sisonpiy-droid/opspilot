// Project Ascension — Google-Only OpenRouter Gateway Client
// Enforces:
// 1. OpenRouter base URL only (https://openrouter.ai/api/v1/chat/completions)
// 2. Google models ONLY (model IDs strictly starting with "google/")
// 3. Google infrastructure pinning:
//    provider: { only: ["google-vertex", "google-ai-studio"], allow_fallbacks: false }
// 4. API key read strictly from process.env.OPENROUTER_API_KEY (or explicit runtime BYOK) — never hardcoded or logged.

export const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
export const OPENROUTER_CHAT_URL = `${OPENROUTER_BASE_URL}/chat/completions`;
export const OPENROUTER_MODELS_URL = `${OPENROUTER_BASE_URL}/models`;

export const GOOGLE_PROVIDER_ROUTING = {
  only: ['google-vertex', 'google-ai-studio'] as const,
  allow_fallbacks: false as const,
};

/** Verified live against GET https://openrouter.ai/api/v1/models on 2026-12-02 */
export const VERIFIED_GOOGLE_MODELS = {
  default: 'google/gemini-3.7-flash',
  newestFlash: 'google/gemini-3.8-flash',
  reasoning: 'google/gemini-3.1-pro-preview',
  fastLite: 'google/gemini-3.5-flash-lite',
  freeTest: 'google/gemma-4-31b-it:free',
  imageDefault: 'google/gemini-3.1-flash-image',
  imagePro: 'google/gemini-3-pro-image',
} as const;

export type VerifiedGoogleModelId =
  (typeof VERIFIED_GOOGLE_MODELS)[keyof typeof VERIFIED_GOOGLE_MODELS];

export function isAllowedGoogleModel(modelId: string): boolean {
  const clean = modelId.trim();
  return clean.startsWith('google/') && clean.length > 'google/'.length;
}

export function normalizeGoogleModelId(
  requestedModel?: string,
  tier: 'fast' | 'default' | 'reasoning' = 'default'
): string {
  const clean = requestedModel?.trim() || '';
  if (!clean) {
    if (tier === 'fast') return VERIFIED_GOOGLE_MODELS.fastLite;
    if (tier === 'reasoning') return VERIFIED_GOOGLE_MODELS.reasoning;
    return VERIFIED_GOOGLE_MODELS.default;
  }
  if (isAllowedGoogleModel(clean)) return clean;

  // Map legacy bare Gemini identifiers onto verified OpenRouter google/* IDs
  const lower = clean.toLowerCase();
  if (lower.includes('pro')) return VERIFIED_GOOGLE_MODELS.reasoning;
  if (lower.includes('lite')) return VERIFIED_GOOGLE_MODELS.fastLite;
  if (lower.includes('gemini') || lower.includes('gemma')) return VERIFIED_GOOGLE_MODELS.default;

  throw new Error(
    `POLICY_BLOCKED: Only Google models ("google/...") via OpenRouter are permitted. Rejected model "${clean}".`
  );
}

export function getOpenRouterApiKey(explicitKey?: string): string {
  const fromArg = explicitKey?.trim();
  if (fromArg) return fromArg;
  return process.env.OPENROUTER_API_KEY?.trim() || '';
}

export function isOpenRouterConfigured(): boolean {
  return getOpenRouterApiKey().length > 0;
}

export interface OpenRouterChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface OpenRouterPayload {
  model: string;
  provider: {
    only: ['google-vertex', 'google-ai-studio'];
    allow_fallbacks: false;
  };
  messages: OpenRouterChatMessage[];
  temperature: number;
  max_tokens: number;
  response_format?: { type: 'json_object' };
}

export function buildGoogleOpenRouterPayload(params: {
  model?: string;
  tier?: 'fast' | 'default' | 'reasoning';
  messages: OpenRouterChatMessage[];
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
}): OpenRouterPayload {
  const model = normalizeGoogleModelId(params.model, params.tier ?? 'default');
  if (!isAllowedGoogleModel(model)) {
    throw new Error(`POLICY_BLOCKED: Model "${model}" must start with "google/".`);
  }
  const payload: OpenRouterPayload = {
    model,
    provider: {
      only: ['google-vertex', 'google-ai-studio'],
      allow_fallbacks: false,
    },
    messages: params.messages,
    temperature: params.temperature ?? 0.15,
    max_tokens: params.maxTokens ?? 900,
  };
  if (params.jsonMode) {
    payload.response_format = { type: 'json_object' };
  }
  return payload;
}

export interface OpenRouterCallResult {
  ok: boolean;
  text?: string;
  modelUsed: string;
  providerServed?: string;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
  latencyMs: number;
  httpStatus?: number;
  error?: string;
}

export async function callGoogleViaOpenRouter(params: {
  apiKey?: string;
  model?: string;
  tier?: 'fast' | 'default' | 'reasoning';
  systemPrompt?: string;
  userPrompt: string;
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
  timeoutMs?: number;
}): Promise<OpenRouterCallResult> {
  const started = Date.now();
  let modelUsed: string;
  try {
    modelUsed = normalizeGoogleModelId(params.model, params.tier ?? 'default');
  } catch (err) {
    return {
      ok: false,
      modelUsed: params.model || VERIFIED_GOOGLE_MODELS.default,
      latencyMs: Math.max(1, Date.now() - started),
      error: err instanceof Error ? err.message : 'Invalid model identifier.',
    };
  }

  const apiKey = getOpenRouterApiKey(params.apiKey);
  if (!apiKey) {
    return {
      ok: false,
      modelUsed,
      latencyMs: Math.max(1, Date.now() - started),
      error: 'OPENROUTER_API_KEY is not configured in environment.',
    };
  }

  const messages: OpenRouterChatMessage[] = [];
  if (params.systemPrompt?.trim()) {
    messages.push({ role: 'system', content: params.systemPrompt.trim() });
  }
  messages.push({ role: 'user', content: params.userPrompt });

  const payload = buildGoogleOpenRouterPayload({
    model: modelUsed,
    tier: params.tier,
    messages,
    temperature: params.temperature,
    maxTokens: params.maxTokens,
    jsonMode: params.jsonMode,
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs ?? 15_000);

  try {
    const res = await fetch(OPENROUTER_CHAT_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'X-Title': 'Project Ascension B2B AI Platform',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const latencyMs = Math.max(1, Date.now() - started);
    if (!res.ok) {
      let detail = '';
      try {
        const errJson = (await res.json()) as { error?: { message?: string } };
        detail = errJson.error?.message ? ` (${errJson.error.message})` : '';
      } catch {
        // Ignore body parse failure
      }
      return {
        ok: false,
        modelUsed,
        latencyMs,
        httpStatus: res.status,
        error: `OpenRouter HTTP ${res.status}${detail}`,
      };
    }

    const body = (await res.json()) as {
      model?: string;
      provider?: string;
      usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = body.choices?.[0]?.message?.content?.trim() || '';
    if (!text) {
      return {
        ok: false,
        modelUsed,
        latencyMs,
        error: 'OpenRouter returned empty completion text.',
      };
    }

    const usage =
      typeof body.usage?.prompt_tokens === 'number' && typeof body.usage?.completion_tokens === 'number'
        ? {
            promptTokens: body.usage.prompt_tokens,
            completionTokens: body.usage.completion_tokens,
            totalTokens: body.usage.total_tokens ?? body.usage.prompt_tokens + body.usage.completion_tokens,
          }
        : undefined;

    return {
      ok: true,
      text,
      modelUsed: body.model || modelUsed,
      providerServed: body.provider,
      usage,
      latencyMs,
    };
  } catch (err) {
    return {
      ok: false,
      modelUsed,
      latencyMs: Math.max(1, Date.now() - started),
      error:
        err instanceof Error && err.name === 'AbortError'
          ? 'OpenRouter request timed out.'
          : err instanceof Error
            ? err.message
            : 'OpenRouter request failed.',
    };
  } finally {
    clearTimeout(timer);
  }
}
