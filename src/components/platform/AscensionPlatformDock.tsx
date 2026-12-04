'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bot,
  Brain,
  CheckCircle2,
  Database,
  Download,
  FileCheck2,
  Layers,
  Lock,
  LogIn,
  LogOut,
  Pause,
  Play,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  UserPlus,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AgentCapabilityDef,
  AgentRunRecord,
  EntityEdge,
  EntityNode,
  EvidenceAuditReport,
  EvidenceClassification,
  EvidenceFreshness,
  EvidenceRecord,
  LoopType,
  MemoryLayer,
  MemoryRecord,
  MetricBasis,
  MonitorSchedule,
  NotificationItem,
  OrgRole,
  OutcomeRecord,
  RequestPrincipal,
  UxLayer,
} from '@/lib/platform/types';
import type { ImpactSummary } from '@/lib/platform/outcomes';
import type { AssistantResponse } from '@/lib/platform/assistant';

export interface PlatformTheme {
  mode: 'light' | 'dark';
  accentBg: string;
  accentText: string;
  accentBorder: string;
  panelBg: string;
  cardBg: string;
  borderColor: string;
  primaryText: string;
  mutedText: string;
}

interface AscensionPlatformDockProps {
  appName: string;
  theme: PlatformTheme;
  activeEntityId?: string;
  activeEntityName?: string;
  activeView?: string;
  contextSummary?: string;
  uxLayer: UxLayer;
  onUxLayerChange: (layer: UxLayer) => void;
  onPrincipalChange?: (principal: RequestPrincipal) => void;
}

type DrawerMode = null | 'assistant' | 'evidence' | 'ops' | 'org';
type OpsSubTab = 'runs' | 'memory' | 'impact' | 'monitor';

const CLASSIFICATION_LABELS: Record<EvidenceClassification, string> = {
  verified_fact: 'Verified Fact',
  reported_claim: 'Reported Claim',
  founder_provided: 'Founder Provided',
  user_provided: 'User Provided',
  secondary_estimate: 'Secondary Estimate',
  model_inference: 'Analytical Inference',
  illustrative_assumption: 'Illustrative Assumption',
  assumption: 'Assumption',
  hypothesis: 'Hypothesis',
  estimate: 'Estimate',
  forecast: 'Forecast',
  unknown: 'Unknown',
};

export function openEvidenceInspector(query: string) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('ascension:inspect-evidence', { detail: { query } })
    );
  }
}

