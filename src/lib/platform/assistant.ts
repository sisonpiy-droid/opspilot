// Project Ascension — Universal Context-Aware Workspace Assistant
// Queries permission-scoped Organisational Memory + Evidence Provenance + Control Plane runs,
// explains conclusions with inline [EV-...] citations, identifies missing gaps, and suggests
// or launches approved workflows (never bypasses tenant or restricted-room ACLs).

import { APP_PLATFORM_CONFIG } from './appConfig';
import { createControlPlaneRun, listControlPlaneRuns } from './controlPlane';
import { listEvidenceForPrincipal } from './evidence';
import { searchOrgMemory } from './memory';
import {
  GEMINI_DIRECT_MODELS,
  callGeminiDirect,
  isGeminiDirectConfigured,
} from './geminiDirect';
import {
  VERIFIED_GOOGLE_MODELS,
  callGoogleViaOpenRouter,
  isOpenRouterConfigured,
} from './openrouter';
import { listOutcomesForOrg } from './outcomes';
import type { LoopType, RequestPrincipal } from './types';

export interface AssistantQueryInput {
  query: string;
  activeEntityId?: string;
  activeEntityName?: string;
  activeView?: string;
  contextSummary?: string;
  launchWorkflowIfRequested?: boolean;
}

export interface AssistantResponse {
  answer: string;
  citedEvidence: Array<{
    id: string;
    claim: string;
    classification: string;
    documentRef: string;
    freshness: string;
  }>;
  recalledMemories: Array<{
    id: string;
    layer: string;
    title: string;
    relevanceScore: number;
  }>;
  knowledgeGaps: string[];
  suggestedActions: Array<{
    label: string;
    actionType: 'navigate' | 'launch_workflow' | 'inspect_evidence';
    target: string;
    loopType?: LoopType;
  }>;
  launchedRunId?: string;
  modelUsed?: string;
  gatewayMode?: 'gemini-direct' | 'openrouter-google' | 'deterministic-local';
}

