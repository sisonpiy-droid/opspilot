// OpsPilot — Direct Google AI Studio Client with Multi-Key Failover
// Reads credentials strictly from process.env (GEMINI_API_KEY, GEMINI_API_KEY_FALLBACK, GEMINI_API_KEYS)
// or an explicit runtime BYOK key — NEVER hardcoded, logged, or committed.
// Enforces Google-only Gemini models and rotates automatically on 401/403/429/5xx.

export const GEMINI_DIRECT_BASE_URL =
  "https://generativelanguage.googleapis.com/v1beta/models";

export const GEMINI_DIRECT_MODELS = {
  fastLite: "gemini-3.5-flash-lite",
  default: "gemini-3.5-flash",
  reasoning: "gemini-3.1-pro-preview",
} as const;

export type GeminiDirectModelId =
  (typeof GEMINI_DIRECT_MODELS)[keyof typeof GEMINI_DIRECT_MODELS];

const BLOCKED_PROVIDER_RE =
  /\b(openai|gpt-|o1-|o3-|anthropic|claude|xai|grok|meta-llama|llama|mistral|deepseek|cohere|qwen)\b/i;

function splitKeyList(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(/[\s,;]+/)
    .map((k) => k.trim())
    .filter((k) => k.length >= 10);
}

export function getGeminiDirectKeys(explicitKey?: string): string[] {
  const ordered = [
    ...splitKeyList(explicitKey),
    ...splitKeyList(process.env.GEMINI_API_KEY),
    ...splitKeyList(process.env.GEMINI_API_KEY_FALLBACK),
    ...splitKeyList(process.env.GEMINI_API_KEYS),
  ];
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const key of ordered) {
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(key);
    }
  }
  return unique;
}

export function isGeminiDirectConfigured(explicitKey?: string): boolean {
  return getGeminiDirectKeys(explicitKey).length > 0;
}