export function AscensionPlatformDock({
  appName,
  theme,
  activeEntityId,
  activeEntityName,
  activeView,
  contextSummary,
  uxLayer,
  onUxLayerChange,
  onPrincipalChange,
}: AscensionPlatformDockProps) {
  const [drawer, setDrawer] = useState<DrawerMode>(null);
  const [dockCollapsed, setDockCollapsed] = useState(true);
  const [opsTab, setOpsTab] = useState<OpsSubTab>('runs');

  const [principal, setPrincipal] = useState<RequestPrincipal | null>(null);
  const [storageMode, setStorageMode] = useState<string>('durable-local-fs');

  // Assistant state
  const [assistantQuery, setAssistantQuery] = useState('');
  const [assistantLaunch, setAssistantLaunch] = useState(true);
  const [assistantLoading, setAssistantLoading] = useState(false);
  const [assistantReply, setAssistantReply] = useState<AssistantResponse | null>(null);

  // Evidence state
  const [evidenceItems, setEvidenceItems] = useState<Array<EvidenceRecord & { freshness: EvidenceFreshness }>>([]);
  const [evidenceAudit, setEvidenceAudit] = useState<EvidenceAuditReport | null>(null);
  const [evidenceSearch, setEvidenceSearch] = useState('');
  const [newClaim, setNewClaim] = useState('');
  const [newDocRef, setNewDocRef] = useState('');
  const [newExcerpt, setNewExcerpt] = useState('');
  const [newClassification, setNewClassification] = useState<EvidenceClassification>('verified_fact');

  // Control Plane state
  const [runs, setRuns] = useState<AgentRunRecord[]>([]);
  const [agents, setAgents] = useState<AgentCapabilityDef[]>([]);
  const [runObjective, setRunObjective] = useState('');
  const [runLoopType, setRunLoopType] = useState<LoopType>('A_research');
  const [runRequireApproval, setRunRequireApproval] = useState(false);

  // Memory state
  const [memoryQuery, setMemoryQuery] = useState('');
  const [memoryLayerFilter, setMemoryLayerFilter] = useState<MemoryLayer | ''>('');
  const [memories, setMemories] = useState<Array<MemoryRecord & { relevanceScore: number; matchType: string }>>([]);
  const [entities, setEntities] = useState<EntityNode[]>([]);
  const [edges, setEdges] = useState<EntityEdge[]>([]);
  const [newMemTitle, setNewMemTitle] = useState('');
  const [newMemContent, setNewMemContent] = useState('');
  const [newMemLayer, setNewMemLayer] = useState<MemoryLayer>('procedural');

  // Outcomes & Impact state
  const [outcomes, setOutcomes] = useState<OutcomeRecord[]>([]);
  const [impactSummary, setImpactSummary] = useState<ImpactSummary | null>(null);
  const [outCategory, setOutCategory] = useState('workflow-decision');
  const [outBasis, setOutBasis] = useState<MetricBasis>('measured');
  const [outExpected, setOutExpected] = useState('');
  const [outActual, setOutActual] = useState('');
  const [outCorrection, setOutCorrection] = useState('');
  const [outBaselineMin, setOutBaselineMin] = useState('90');
  const [outActualMin, setOutActualMin] = useState('15');
  const [outAccepted, setOutAccepted] = useState(true);

  // Monitor state
  const [monitors, setMonitors] = useState<MonitorSchedule[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [tickStatus, setTickStatus] = useState<string | null>(null);

  // Auth / Org state
  const [authTab, setAuthTab] = useState<'login' | 'register' | 'team'>('register');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [regName, setRegName] = useState('');
  const [regOrgName, setRegOrgName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<OrgRole>('analyst');
  const [orgMembers, setOrgMembers] = useState<Array<{ userId: string; email: string; displayName: string; role: OrgRole; restrictedRoomIds: string[] }>>([]);
  const [auditCount, setAuditCount] = useState<number>(0);

  const [statusBanner, setStatusBanner] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);

  const flash = useCallback((text: string, tone: 'ok' | 'err' = 'ok') => {
    setStatusBanner({ text, tone });
    window.setTimeout(() => {
      setStatusBanner((prev) => (prev?.text === text ? null : prev));
    }, 3600);
  }, []);

  const loadAuthMe = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/me');
      if (res.ok) {
        const data = (await res.json()) as { principal: RequestPrincipal; storageMode: string };
        setPrincipal(data.principal);
        setStorageMode(data.storageMode);
        setLoginEmail((prev) => prev || data.principal.email);
        onPrincipalChange?.(data.principal);
      }
    } catch {
      // Non-blocking
    }
  }, [onPrincipalChange]);

  const loadEvidence = useCallback(async (q = '') => {
    try {
      const qs = new URLSearchParams();
      if (q.trim()) qs.set('q', q.trim());
      const res = await fetch(`/api/evidence?${qs.toString()}`);
      if (res.ok) {
        const data = (await res.json()) as {
          items: Array<EvidenceRecord & { freshness: EvidenceFreshness }>;
          audit: EvidenceAuditReport;
        };
        setEvidenceItems(data.items);
        setEvidenceAudit(data.audit);
      }
    } catch {
      // Ignore transient error
    }
  }, []);

  const loadRuns = useCallback(async () => {
    try {
      const res = await fetch('/api/control-plane/runs');
      if (res.ok) {
        const data = (await res.json()) as { runs: AgentRunRecord[]; agents: AgentCapabilityDef[] };
        setRuns(data.runs);
        setAgents(data.agents);
      }
    } catch {
      // Ignore
    }
  }, []);

  const loadMemory = useCallback(async (q = '', layer: MemoryLayer | '' = '') => {
    try {
      const qs = new URLSearchParams();
      if (q.trim()) qs.set('q', q.trim());
      if (layer) qs.set('layer', layer);
      const res = await fetch(`/api/memory?${qs.toString()}`);
      if (res.ok) {
        const data = (await res.json()) as {
          memories: Array<MemoryRecord & { relevanceScore: number; matchType: string }>;
          entities: EntityNode[];
          edges: EntityEdge[];
        };
        setMemories(data.memories);
        setEntities(data.entities);
        setEdges(data.edges);
      }
    } catch {
      // Ignore
    }
  }, []);

  const loadOutcomes = useCallback(async () => {
    try {
      const res = await fetch('/api/outcomes');
      if (res.ok) {
        const data = (await res.json()) as { outcomes: OutcomeRecord[]; summary: ImpactSummary };
        setOutcomes(data.outcomes);
        setImpactSummary(data.summary);
      }
    } catch {
      // Ignore
    }
  }, []);

  const loadMonitors = useCallback(async () => {
    try {
      const res = await fetch('/api/monitor/tick');
      if (res.ok) {
        const data = (await res.json()) as {
          monitors: MonitorSchedule[];
          notifications: NotificationItem[];
        };
        setMonitors(data.monitors);
        setNotifications(data.notifications);
      }
    } catch {
      // Ignore
    }
  }, []);

  const loadOrg = useCallback(async () => {
    try {
      const res = await fetch('/api/org');
      if (res.ok) {
        const data = (await res.json()) as {
          members: Array<{ userId: string; email: string; displayName: string; role: OrgRole; restrictedRoomIds: string[] }>;
          auditLogs: unknown[];
        };
        setOrgMembers(data.members);
        setAuditCount(data.auditLogs.length);
      }
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    void loadAuthMe();
    void loadRuns();
    void loadMonitors();
  }, [loadAuthMe, loadRuns, loadMonitors]);

  useEffect(() => {
    if (drawer === 'evidence') void loadEvidence(evidenceSearch);
    if (drawer === 'ops') {
      void loadRuns();
      void loadMemory(memoryQuery, memoryLayerFilter);
      void loadOutcomes();
      void loadMonitors();
    }
    if (drawer === 'org') void loadOrg();
  }, [drawer, evidenceSearch, memoryQuery, memoryLayerFilter, loadEvidence, loadRuns, loadMemory, loadOutcomes, loadMonitors, loadOrg]);

  const handleAssistantSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assistantQuery.trim()) return;
    setAssistantLoading(true);
    try {
      const res = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: assistantQuery,
          activeEntityId,
          activeEntityName,
          activeView,
          contextSummary,
          launchWorkflowIfRequested: assistantLaunch,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Assistant failed');
      setAssistantReply(data as AssistantResponse);
      if (data.launchedRunId) {
        void loadRuns();
        flash(`Assistant launched durable run ${data.launchedRunId}`);
      }
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Assistant error', 'err');
    } finally {
      setAssistantLoading(false);
    }
  };

  const handleAddEvidence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClaim.trim() || !newDocRef.trim()) return;
    const res = await fetch('/api/evidence', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entityId: activeEntityId,
        claim: newClaim,
        documentRef: newDocRef,
        excerpt: newExcerpt || newClaim,
        classification: newClassification,
        sourceReliability: newClassification === 'verified_fact' ? 92 : 70,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      flash(data.error || 'Failed to record evidence', 'err');
      return;
    }
    setNewClaim('');
    setNewDocRef('');
    setNewExcerpt('');
    await loadEvidence(evidenceSearch);
    flash(`Evidence ${data.evidence.id} recorded with provenance.`);
  };

  const handleCreateRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!runObjective.trim()) return;
    const res = await fetch('/api/control-plane/runs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        workflowType: `${runLoopType}_workflow`,
        loopType: runLoopType,
        objective: runObjective,
        entityId: activeEntityId,
        approvalRequired: runRequireApproval,
        executeDetached: false,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      flash(data.error || 'Run launch failed', 'err');
      return;
    }
    setRunObjective('');
    await loadRuns();
    flash(`Run ${data.run.id} (${data.run.state}) persisted.`);
  };

  const handleRunAction = async (
    runId: string,
    action: 'pause' | 'resume' | 'cancel' | 'approve' | 'reject' | 'retry_dlq'
  ) => {
    const res = await fetch(`/api/control-plane/runs/${encodeURIComponent(runId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    const data = await res.json();
    if (!res.ok) {
      flash(data.error || `Action ${action} failed`, 'err');
      return;
    }
    await loadRuns();
    flash(`Run ${runId} -> ${data.run.state}`);
  };

  const handleWriteMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemTitle.trim() || !newMemContent.trim()) return;
    const res = await fetch('/api/memory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'memory',
        layer: newMemLayer,
        entityId: activeEntityId,
        title: newMemTitle,
        content: newMemContent,
        sourceRef: 'operator-note',
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      flash(data.error || 'Failed to save memory', 'err');
      return;
    }
    setNewMemTitle('');
    setNewMemContent('');
    await loadMemory(memoryQuery, memoryLayerFilter);
    flash(`Saved immutable ${newMemLayer} memory record.`);
  };

  const handleLogOutcome = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!outExpected.trim() || !outActual.trim()) return;
    const res = await fetch('/api/outcomes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entityId: activeEntityId,
        category: outCategory,
        metricBasis: outBasis,
        recommendationAccepted: outAccepted,
        baselineMinutes: Number(outBaselineMin) || undefined,
        actualMinutes: Number(outActualMin) || undefined,
        expectedOutcome: outExpected,
        actualOutcome: outActual,
        userCorrection: outCorrection || undefined,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      flash(data.error || 'Outcome log failed', 'err');
      return;
    }
    setOutExpected('');
    setOutActual('');
    setOutCorrection('');
    await loadOutcomes();
    flash('Outcome & feedback persisted (Loop E updated).');
  };

  const handleMonitorTick = async () => {
    const res = await fetch('/api/monitor/tick', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    const data = await res.json();
    if (res.ok) {
      setTickStatus(
        `Tick ${data.tickId}: checked ${data.checkedMonitors} monitor(s), ${data.newMaterialDeltas} new material delta(s), ${data.deduplicatedEvents} deduplicated.`
      );
      await loadMonitors();
      await loadRuns();
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: loginEmail, password: loginPassword }),
    });
    const data = await res.json();
    if (!res.ok) {
      flash(data.error || 'Login failed', 'err');
      return;
    }
    await loadAuthMe();
    await loadOrg();
    await loadRuns();
    flash(`Signed in as ${data.principal.email} (${data.principal.role})`);
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: regName,
        orgName: regOrgName,
        email: regEmail,
        password: regPassword,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      flash(data.error || 'Registration failed', 'err');
      return;
    }
    await loadAuthMe();
    await loadOrg();
    await loadRuns();
    await loadEvidence();
    await loadMemory();
    flash(`Created isolated organisation "${data.principal.orgName}"`);
  };

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    await loadAuthMe();
    flash('Signed out to default workspace preview.');
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/org', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'invite',
        email: inviteEmail,
        displayName: inviteName,
        role: inviteRole,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      flash(data.error || 'Invite failed', 'err');
      return;
    }
    setInviteEmail('');
    setInviteName('');
    await loadOrg();
    flash(`Invited ${data.member.email} as ${data.member.role}.`);
  };

  const handleSwitchOrg = async (targetOrgId: string) => {
    const res = await fetch('/api/org', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'switch', targetOrgId }),
    });
    if (res.ok) {
      await loadAuthMe();
      await loadOrg();
      await loadRuns();
      await loadEvidence();
      await loadMemory();
      flash('Switched active tenant organisation.');
    }
  };

  useEffect(() => {
    const handler = (ev: Event) => {
      const custom = ev as CustomEvent<{ query?: string }>;
      const q = custom.detail?.query ?? '';
      setEvidenceSearch(q);
      setDockCollapsed(false);
      setDrawer('evidence');
      void loadEvidence(q);
    };
    window.addEventListener('ascension:inspect-evidence', handler);
    return () => window.removeEventListener('ascension:inspect-evidence', handler);
  }, [loadEvidence]);

  const pendingApprovals = runs.filter((r) => r.state === 'awaiting_approval').length;
  const inputCls =
    theme.mode === 'light'
      ? 'w-full rounded-[4px] border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-stone-500'
      : 'w-full rounded-[4px] border border-[#242934] bg-[#090B0E] px-2.5 py-1.5 text-xs text-[#F3F4F6] placeholder:text-[#6E7685] focus:outline-none focus:border-[#323946]';

  return (
    <>
      {/* Flat Utilitarian Bottom-Right Platform Dock */}
      {dockCollapsed ? (
        <button
          type="button"
          onClick={() => setDockCollapsed(false)}
          className={`fixed bottom-3 right-3 z-40 inline-flex items-center gap-2 rounded-[7px] border px-2.5 py-1.5 text-[11.5px] font-medium backdrop-blur-md transition-colors hover:border-[#323946] hover:text-[#F3F4F6] shadow-[0_8px_24px_-8px_rgba(0,0,0,0.65)] ${theme.panelBg} ${theme.mutedText} ${theme.borderColor}`}
          title="Open OpsPilot AI Workspace & Control Dock"
        >
          <Sparkles className="h-3.5 w-3.5 text-[#60A5FA]" />
          <span>Assistant</span>
          {pendingApprovals > 0 && (
            <span className="rounded-[3px] bg-[#F59E0B] px-1.5 font-mono text-[9px] font-semibold text-[#0C0E12]">
              {pendingApprovals}
            </span>
          )}
        </button>
      ) : (
      <div
        className={`fixed bottom-3 right-3 z-40 flex max-w-[calc(100vw-24px)] flex-wrap items-center gap-1 rounded-[6px] border px-2 py-1.5 ${theme.panelBg} ${theme.borderColor}`}
      >
        {/* Progressive Disclosure UX Layer Switch */}
        <div
          className={`hidden sm:flex items-center rounded-[4px] border p-0.5 text-[10px] font-mono ${theme.cardBg} ${theme.borderColor}`}
          title="Progressive Disclosure Depth"
        >
          {(['executive', 'operator', 'advanced'] as UxLayer[]).map((layer) => (
            <button
              key={layer}
              type="button"
              onClick={() => onUxLayerChange(layer)}
              className={`rounded-[3px] px-2 py-0.5 uppercase tracking-wider transition-colors ${
                uxLayer === layer
                  ? `${theme.accentBg} ${theme.accentText} font-semibold`
                  : `${theme.mutedText} hover:text-[#F3F4F6]`
              }`}
            >
              {layer === 'executive' ? 'Exec' : layer === 'operator' ? 'Ops' : 'Adv'}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setDrawer(drawer === 'assistant' ? null : 'assistant')}
          className={`inline-flex items-center gap-1.5 rounded-[4px] px-2.5 py-1 text-xs font-medium transition-colors ${
            drawer === 'assistant'
              ? `${theme.accentBg} ${theme.accentText}`
              : `${theme.cardBg} ${theme.primaryText} border ${theme.borderColor} hover:border-[#323946]`
          }`}
        >
          <Bot className="h-3.5 w-3.5" />
          <span>AI Workspace</span>
        </button>

        <button
          type="button"
          onClick={() => setDrawer(drawer === 'evidence' ? null : 'evidence')}
          className={`inline-flex items-center gap-1.5 rounded-[4px] px-2.5 py-1 text-xs font-medium transition-colors ${
            drawer === 'evidence'
              ? `${theme.accentBg} ${theme.accentText}`
              : `${theme.cardBg} ${theme.primaryText} border ${theme.borderColor} hover:border-[#323946]`
          }`}
        >
          <FileCheck2 className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Evidence</span>
        </button>

        <button
          type="button"
          onClick={() => setDrawer(drawer === 'ops' ? null : 'ops')}
          className={`relative inline-flex items-center gap-1.5 rounded-[4px] px-2.5 py-1 text-xs font-medium transition-colors ${
            drawer === 'ops'
              ? `${theme.accentBg} ${theme.accentText}`
              : `${theme.cardBg} ${theme.primaryText} border ${theme.borderColor} hover:border-[#323946]`
          }`}
        >
          <Brain className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Control &amp; Memory</span>
          {pendingApprovals > 0 && (
            <span className="ml-0.5 rounded-[3px] bg-[#F59E0B] px-1.5 py-0.2 font-mono text-[9px] font-semibold text-[#0C0E12]">
              {pendingApprovals}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setDrawer(drawer === 'org' ? null : 'org')}
          className={`inline-flex items-center gap-1.5 rounded-[4px] px-2.5 py-1 text-xs font-medium transition-colors ${
            drawer === 'org'
              ? `${theme.accentBg} ${theme.accentText}`
              : `${theme.cardBg} ${theme.primaryText} border ${theme.borderColor} hover:border-[#323946]`
          }`}
          title="Organisation, Auth & RBAC"
        >
          <Lock className="h-3.5 w-3.5" />
          <span className="max-w-[110px] truncate font-mono text-[10px]">
            {principal ? `${principal.orgSlug} · ${principal.role}` : 'Org'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setDockCollapsed(true)}
          className={`rounded-[4px] border px-2 py-1 text-xs font-mono leading-none transition-colors hover:border-[#323946] ${theme.cardBg} ${theme.mutedText} ${theme.borderColor}`}
          title="Minimize platform dock"
          aria-label="Minimize platform dock"
        >
          −
        </button>
      </div>
      )}

      {/* Slide-Over Enterprise Platform Drawer */}
      {drawer && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/70">
          <div
            className={`relative flex h-full w-full max-w-2xl flex-col border-l ${theme.panelBg} ${theme.borderColor} ${theme.primaryText}`}
          >
            {/* Header */}
            <div className={`flex items-center justify-between border-b px-5 py-3.5 ${theme.borderColor}`}>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold tracking-[-0.015em]">
                    {drawer === 'assistant' && `${appName} Context-Aware AI Workspace`}
                    {drawer === 'evidence' && 'Evidence & Provenance Inspector'}
                    {drawer === 'ops' && 'Agent Control Plane, Org Memory & Impact Ledger'}
                    {drawer === 'org' && 'Organisation Auth, Multi-Tenancy & RBAC'}
                  </h2>
                </div>
                <p className={`mt-0.5 font-mono text-[10px] ${theme.mutedText}`}>
                  Org: {principal?.orgName || 'Loading'} · Role: {principal?.role || 'guest'} · Store: {storageMode}
                  {activeEntityName ? ` · Focus: ${activeEntityName}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawer(null)}
                className={`rounded-[4px] border p-1.5 hover:border-[#323946] ${theme.cardBg} ${theme.borderColor}`}
                aria-label="Close platform drawer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {statusBanner && (
              <div
                className={`mx-5 mt-3 rounded-[4px] border px-3 py-2 text-xs font-medium ${
                  statusBanner.tone === 'ok'
                    ? 'border-[#22C55E]/35 bg-[#22C55E]/10 text-[#4ADE80]'
                    : 'border-[#EF4444]/35 bg-[#EF4444]/10 text-[#F87171]'
                }`}
              >
                {statusBanner.text}
              </div>
            )}

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              {/* ================= ASSISTANT DRAWER ================= */}
              {drawer === 'assistant' && (
                <div className="space-y-4">
                  <form onSubmit={handleAssistantSubmit} className="space-y-2.5">
                    <label className={`block font-mono text-[10px] uppercase tracking-wider ${theme.mutedText}`}>
                      Ask across scoped Evidence, Organisational Memory &amp; Active Context
                    </label>
                    <textarea
                      rows={3}
                      value={assistantQuery}
                      onChange={(e) => setAssistantQuery(e.target.value)}
                      placeholder="e.g. What discrepancies or historical lessons apply to this company, and should we run an adversarial check?"
                      className={inputCls}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className={`flex items-center gap-2 text-xs ${theme.mutedText}`}>
                        <input
                          type="checkbox"
                          checked={assistantLaunch}
                          onChange={(e) => setAssistantLaunch(e.target.checked)}
                        />
                        Auto-launch approved bounded loop when requested
                      </label>
                      <button
                        type="submit"
                        disabled={assistantLoading || !assistantQuery.trim()}
                        className={`inline-flex items-center gap-1.5 rounded-[4px] px-3.5 py-2 text-xs font-semibold disabled:opacity-50 ${theme.accentBg} ${theme.accentText}`}
                      >
                        <Send className="h-3.5 w-3.5" />
                        {assistantLoading ? 'Retrieving...' : 'Ask Workspace Assistant'}
                      </button>
                    </div>
                  </form>

                  {assistantReply && (
                    <div className={`space-y-3 rounded-[6px] border p-4 ${theme.cardBg} ${theme.borderColor}`}>
                      <div className="whitespace-pre-wrap text-xs leading-relaxed">
                        {assistantReply.answer}
                      </div>

                      {assistantReply.citedEvidence.length > 0 && (
                        <div className="space-y-1.5 border-t pt-3 border-current/10">
                          <div className={`font-mono text-[10px] uppercase ${theme.mutedText}`}>
                            Cited Evidence ({assistantReply.citedEvidence.length})
                          </div>
                          {assistantReply.citedEvidence.map((ev) => (
                            <button
                              key={ev.id}
                              type="button"
                              onClick={() => {
                                setEvidenceSearch(ev.id);
                                setDrawer('evidence');
                              }}
                              className={`block w-full rounded-[4px] border p-2 text-left text-xs transition hover:opacity-90 ${theme.panelBg} ${theme.borderColor}`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-[10px] font-bold">{ev.id}</span>
                                <span className={`font-mono text-[10px] ${theme.mutedText}`}>
                                  {ev.classification} · {ev.freshness}
                                </span>
                              </div>
                              <div className="mt-0.5 text-[11px]">{ev.claim}</div>
                            </button>
                          ))}
                        </div>
                      )}

                      {assistantReply.knowledgeGaps.length > 0 && (
                        <div className="rounded-[4px] border border-amber-500/35 bg-amber-500/10 p-2.5 text-xs">
                          <div className="flex items-center gap-1.5 font-semibold text-amber-500">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            Detected Knowledge Gaps / Uncertainty
                          </div>
                          <ul className="mt-1 list-disc pl-4 space-y-0.5 text-[11px]">
                            {assistantReply.knowledgeGaps.map((g, i) => (
                              <li key={i}>{g}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* ================= EVIDENCE INSPECTOR DRAWER ================= */}
              {drawer === 'evidence' && (
                <div className="space-y-4">
                  {evidenceAudit && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div className={`rounded-[6px] border p-2.5 ${theme.cardBg} ${theme.borderColor}`}>
                        <div className={`font-mono text-[9px] uppercase ${theme.mutedText}`}>Total Claims</div>
                        <div className="text-lg font-bold tabular-nums">{evidenceAudit.totalClaims}</div>
                      </div>
                      <div className={`rounded-[6px] border p-2.5 ${theme.cardBg} ${theme.borderColor}`}>
                        <div className={`font-mono text-[9px] uppercase ${theme.mutedText}`}>Verified Facts</div>
                        <div className="text-lg font-semibold text-[#4ADE80] tabular-nums">{evidenceAudit.verifiedCount}</div>
                      </div>
                      <div className={`rounded-[6px] border p-2.5 ${theme.cardBg} ${theme.borderColor}`}>
                        <div className={`font-mono text-[9px] uppercase ${theme.mutedText}`}>Contradictions</div>
                        <div className="text-lg font-semibold text-[#FBBF24] tabular-nums">{evidenceAudit.contradictionPairs.length}</div>
                      </div>
                      <div className={`rounded-[6px] border p-2.5 ${theme.cardBg} ${theme.borderColor}`}>
                        <div className={`font-mono text-[9px] uppercase ${theme.mutedText}`}>Stale / Circular</div>
                        <div className="text-lg font-semibold text-[#F87171] tabular-nums">
                          {evidenceAudit.staleIds.length}/{evidenceAudit.circularCitationChains.length}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 opacity-50" />
                      <input
                        type="text"
                        value={evidenceSearch}
                        onChange={(e) => setEvidenceSearch(e.target.value)}
                        placeholder="Filter evidence by claim, document, or ID..."
                        className={`${inputCls} pl-8`}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => void loadEvidence(evidenceSearch)}
                      className={`rounded-[4px] border px-3 text-xs ${theme.cardBg} ${theme.borderColor}`}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="space-y-2">
                    {evidenceItems.map((ev) => (
                      <div key={ev.id} className={`rounded-[6px] border p-3 space-y-1.5 ${theme.cardBg} ${theme.borderColor}`}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[10px] font-bold">{ev.id}</span>
                            <span className={`rounded-[3px] px-1.5 py-0.5 font-mono text-[9px] font-semibold ${
                              ev.classification === 'verified_fact'
                                ? 'bg-[#22C55E]/15 text-[#4ADE80]'
                                : ev.classification === 'unknown' || ev.classification === 'assumption'
                                  ? 'bg-[#F59E0B]/15 text-[#FBBF24]'
                                  : 'bg-[#2563EB]/15 text-[#60A5FA]'
                            }`}>
                              {CLASSIFICATION_LABELS[ev.classification]}
                            </span>
                            <span className={`font-mono text-[9px] uppercase ${theme.mutedText}`}>
                              {ev.freshness} · rel {ev.sourceReliability}/100 · v{ev.evidenceVersion}
                            </span>
                          </div>
                          {ev.restrictedRoomId && (
                            <span className="rounded-[3px] bg-[#EF4444]/15 px-1.5 py-0.5 font-mono text-[9px] text-[#F87171]">
                              RESTRICTED: {ev.restrictedRoomId}
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-medium">{ev.claim}</div>
                        <blockquote className={`border-l-2 pl-2.5 text-[11px] italic ${theme.mutedText} ${theme.borderColor}`}>
                          &ldquo;{ev.excerpt}&rdquo;
                        </blockquote>
                        <div className={`flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] ${theme.mutedText}`}>
                          <span>Source: {ev.documentRef}{ev.sectionRef ? ` (${ev.sectionRef})` : ''}</span>
                          <span>Retrieved: {ev.retrievedAt.slice(0, 10)}</span>
                        </div>
                        {ev.contradictsEvidenceIds.length > 0 && (
                          <div className="rounded border border-amber-500/35 bg-amber-500/10 px-2 py-1 font-mono text-[10px] text-amber-500">
                            Contradicts: {ev.contradictsEvidenceIds.join(', ')}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Record New Evidence */}
                  <form onSubmit={handleAddEvidence} className={`space-y-2 rounded-[6px] border p-3.5 ${theme.cardBg} ${theme.borderColor}`}>
                    <div className="font-mono text-[10px] font-semibold uppercase tracking-wider">
                      + Record Traceable Evidence Claim
                    </div>
                    <input
                      type="text"
                      value={newClaim}
                      onChange={(e) => setNewClaim(e.target.value)}
                      placeholder="Material claim statement"
                      className={inputCls}
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={newDocRef}
                        onChange={(e) => setNewDocRef(e.target.value)}
                        placeholder="Source URL or Document Ref"
                        className={inputCls}
                      />
                      <select
                        value={newClassification}
                        onChange={(e) => setNewClassification(e.target.value as EvidenceClassification)}
                        className={inputCls}
                      >
                        {Object.entries(CLASSIFICATION_LABELS).map(([k, v]) => (
                          <option key={k} value={k} className="text-black">
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                    <input
                      type="text"
                      value={newExcerpt}
                      onChange={(e) => setNewExcerpt(e.target.value)}
                      placeholder="Verbatim supporting excerpt"
                      className={inputCls}
                    />
                    <button
                      type="submit"
                      className={`inline-flex items-center gap-1.5 rounded-[4px] px-3 py-1.5 text-xs font-semibold ${theme.accentBg} ${theme.accentText}`}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Commit Evidence to Provenance Ledger
                    </button>
                  </form>
                </div>
              )}

              {/* ================= CONTROL PLANE / MEMORY / IMPACT / MONITOR ================= */}
              {drawer === 'ops' && (
                <div className="space-y-4">
                  <div className={`flex flex-wrap gap-1.5 rounded-[6px] border p-1 ${theme.cardBg} ${theme.borderColor}`}>
                    {([
                      { id: 'runs', label: 'Control Plane', icon: Activity },
                      { id: 'memory', label: 'Org Memory & Graph', icon: Database },
                      { id: 'impact', label: 'Outcome Impact', icon: TrendingUp },
                      { id: 'monitor', label: 'Monitor Loop F', icon: Radio },
                    ] as const).map((t) => {
                      const Icon = t.icon;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setOpsTab(t.id)}
                          className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-[4px] px-2.5 py-1.5 text-xs font-medium transition ${
                            opsTab === t.id ? `${theme.accentBg} ${theme.accentText}` : theme.mutedText
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          <span>{t.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {opsTab === 'runs' && (
                    <div className="space-y-4">
                      <form onSubmit={handleCreateRun} className={`space-y-2.5 rounded-[6px] border p-3.5 ${theme.cardBg} ${theme.borderColor}`}>
                        <div className="font-mono text-[10px] font-semibold uppercase">
                          Launch Bounded Agentic Loop (Server-Durable)
                        </div>
                        <input
                          type="text"
                          value={runObjective}
                          onChange={(e) => setRunObjective(e.target.value)}
                          placeholder="Workflow objective (e.g. Audit Q3 financials and flag contradictions)"
                          className={inputCls}
                        />
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={runLoopType}
                            onChange={(e) => setRunLoopType(e.target.value as LoopType)}
                            className={`${inputCls} !w-auto`}
                          >
                            <option value="A_research" className="text-black">Loop A: Research</option>
                            <option value="B_adversarial" className="text-black">Loop B: Adversarial Critic</option>
                            <option value="C_decision" className="text-black">Loop C: Decision Gate</option>
                            <option value="D_execution" className="text-black">Loop D: Approved Execution</option>
                            <option value="E_outcome_learning" className="text-black">Loop E: Outcome Learning</option>
                            <option value="F_monitoring" className="text-black">Loop F: Continuous Monitor</option>
                            <option value="G_self_eval" className="text-black">Loop G: Self-Evaluation</option>
                          </select>
                          <label className={`flex items-center gap-1.5 text-xs ${theme.mutedText}`}>
                            <input
                              type="checkbox"
                              checked={runRequireApproval}
                              onChange={(e) => setRunRequireApproval(e.target.checked)}
                            />
                            Require Human Approval Gate
                          </label>
                          <button
                            type="submit"
                            className={`ml-auto inline-flex items-center gap-1 rounded-[4px] px-3 py-1.5 text-xs font-semibold ${theme.accentBg} ${theme.accentText}`}
                          >
                            <Play className="h-3 w-3" />
                            Dispatch Run
                          </button>
                        </div>
                      </form>

                      <div className="space-y-2">
                        {runs.map((r) => (
                          <div key={r.id} className={`rounded-[6px] border p-3 space-y-2 ${theme.cardBg} ${theme.borderColor}`}>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-[10px] font-bold">{r.id}</span>
                                <span className="rounded bg-current/10 px-1.5 py-0.5 font-mono text-[9px]">{r.loopType}</span>
                                <span className={`rounded-[3px] px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase ${
                                  r.state === 'completed'
                                    ? 'bg-[#22C55E]/15 text-[#4ADE80]'
                                    : r.state === 'awaiting_approval'
                                      ? 'bg-[#F59E0B]/15 text-[#FBBF24]'
                                      : r.state === 'dead_letter' || r.state === 'failed'
                                        ? 'bg-[#EF4444]/15 text-[#F87171]'
                                        : 'bg-[#2563EB]/15 text-[#60A5FA]'
                                }`}>
                                  {r.state.replace(/_/g, ' ')}
                                </span>
                              </div>
                              <span className={`font-mono text-[10px] ${theme.mutedText}`}>
                                {r.resourceUsage.iterationsUsed}/{r.budget.maxIterations} iters · {r.resourceUsage.elapsedMs}ms
                              </span>
                            </div>
                            <div className="text-xs font-medium">{r.objective}</div>
                            <div className="space-y-1">
                              {r.steps.map((s) => (
                                <div key={s.stepId} className={`flex items-center justify-between text-[11px] ${theme.mutedText}`}>
                                  <span>
                                    {s.iteration}. {s.name} ({s.status})
                                  </span>
                                  <span className="font-mono text-[10px]">
                                    {s.durationMs !== null && s.durationMs !== undefined ? `${s.durationMs}ms` : 'pending'}
                                  </span>
                                </div>
                              ))}
                            </div>
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {r.state === 'awaiting_approval' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void handleRunAction(r.id, 'approve')}
                                    className="inline-flex items-center gap-1 rounded-[4px] bg-[#2563EB] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#1D4ED8]"
                                  >
                                    <CheckCircle2 className="h-3 w-3" /> Approve
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleRunAction(r.id, 'reject')}
                                    className="inline-flex items-center gap-1 rounded-[4px] border border-[#EF4444]/40 bg-[#EF4444]/15 px-2.5 py-1 text-[11px] font-medium text-[#F87171] hover:bg-[#EF4444]/25"
                                  >
                                    <XCircle className="h-3 w-3" /> Reject
                                  </button>
                                </>
                              )}
                              {(r.state === 'running' || r.state === 'queued') && (
                                <button
                                  type="button"
                                  onClick={() => void handleRunAction(r.id, 'pause')}
                                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] ${theme.borderColor}`}
                                >
                                  <Pause className="h-3 w-3" /> Pause
                                </button>
                              )}
                              {r.state === 'paused' && (
                                <button
                                  type="button"
                                  onClick={() => void handleRunAction(r.id, 'resume')}
                                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] ${theme.borderColor}`}
                                >
                                  <Play className="h-3 w-3" /> Resume
                                </button>
                              )}
                              {(r.state === 'dead_letter' || r.state === 'failed') && (
                                <button
                                  type="button"
                                  onClick={() => void handleRunAction(r.id, 'retry_dlq')}
                                  className="inline-flex items-center gap-1 rounded-md bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-black"
                                >
                                  <RotateCcw className="h-3 w-3" /> Retry DLQ
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>

                      {agents.length > 0 && (
                        <div className={`rounded-[6px] border p-3 space-y-2 ${theme.cardBg} ${theme.borderColor}`}>
                          <div className="font-mono text-[10px] font-semibold uppercase">
                            Scoped Agent Registry ({agents.length} Specialist Agents)
                          </div>
                          {agents.map((ag) => (
                            <div key={ag.id} className="flex items-start justify-between gap-2 text-xs border-t pt-2 border-current/10">
                              <div>
                                <div className="font-semibold">{ag.name}</div>
                                <div className={`font-mono text-[10px] ${theme.mutedText}`}>
                                  Tools: {ag.allowedTools.join(', ')} · Approval gates: {ag.requiresApprovalFor.join(', ')}
                                </div>
                              </div>
                              <span className="rounded-[3px] bg-[#22C55E]/15 px-1.5 py-0.5 font-mono text-[9px] text-[#4ADE80]">
                                {ag.healthStatus}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {opsTab === 'memory' && (
                    <div className="space-y-4">
                      <div className="flex flex-wrap gap-2">
                        <input
                          type="text"
                          value={memoryQuery}
                          onChange={(e) => setMemoryQuery(e.target.value)}
                          placeholder="Hybrid semantic + keyword memory search..."
                          className={`${inputCls} flex-1`}
                        />
                        <select
                          value={memoryLayerFilter}
                          onChange={(e) => setMemoryLayerFilter(e.target.value as MemoryLayer | '')}
                          className={`${inputCls} !w-auto`}
                        >
                          <option value="" className="text-black">All 4 Layers</option>
                          <option value="working" className="text-black">Working</option>
                          <option value="episodic" className="text-black">Episodic</option>
                          <option value="semantic" className="text-black">Semantic</option>
                          <option value="procedural" className="text-black">Procedural</option>
                        </select>
                      </div>

                      <div className="space-y-2">
                        {memories.map((m) => (
                          <div key={m.id} className={`rounded-[6px] border p-3 space-y-1 ${theme.cardBg} ${theme.borderColor}`}>
                            <div className="flex items-center justify-between gap-2">
                              <span className="rounded bg-current/10 px-1.5 py-0.5 font-mono text-[9px] uppercase font-semibold">
                                {m.layer}
                              </span>
                              <span className={`font-mono text-[10px] ${theme.mutedText}`}>
                                score {(m.relevanceScore * 100).toFixed(0)}% · {m.sourceRef}
                              </span>
                            </div>
                            <div className="text-xs font-semibold">{m.title}</div>
                            <div className={`text-[11px] leading-relaxed ${theme.mutedText}`}>{m.content}</div>
                          </div>
                        ))}
                      </div>

                      <div className={`rounded-[6px] border p-3 space-y-2 ${theme.cardBg} ${theme.borderColor}`}>
                        <div className="font-mono text-[10px] font-semibold uppercase">
                          Entity Relationship Graph ({entities.length} Nodes · {edges.length} Temporal Edges)
                        </div>
                        {entities.map((ent) => (
                          <div key={ent.id} className="border-t pt-2 border-current/10 text-xs">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold">{ent.name}</span>
                              <span className={`font-mono text-[10px] ${theme.mutedText}`}>
                                {ent.entityType} · {ent.snapshots.length} snapshot(s)
                              </span>
                            </div>
                            {ent.snapshots[ent.snapshots.length - 1] && (
                              <div className={`mt-0.5 text-[11px] ${theme.mutedText}`}>
                                Latest: {ent.snapshots[ent.snapshots.length - 1].summary}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>

                      <form onSubmit={handleWriteMemory} className={`space-y-2 rounded-[6px] border p-3 ${theme.cardBg} ${theme.borderColor}`}>
                        <div className="font-mono text-[10px] font-semibold uppercase">+ Write Immutable Org Memory</div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input
                            type="text"
                            value={newMemTitle}
                            onChange={(e) => setNewMemTitle(e.target.value)}
                            placeholder="Lesson / rule title"
                            className={`${inputCls} sm:col-span-2`}
                          />
                          <select
                            value={newMemLayer}
                            onChange={(e) => setNewMemLayer(e.target.value as MemoryLayer)}
                            className={inputCls}
                          >
                            <option value="procedural" className="text-black">Procedural</option>
                            <option value="semantic" className="text-black">Semantic</option>
                            <option value="episodic" className="text-black">Episodic</option>
                            <option value="working" className="text-black">Working</option>
                          </select>
                        </div>
                        <textarea
                          rows={2}
                          value={newMemContent}
                          onChange={(e) => setNewMemContent(e.target.value)}
                          placeholder="Verified organisational rule, historical lesson, or context..."
                          className={inputCls}
                        />
                        <button
                          type="submit"
                          className={`rounded-[4px] px-3 py-1.5 text-xs font-semibold ${theme.accentBg} ${theme.accentText}`}
                        >
                          Save to Org Memory
                        </button>
                      </form>
                    </div>
                  )}

                  {opsTab === 'impact' && (
                    <div className="space-y-4">
                      {impactSummary && (
                        <>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            <div className={`rounded-[6px] border p-2.5 ${theme.cardBg} ${theme.borderColor}`}>
                              <div className={`font-mono text-[9px] uppercase ${theme.mutedText}`}>Measured Logs</div>
                              <div className="text-lg font-semibold text-[#4ADE80] tabular-nums">{impactSummary.measuredCount}</div>
                            </div>
                            <div className={`rounded-[6px] border p-2.5 ${theme.cardBg} ${theme.borderColor}`}>
                              <div className={`font-mono text-[9px] uppercase ${theme.mutedText}`}>Acceptance Rate</div>
                              <div className="text-lg font-bold tabular-nums">
                                {impactSummary.acceptanceRatePct !== null ? `${impactSummary.acceptanceRatePct}%` : '—'}
                              </div>
                            </div>
                            <div className={`rounded-[6px] border p-2.5 ${theme.cardBg} ${theme.borderColor}`}>
                              <div className={`font-mono text-[9px] uppercase ${theme.mutedText}`}>Measured Time Saved</div>
                              <div className="text-lg font-bold tabular-nums">{impactSummary.measuredMinutesRecovered}m</div>
                            </div>
                            <div className={`rounded-[6px] border p-2.5 ${theme.cardBg} ${theme.borderColor}`}>
                              <div className={`font-mono text-[9px] uppercase ${theme.mutedText}`}>Loop E Corrections</div>
                              <div className="text-lg font-bold text-amber-500 tabular-nums">{impactSummary.correctionCount}</div>
                            </div>
                          </div>
                          <div className={`rounded-[4px] border p-2.5 text-[11px] ${theme.cardBg} ${theme.borderColor} ${theme.mutedText}`}>
                            <strong>Epistemic Separation:</strong> {impactSummary.policyDisclosure}
                          </div>
                          <a
                            href="/api/outcomes?format=markdown"
                            className={`inline-flex items-center gap-1.5 rounded-[4px] border px-3 py-1.5 text-xs font-semibold ${theme.cardBg} ${theme.borderColor}`}
                          >
                            <Download className="h-3.5 w-3.5" />
                            Download Monthly Business Impact Report (.md)
                          </a>
                        </>
                      )}

                      <form onSubmit={handleLogOutcome} className={`space-y-2 rounded-[6px] border p-3.5 ${theme.cardBg} ${theme.borderColor}`}>
                        <div className="font-mono text-[10px] font-semibold uppercase">
                          + Log Real Outcome &amp; User Correction (Loop E)
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={outCategory}
                            onChange={(e) => setOutCategory(e.target.value)}
                            placeholder="Category"
                            className={inputCls}
                          />
                          <select
                            value={outBasis}
                            onChange={(e) => setOutBasis(e.target.value as MetricBasis)}
                            className={inputCls}
                          >
                            <option value="measured" className="text-black">Measured</option>
                            <option value="user_reported" className="text-black">User Reported</option>
                            <option value="estimated" className="text-black">Estimated</option>
                            <option value="hypothetical" className="text-black">Hypothetical</option>
                          </select>
                        </div>
                        <input
                          type="text"
                          value={outExpected}
                          onChange={(e) => setOutExpected(e.target.value)}
                          placeholder="Expected outcome / hypothesis"
                          className={inputCls}
                        />
                        <input
                          type="text"
                          value={outActual}
                          onChange={(e) => setOutActual(e.target.value)}
                          placeholder="Observed actual outcome"
                          className={inputCls}
                        />
                        <input
                          type="text"
                          value={outCorrection}
                          onChange={(e) => setOutCorrection(e.target.value)}
                          placeholder="Optional user correction (stored in episodic memory for review)"
                          className={inputCls}
                        />
                        <div className="grid grid-cols-3 gap-2 items-center">
                          <input
                            type="number"
                            value={outBaselineMin}
                            onChange={(e) => setOutBaselineMin(e.target.value)}
                            placeholder="Baseline mins"
                            className={inputCls}
                          />
                          <input
                            type="number"
                            value={outActualMin}
                            onChange={(e) => setOutActualMin(e.target.value)}
                            placeholder="Actual mins"
                            className={inputCls}
                          />
                          <label className={`flex items-center gap-1.5 text-xs ${theme.mutedText}`}>
                            <input
                              type="checkbox"
                              checked={outAccepted}
                              onChange={(e) => setOutAccepted(e.target.checked)}
                            />
                            Accepted
                          </label>
                        </div>
                        <button
                          type="submit"
                          className={`rounded-[4px] px-3 py-1.5 text-xs font-semibold ${theme.accentBg} ${theme.accentText}`}
                        >
                          Record Outcome
                        </button>
                      </form>

                      <div className="space-y-2">
                        {outcomes.slice(0, 10).map((o) => (
                          <div key={o.id} className={`rounded-[6px] border p-2.5 text-xs ${theme.cardBg} ${theme.borderColor}`}>
                            <div className="flex items-center justify-between font-mono text-[10px]">
                              <span className="uppercase font-bold">{o.metricBasis} · {o.category}</span>
                              <span className={theme.mutedText}>{o.createdAt.slice(0, 10)}</span>
                            </div>
                            <div className="mt-1">Expected: {o.expectedOutcome}</div>
                            <div className={theme.mutedText}>Actual: {o.actualOutcome}</div>
                            {o.userCorrection && (
                              <div className="mt-1 text-amber-500">Correction: {o.userCorrection}</div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {opsTab === 'monitor' && (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-semibold">Scheduled Continuous Monitors (Loop F)</div>
                        <button
                          type="button"
                          onClick={() => void handleMonitorTick()}
                          className={`inline-flex items-center gap-1.5 rounded-[4px] px-3 py-1.5 text-xs font-semibold ${theme.accentBg} ${theme.accentText}`}
                        >
                          <Radio className="h-3.5 w-3.5" />
                          Run Monitor Tick Now
                        </button>
                      </div>
                      {tickStatus && (
                        <div className="rounded-[4px] border border-[#22C55E]/35 bg-[#22C55E]/10 p-2.5 text-xs text-[#4ADE80]">
                          {tickStatus}
                        </div>
                      )}
                      {monitors.map((m) => (
                        <div key={m.id} className={`rounded-[6px] border p-3 text-xs ${theme.cardBg} ${theme.borderColor}`}>
                          <div className="flex items-center justify-between">
                            <span className="font-semibold">{m.label}</span>
                            <span className="font-mono text-[10px] uppercase text-[#4ADE80]">{m.lastStatus}</span>
                          </div>
                          <div className={`mt-1 font-mono text-[10px] ${theme.mutedText}`}>
                            Every {m.cadenceMinutes}m · Fingerprints tracked: {m.seenFingerprints.length} · Last deltas: {m.lastDeltaCount}
                          </div>
                        </div>
                      ))}

                      <div className="space-y-2">
                        <div className="font-mono text-[10px] uppercase font-semibold">
                          Proactive Notifications ({notifications.length})
                        </div>
                        {notifications.map((n) => (
                          <div key={n.id} className={`rounded-[6px] border p-3 text-xs ${theme.cardBg} ${theme.borderColor}`}>
                            <div className="flex items-center justify-between">
                              <span className="font-semibold">{n.title}</span>
                              <span className={`font-mono text-[9px] uppercase ${
                                n.severity === 'critical' ? 'text-[#F87171]' : 'text-[#FBBF24]'
                              }`}>
                                {n.severity}
                              </span>
                            </div>
                            <div className={`mt-1 text-[11px] ${theme.mutedText}`}>{n.body}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ================= ORG / AUTH / RBAC DRAWER ================= */}
              {drawer === 'org' && (
                <div className="space-y-4">
                  <div className={`rounded-[6px] border p-3.5 space-y-2 ${theme.cardBg} ${theme.borderColor}`}>
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-xs font-bold">{principal?.displayName}</div>
                        <div className={`font-mono text-[10px] ${theme.mutedText}`}>
                          {principal?.email} · Auth: {principal?.authMode} · Audit records: {auditCount}
                        </div>
                      </div>
                      {principal?.authenticated && (
                        <button
                          type="button"
                          onClick={() => void handleLogout()}
                          className={`inline-flex items-center gap-1 rounded-[4px] border px-2.5 py-1 text-xs ${theme.borderColor}`}
                        >
                          <LogOut className="h-3.5 w-3.5" /> Sign Out
                        </button>
                      )}
                    </div>
                    {principal && principal.availableOrgs.length > 1 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {principal.availableOrgs.map((o) => (
                          <button
                            key={o.id}
                            type="button"
                            onClick={() => void handleSwitchOrg(o.id)}
                            className={`rounded-[4px] px-2.5 py-1 font-mono text-[10px] border ${
                              o.id === principal.orgId
                                ? `${theme.accentBg} ${theme.accentText}`
                                : theme.borderColor
                            }`}
                          >
                            {o.name} ({o.role})
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className={`flex gap-1 rounded-[6px] border p-1 ${theme.cardBg} ${theme.borderColor}`}>
                    {([
                      { id: 'login', label: 'Sign In', icon: LogIn },
                      { id: 'register', label: 'Create Isolated Org', icon: Layers },
                      { id: 'team', label: 'Team & RBAC', icon: Users },
                    ] as const).map((t) => {
                      const Icon = t.icon;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setAuthTab(t.id)}
                          className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-[4px] px-2.5 py-1.5 text-xs font-medium ${
                            authTab === t.id ? `${theme.accentBg} ${theme.accentText}` : theme.mutedText
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          {t.label}
                        </button>
                      );
                    })}
                  </div>

                  {authTab === 'login' && (
                    <form onSubmit={handleLogin} className={`space-y-2.5 rounded-[6px] border p-3.5 ${theme.cardBg} ${theme.borderColor}`}>
                      <div className="text-xs font-semibold">Sign In with Signed HttpOnly Session Cookie</div>
                      <input
                        type="email"
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        placeholder="Work email"
                        className={inputCls}
                      />
                      <input
                        type="password"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="Password"
                        className={inputCls}
                      />
                      <div className={`font-mono text-[10px] ${theme.mutedText}`}>
                        Sign in with your registered organisation credentials, or create a new tenant-isolated workspace under Register.
                      </div>
                      <button
                        type="submit"
                        className={`inline-flex items-center gap-1.5 rounded-[4px] px-3.5 py-2 text-xs font-semibold ${theme.accentBg} ${theme.accentText}`}
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Authenticate Session
                      </button>
                    </form>
                  )}

                  {authTab === 'register' && (
                    <form onSubmit={handleRegister} className={`space-y-2.5 rounded-[6px] border p-3.5 ${theme.cardBg} ${theme.borderColor}`}>
                      <div className="text-xs font-semibold">Onboard a Brand-New Tenant-Isolated Organisation</div>
                      <input
                        type="text"
                        value={regOrgName}
                        onChange={(e) => setRegOrgName(e.target.value)}
                        placeholder="Organisation / Fund name"
                        className={inputCls}
                      />
                      <input
                        type="text"
                        value={regName}
                        onChange={(e) => setRegName(e.target.value)}
                        placeholder="Your full name"
                        className={inputCls}
                      />
                      <input
                        type="email"
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="Work email"
                        className={inputCls}
                      />
                      <input
                        type="password"
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="Password (min 8 chars)"
                        className={inputCls}
                      />
                      <button
                        type="submit"
                        className={`inline-flex items-center gap-1.5 rounded-[4px] px-3.5 py-2 text-xs font-semibold ${theme.accentBg} ${theme.accentText}`}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Create Organisation &amp; Sign In
                      </button>
                    </form>
                  )}

                  {authTab === 'team' && (
                    <div className="space-y-3">
                      <div className={`rounded-[6px] border p-3 space-y-2 ${theme.cardBg} ${theme.borderColor}`}>
                        <div className="font-mono text-[10px] font-semibold uppercase">
                          Organisation Members &amp; Restricted Room ACLs ({orgMembers.length})
                        </div>
                        {orgMembers.map((m) => (
                          <div key={m.userId} className="flex items-center justify-between text-xs border-t pt-2 border-current/10">
                            <div>
                              <div className="font-semibold">{m.displayName}</div>
                              <div className={`font-mono text-[10px] ${theme.mutedText}`}>{m.email}</div>
                            </div>
                            <div className="text-right">
                              <span className="rounded bg-current/10 px-2 py-0.5 font-mono text-[10px] uppercase">{m.role}</span>
                              {m.restrictedRoomIds.length > 0 && (
                                <div className={`mt-0.5 font-mono text-[9px] ${theme.mutedText}`}>
                                  Rooms: {m.restrictedRoomIds.length}
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>

                      <form onSubmit={handleInvite} className={`space-y-2 rounded-[6px] border p-3 ${theme.cardBg} ${theme.borderColor}`}>
                        <div className="font-mono text-[10px] font-semibold uppercase">
                          Invite Team Member (Admin / Partner Only)
                        </div>
                        <input
                          type="text"
                          value={inviteName}
                          onChange={(e) => setInviteName(e.target.value)}
                          placeholder="Full name"
                          className={inputCls}
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="email"
                            value={inviteEmail}
                            onChange={(e) => setInviteEmail(e.target.value)}
                            placeholder="Work email"
                            className={inputCls}
                          />
                          <select
                            value={inviteRole}
                            onChange={(e) => setInviteRole(e.target.value as OrgRole)}
                            className={inputCls}
                          >
                            <option value="partner" className="text-black">Partner</option>
                            <option value="analyst" className="text-black">Analyst</option>
                            <option value="viewer" className="text-black">Viewer</option>
                            <option value="admin" className="text-black">Admin</option>
                          </select>
                        </div>
                        <button
                          type="submit"
                          className={`inline-flex items-center gap-1.5 rounded-[4px] px-3 py-1.5 text-xs font-semibold ${theme.accentBg} ${theme.accentText}`}
                        >
                          <UserPlus className="h-3.5 w-3.5" />
                          Send RBAC Invite
                        </button>
                      </form>

                      <a
                        href="/api/org?export=1"
                        target="_blank"
                        rel="noreferrer"
                        className={`inline-flex items-center gap-1.5 rounded-[4px] border px-3 py-1.5 text-xs font-semibold ${theme.cardBg} ${theme.borderColor}`}
                      >
                        <Download className="h-3.5 w-3.5" />
                        Export Full Scoped Organisation Data (JSON)
                      </a>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