export async function runWorkspaceAssistant(
  principal: RequestPrincipal,
  input: AssistantQueryInput
): Promise<AssistantResponse> {
  const query = input.query.trim();
  if (!query) throw new Error('Assistant query cannot be empty.');

  const scopedQuery = input.activeEntityName
    ? `${input.activeEntityName} ${query}`
    : query;

  const [memResult, evResult, cpResult, outcomeResult] = await Promise.all([
    searchOrgMemory(principal, {
      query: scopedQuery,
      entityId: input.activeEntityId,
      limit: 6,
    }),
    listEvidenceForPrincipal(principal, {
      entityId: input.activeEntityId,
      limit: 25,
    }),
    listControlPlaneRuns(principal, { limit: 10 }),
    listOutcomesForOrg(principal),
  ]);

  // Rank evidence relevant to query
  const qWords = query
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  const scoredEvidence = evResult.items
    .map((e) => {
      const hay = `${e.claim} ${e.excerpt} ${e.documentRef}`.toLowerCase();
      const hits = qWords.reduce((acc, w) => acc + (hay.includes(w) ? 1 : 0), 0);
      return { item: e, hits };
    })
    .sort((a, b) => b.hits - a.hits || b.item.sourceReliability - a.item.sourceReliability)
    .slice(0, 5)
    .map((s) => s.item);

  const knowledgeGaps: string[] = [];
  if (evResult.audit.staleIds.length > 0) {
    knowledgeGaps.push(
      `${evResult.audit.staleIds.length} evidence record(s) are stale (>90 days) and require re-verification: ${evResult.audit.staleIds.slice(0, 3).join(', ')}.`
    );
  }
  if (evResult.audit.contradictionPairs.length > 0) {
    knowledgeGaps.push(
      `${evResult.audit.contradictionPairs.length} conflicting evidence pair(s) detected — resolve before final decision.`
    );
  }
  if (evResult.audit.unsupportedIds.length > 0) {
    knowledgeGaps.push(
      `${evResult.audit.unsupportedIds.length} inference/forecast claim(s) lack linked primary citations.`
    );
  }
  if (scoredEvidence.length === 0) {
    knowledgeGaps.push(
      `No verified evidence records match "${query}" inside organisation "${principal.orgName}".`
    );
  }

  let launchedRunId: string | undefined;
  const lowerQ = query.toLowerCase();
  const wantsWorkflow =
    input.launchWorkflowIfRequested &&
    /\b(run|launch|start|investigate|audit|research|monitor|check)\b/.test(lowerQ);

  if (wantsWorkflow) {
    const loopType: LoopType = lowerQ.includes('monitor')
      ? 'F_monitoring'
      : lowerQ.includes('challenge') || lowerQ.includes('bear') || lowerQ.includes('debate')
        ? 'B_adversarial'
        : lowerQ.includes('eval') || lowerQ.includes('verify')
          ? 'G_self_eval'
          : 'A_research';
    const created = await createControlPlaneRun(principal, {
      workflowType: 'assistant_triggered_workflow',
      loopType,
      trigger: 'assistant',
      objective: input.activeEntityName ? `[${input.activeEntityName}] ${query}` : query,
      entityId: input.activeEntityId,
      approvalRequired: false,
    });
    launchedRunId = created.run.id;
  }

  const lines: string[] = [];
  lines.push(
    `**${APP_PLATFORM_CONFIG.appName} Context Brief** (${principal.orgName} · Role: \`${principal.role}\`${input.activeEntityName ? ` · Focus: ${input.activeEntityName}` : ''})`
  );

  if (scoredEvidence.length > 0) {
    lines.push('\n**Grounded Findings (Evidence-Linked):**');
    for (const ev of scoredEvidence.slice(0, 3)) {
      lines.push(
        `- **[${ev.id}]** (${ev.classification.replace(/_/g, ' ')}, ${ev.freshness}, reliability ${ev.sourceReliability}/100): ${ev.claim} — *Source: ${ev.documentRef}*`
      );
    }
  } else {
    lines.push(
      '\nNo directly matching verified evidence was found in your permitted workspace scope; refusing to fabricate unsupported conclusions.'
    );
  }

  if (memResult.memories.length > 0) {
    lines.push('\n**Organisational Memory Recall:**');
    for (const m of memResult.memories.slice(0, 3)) {
      lines.push(`- **[${m.layer.toUpperCase()}] ${m.title}**: ${m.content.slice(0, 180)}`);
    }
  }

  if (input.contextSummary?.trim()) {
    lines.push(`\n**Active Workspace Context:** ${input.contextSummary.trim().slice(0, 220)}`);
  }

  lines.push(
    `\n**Operational Telemetry:** ${cpResult.summary.completed} completed workflow runs, ${cpResult.summary.awaitingApproval} awaiting approval, ${outcomeResult.summary.measuredCount} measured outcomes logged.`
  );

  if (launchedRunId) {
    lines.push(`\n**Workflow Launched:** Started durable Control Plane run \`${launchedRunId}\`.`);
  }

  const suggestedActions: AssistantResponse['suggestedActions'] = [
    {
      label: 'Run Bounded Research Loop (Loop A)',
      actionType: 'launch_workflow',
      target: 'A_research',
      loopType: 'A_research',
    },
    {
      label: 'Run Adversarial Critic Loop (Loop B)',
      actionType: 'launch_workflow',
      target: 'B_adversarial',
      loopType: 'B_adversarial',
    },
  ];
  if (scoredEvidence[0]) {
    suggestedActions.push({
      label: `Inspect Evidence ${scoredEvidence[0].id}`,
      actionType: 'inspect_evidence',
      target: scoredEvidence[0].id,
    });
  }

  let finalAnswer = lines.join('\n');
  let modelUsed = 'local-hybrid-retriever';
  let gatewayMode: 'gemini-direct' | 'openrouter-google' | 'deterministic-local' = 'deterministic-local';

  const hasGeminiDirect = isGeminiDirectConfigured();
  const hasOpenRouter = isOpenRouterConfigured();

  // PRIMARY: Direct Google AI Studio (multi-key failover); SECONDARY: Google-only OpenRouter
  // Strictly over tenant- & ACL-filtered evidence and memories.
  if (hasGeminiDirect || hasOpenRouter) {
    const scopedContext = JSON.stringify({
      app: APP_PLATFORM_CONFIG.appName,
      org: principal.orgName,
      role: principal.role,
      focus: input.activeEntityName || null,
      workspaceContext: input.contextSummary?.slice(0, 300) || null,
      evidence: scoredEvidence.map((e) => ({
        id: e.id,
        classification: e.classification,
        freshness: e.freshness,
        claim: e.claim,
        source: e.documentRef,
      })),
      memories: memResult.memories.slice(0, 4).map((m) => ({
        layer: m.layer,
        title: m.title,
        content: m.content.slice(0, 220),
      })),
      knowledgeGaps,
      launchedRunId: launchedRunId || null,
    });

    const systemPrompt =
      `You are the scoped workspace intelligence assistant for ${APP_PLATFORM_CONFIG.appName}. ` +
      `Answer concisely using ONLY the provided evidence and organisational memories. ` +
      `Cite evidence inline as [EV-...]. Never invent private figures; state Unknown when evidence is missing.`;
    const userPrompt = `User Question: ${query}\n\nScoped Authorised Context:\n${scopedContext}`;

    if (hasGeminiDirect) {
      const direct = await callGeminiDirect({
        model: GEMINI_DIRECT_MODELS.default,
        tier: 'default',
        systemPrompt,
        userPrompt,
        maxTokens: 650,
        timeoutMs: 14_000,
      });
      if (direct.ok && direct.text) {
        finalAnswer = direct.text;
        modelUsed = direct.modelUsed;
        gatewayMode = 'gemini-direct';
      }
    }

    if (gatewayMode === 'deterministic-local' && hasOpenRouter) {
      const llm = await callGoogleViaOpenRouter({
        model: VERIFIED_GOOGLE_MODELS.default,
        tier: 'default',
        systemPrompt,
        userPrompt,
        maxTokens: 650,
        timeoutMs: 12_000,
      });

      if (llm.ok && llm.text) {
        finalAnswer = llm.text;
        modelUsed = llm.modelUsed;
        gatewayMode = 'openrouter-google';
      }
    }
  }

  return {
    answer: finalAnswer,
    citedEvidence: scoredEvidence.map((e) => ({
      id: e.id,
      claim: e.claim,
      classification: e.classification,
      documentRef: e.documentRef,
      freshness: e.freshness,
    })),
    recalledMemories: memResult.memories.slice(0, 4).map((m) => ({
      id: m.id,
      layer: m.layer,
      title: m.title,
      relevanceScore: m.relevanceScore,
    })),
    knowledgeGaps,
    suggestedActions,
    launchedRunId,
    modelUsed,
    gatewayMode,
  };
}