export function normalizeGeminiDirectModel(
  requestedModel?: string,
  tier: "fast" | "default" | "reasoning" = "default"
): GeminiDirectModelId {
  const clean = requestedModel?.trim() || "";
  if (!clean) {
    if (tier === "fast") return GEMINI_DIRECT_MODELS.fastLite;
    if (tier === "reasoning") return GEMINI_DIRECT_MODELS.reasoning;
    return GEMINI_DIRECT_MODELS.default;
  }

  if (BLOCKED_PROVIDER_RE.test(clean)) {
    throw new Error(
      `POLICY_BLOCKED: Only Google Gemini models are permitted. Rejected model "${clean}".`
    );
  }

  const stripped = clean.replace(/^google\//i, "").toLowerCase();
  if (stripped === "gemini-3.5-flash-lite" || stripped.includes("lite")) {
    return GEMINI_DIRECT_MODELS.fastLite;
  }
  if (stripped === "gemini-3.1-pro-preview" || stripped.includes("pro")) {
    return GEMINI_DIRECT_MODELS.reasoning;
  }
  if (stripped === "gemini-3.5-flash" || stripped.includes("gemini") || stripped.includes("flash")) {
    return GEMINI_DIRECT_MODELS.default;
  }

  throw new Error(
    `POLICY_BLOCKED: Only Google Gemini models are permitted. Rejected model "${clean}".`
  );
}

export interface GeminiDirectCallParams {
  apiKey?: string;
  model?: string;
  tier?: "fast" | "default" | "reasoning";
  systemPrompt?: string;
  userPrompt: string;
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
  timeoutMs?: number;
}

export interface GeminiDirectCallResult {
  ok: boolean;
  text?: string;
  modelUsed: string;
  providerServed: "google-ai-studio-direct";
  keysAttempted: number;
  keyIndexUsed?: number;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
  latencyMs: number;
  httpStatus?: number;
  error?: string;
}

function isFailoverStatus(status: number): boolean {
  return status === 401 || status === 403 || status === 429 || status >= 500;
}

export async function callGeminiDirect(
  params: GeminiDirectCallParams
): Promise<GeminiDirectCallResult> {
  const started = Date.now();
  let modelUsed: GeminiDirectModelId;
  try {
    modelUsed = normalizeGeminiDirectModel(params.model, params.tier ?? "default");
  } catch (err) {
    return {
      ok: false,
      modelUsed: params.model || GEMINI_DIRECT_MODELS.default,
      providerServed: "google-ai-studio-direct",
      keysAttempted: 0,
      latencyMs: Math.max(1, Date.now() - started),
      error: err instanceof Error ? err.message : "Invalid Gemini model identifier.",
    };
  }

  const keys = getGeminiDirectKeys(params.apiKey);
  if (keys.length === 0) {
    return {
      ok: false,
      modelUsed,
      providerServed: "google-ai-studio-direct",
      keysAttempted: 0,
      latencyMs: Math.max(1, Date.now() - started),
      error: "GEMINI_API_KEY is not configured in environment.",
    };
  }

  const endpoint = `${GEMINI_DIRECT_BASE_URL}/${encodeURIComponent(modelUsed)}:generateContent`;
  const totalBudgetMs = Math.min(Math.max(params.timeoutMs ?? 14_000, 2_000), 20_000);
  const perAttemptTimeoutMs = Math.max(
    4_000,
    Math.floor(totalBudgetMs / Math.min(keys.length, 3))
  );

  const payload: Record<string, unknown> = {
    contents: [
      {
        role: "user",
        parts: [{ text: params.userPrompt }],
      },
    ],
    generationConfig: {
      temperature: params.temperature ?? 0.15,
      maxOutputTokens: params.maxTokens ?? 900,
      ...(params.jsonMode ? { responseMimeType: "application/json" } : {}),
    },
  };

  if (params.systemPrompt?.trim()) {
    payload.systemInstruction = {
      parts: [{ text: params.systemPrompt.trim() }],
    };
  }

  let lastStatus: number | undefined;
  let lastError = "Google AI Studio request failed.";
  let keysAttempted = 0;

  for (let idx = 0; idx < keys.length; idx++) {
    const remainingMs = totalBudgetMs - (Date.now() - started);
    if (remainingMs <= 800) {
      lastError = "Google AI Studio failover budget exhausted.";
      break;
    }

    keysAttempted += 1;
    const controller = new AbortController();
    const attemptTimeout = Math.min(perAttemptTimeoutMs, remainingMs);
    const timer = setTimeout(() => controller.abort(), attemptTimeout);

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": keys[idx],
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!res.ok) {
        lastStatus = res.status;
        lastError = `Google AI Studio HTTP ${res.status}`;
        if (isFailoverStatus(res.status) && idx < keys.length - 1) {
          continue;
        }
        return {
          ok: false,
          modelUsed,
          providerServed: "google-ai-studio-direct",
          keysAttempted,
          latencyMs: Math.max(1, Date.now() - started),
          httpStatus: res.status,
          error: lastError,
        };
      }

      const body = (await res.json()) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{ text?: string }>;
          };
        }>;
        usageMetadata?: {
          promptTokenCount?: number;
          candidatesTokenCount?: number;
          totalTokenCount?: number;
        };
      };

      const parts = body.candidates?.[0]?.content?.parts ?? [];
      const text = parts
        .map((p) => (typeof p.text === "string" ? p.text : ""))
        .join("")
        .trim();

      if (!text) {
        lastError = "Google AI Studio returned empty completion text.";
        if (idx < keys.length - 1) continue;
        return {
          ok: false,
          modelUsed,
          providerServed: "google-ai-studio-direct",
          keysAttempted,
          latencyMs: Math.max(1, Date.now() - started),
          error: lastError,
        };
      }

      const usage =
        typeof body.usageMetadata?.promptTokenCount === "number" &&
        typeof body.usageMetadata?.candidatesTokenCount === "number"
          ? {
              promptTokens: body.usageMetadata.promptTokenCount,
              completionTokens: body.usageMetadata.candidatesTokenCount,
              totalTokens:
                body.usageMetadata.totalTokenCount ??
                body.usageMetadata.promptTokenCount + body.usageMetadata.candidatesTokenCount,
            }
          : undefined;

      return {
        ok: true,
        text,
        modelUsed,
        providerServed: "google-ai-studio-direct",
        keysAttempted,
        keyIndexUsed: idx,
        usage,
        latencyMs: Math.max(1, Date.now() - started),
      };
    } catch (err) {
      lastError =
        err instanceof Error && err.name === "AbortError"
          ? "Google AI Studio request timed out."
          : "Google AI Studio network request failed.";
      if (idx < keys.length - 1) {
        continue;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    ok: false,
    modelUsed,
    providerServed: "google-ai-studio-direct",
    keysAttempted,
    latencyMs: Math.max(1, Date.now() - started),
    httpStatus: lastStatus,
    error: lastError,
  };
}
