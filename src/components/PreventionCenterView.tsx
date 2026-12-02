"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BookMarked,
  CheckCircle2,
  Eye,
  FileSearch,
  GitMerge,
  Globe2,
  Languages,
  Lock,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingDown,
  UserCheck,
  Wrench,
} from "lucide-react";
import { openEvidenceInspector } from "@/components/platform/AscensionPlatformDock";
import type {
  DeploymentModeSpec,
  DualLanguageDraftResult,
  OrgSopDocument,
  RootCauseClassificationResult,
  RootCauseClusterRecord,
  SopCitationResult,
} from "@/lib/agent/preventionEngine";
import type { DeploymentMode, QueueTicket } from "@/lib/agent/types.ts";
import type { UxLayer } from "@/lib/platform/types";

interface PreventionSummary {
  totalClusters: number;
  openOrMitigating: number;
  mitigatedUnverified: number;
  verifiedResolved: number;
  totalLinkedTickets: number;
  estimatedWeeklySavingsInr: number;
  sopDocumentCount: number;
}

interface PreventionApiResponse {
  orgId: string;
  orgName: string;
  role: string;
  deploymentMode: DeploymentMode;
  deploymentModeSpec: DeploymentModeSpec;
  allDeploymentModes: DeploymentModeSpec[];
  clusters: RootCauseClusterRecord[];
  summary: PreventionSummary;
  sopDocuments: OrgSopDocument[];
  sopSearchResults: SopCitationResult[];
}

interface PreventionCenterViewProps {
  tickets: QueueTicket[];
  uxLayer: UxLayer;
  onDeploymentModeChange?: (mode: DeploymentMode) => void;
}

type PreventionTab = "clusters" | "sops" | "multilingual";

const MODE_VISUALS: Record<
  DeploymentMode,
  {
    border: string;
    activeBg: string;
    badgeCls: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  observation: {
    border: "border-cyan-500/35",
    activeBg: "bg-cyan-500/12 shadow-[0_0_24px_-8px_rgba(6,182,212,0.55)]",
    badgeCls: "border-cyan-500/35 bg-cyan-500/15 text-cyan-300",
    icon: Eye,
  },
  recommendation: {
    border: "border-sky-500/35",
    activeBg: "bg-sky-500/12 shadow-[0_0_24px_-8px_rgba(14,165,233,0.55)]",
    badgeCls: "border-sky-500/35 bg-sky-500/15 text-sky-300",
    icon: FileSearch,
  },
  human_approved: {
    border: "border-amber-500/40",
    activeBg: "bg-amber-500/12 shadow-[0_0_24px_-8px_rgba(245,158,11,0.55)]",
    badgeCls: "border-amber-500/40 bg-amber-500/15 text-amber-300",
    icon: Lock,
  },
  authorised_low_risk: {
    border: "border-emerald-500/40",
    activeBg: "bg-emerald-500/12 shadow-[0_0_24px_-8px_rgba(16,185,129,0.55)]",
    badgeCls: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
    icon: ShieldCheck,
  },
};

const MULTILINGUAL_SAMPLES = [
  {
    label: "Hinglish · UPI Double Debit + PII",
    orderId: "ORD-98421",
    amount: 4200,
    currency: "INR",
    message:
      "Namaste team, mera paisa do baar kat gaya ORD-98421 par UPI 504 timeout ke baad! Refund kab aayega kripya jaldi madad karo. Mera phone 9876543210 aur Aadhaar 4829 6104 9382 hai.",
  },
  {
    label: "Hindi (Devanagari) · Courier Hub Stall",
    orderId: "ORD-77109",
    amount: 2850,
    currency: "INR",
    message:
      "नमस्ते, मेरा ऑर्डर ORD-77109 तीन दिन से कूरियर हब पर अटका हुआ है और ट्रैकिंग अपडेट नहीं हो रही। कृपया सही स्थिति बताएं।",
  },
  {
    label: "Spanish · Cobro Duplicado",
    orderId: "ORD-ES-402",
    amount: 85,
    currency: "USD",
    message:
      "Hola equipo, tuve un cobro duplicado en mi pedido ORD-ES-402 con mi tarjeta después de un error 504. Por favor necesito ayuda con el reembolso.",
  },
  {
    label: "English · Auth 502 Outage",
    orderId: "ORD-ENT-905",
    amount: 3500,
    currency: "INR",
    message:
      "Our team cannot log in due to SSO HTTP 502 Bad Gateway outage across checkout API edges. Requesting root-cause escalation.",
  },
];

const SAMPLE_BURST_TICKETS = [
  {
    ticketId: "SYS-HUB-301",
    title: "Shipment stalled at Bhiwandi sorting hub > 52h",
    orderId: "ORD-LOG-301",
    channel: "zendesk",
    amount: 2100,
    currency: "INR",
    trackingStatus: "COURIER_HUB_STALL",
    message: "Tracking for ORD-LOG-301 has been stuck at sorting hub for 52 hours with NDR loop.",
  },
  {
    ticketId: "SYS-HUB-302",
    title: "Delivery nahi aayi — courier hub pe atka hai",
    orderId: "ORD-LOG-302",
    channel: "intercom",
    amount: 1650,
    currency: "INR",
    trackingStatus: "HUB_STALLED",
    message: "Mera order ORD-LOG-302 courier hub pe atka hua hai, tracking nahi badal rahi.",
  },
  {
    ticketId: "SYS-PRO-401",
    title: "Promo code SAVE20 discount not applied on capture",
    orderId: "ORD-PRO-401",
    channel: "email",
    amount: 1200,
    currency: "INR",
    errorCode: "PROMO_ENGINE_MISMATCH",
    message: "Coupon SAVE20 showed discount at checkout but full price was charged on ORD-PRO-401.",
  },
  {
    ticketId: "SYS-AUTH-501",
    title: "Enterprise SSO login failing with 502 Bad Gateway",
    orderId: "ORD-AUTH-501",
    channel: "pagerduty",
    amount: 9500,
    currency: "INR",
    errorCode: "AUTH_502",
    message: "Multiple enterprise users cannot sign in — OAuth/SSO 502 Bad Gateway errors spiking.",
  },
];

function statusPillClasses(status: RootCauseClusterRecord["status"]): string {
  switch (status) {
    case "VERIFIED_RESOLVED":
      return "border-emerald-500/40 bg-emerald-500/15 text-emerald-300";
    case "MITIGATED_UNVERIFIED":
      return "border-cyan-500/40 bg-cyan-500/15 text-cyan-300";
    case "MITIGATING":
      return "border-amber-500/40 bg-amber-500/15 text-amber-300";
    default:
      return "border-rose-500/40 bg-rose-500/15 text-rose-300";
  }
}

function formatInrCompact(amount: number): string {
  if (amount >= 100000) return `₹${(amount / 100000).toFixed(2)}L`;
  if (amount >= 1000) return `₹${(amount / 1000).toFixed(1)}k`;
  return `₹${Math.round(amount).toLocaleString("en-IN")}`;
}

function truncateLabel(text: string, maxLen: number): string {
  return text.length > maxLen ? `${text.slice(0, maxLen - 1).trim()}…` : text;
}

function SystemicRecurrenceChart({
  clusters,
  onInspectEvidence,
}: {
  clusters: RootCauseClusterRecord[];
  onInspectEvidence: (query: string) => void;
}) {
  if (clusters.length === 0) return null;

  const observedMax = Math.max(
    10,
    ...clusters.flatMap((c) => [
      c.preMitigationRecurrencePct,
      c.postMitigationRecurrencePct ?? 0,
    ])
  );
  const scaleMax = Math.min(100, Math.max(20, Math.ceil(observedMax / 10) * 10));
  const totalExposure = clusters.reduce(
    (sum, c) => sum + (c.recommendation.estimatedWeeklySavingsInr || 0),
    0
  );
  const maxExposure = Math.max(
    1,
    ...clusters.map((c) => c.recommendation.estimatedWeeklySavingsInr || 0)
  );
  const verifiedClusters = clusters.filter(
    (c) => c.postMitigationRecurrencePct !== null
  );
  const avgDropPp =
    verifiedClusters.length > 0
      ? verifiedClusters.reduce(
          (sum, c) =>
            sum + (c.preMitigationRecurrencePct - (c.postMitigationRecurrencePct ?? 0)),
          0
        ) / verifiedClusters.length
      : null;

  const viewW = 760;
  const headerH = 28;
  const rowH = 54;
  const footerPad = 10;
  const viewH = headerH + clusters.length * rowH + footerPad;

  const labelEndX = 190;
  const chartX = 204;
  const barAxisW = 286;
  const exposureX = 596;
  const exposureW = 152;
  const ticks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="tactical-card rounded-xl p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800/80 pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <TrendingDown className="h-3.5 w-3.5 text-emerald-400" />
            <h3 className="font-display text-xs font-bold uppercase tracking-wider text-slate-100 sm:text-sm">
              Systemic Incident Recurrence &amp; Exposure
            </h3>
            <span className="rounded border border-emerald-500/25 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-emerald-300">
              {avgDropPp !== null
                ? `AVG DROP -${avgDropPp.toFixed(1)}pp`
                : `${clusters.length} CLUSTER${clusters.length > 1 ? "S" : ""} · TARGET 0%`}
            </span>
          </div>
          <p className="mt-0.5 font-mono text-[10px] text-slate-400">
            Pre-Fix vs Post-Fix recurrence rate (%) and weekly preventable exposure per root-cause cluster
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 font-mono text-[10px] text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm bg-[#F59E0B]" />
            Pre-Fix %
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm bg-[#10B981]" />
            Post-Fix %
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm bg-[#06B6D4]" />
            Weekly Exposure
          </span>
        </div>
      </div>

      <div className="mt-3 overflow-x-auto rounded-lg border border-slate-800/85 bg-[#070C10] p-2.5">
        <svg
          viewBox={`0 0 ${viewW} ${viewH}`}
          className="min-w-[600px] w-full h-auto"
          role="img"
          aria-label="Systemic incident recurrence Pre-Fix vs Post-Fix comparison and weekly INR exposure"
        >
          <defs>
            <linearGradient id="opsRecPreGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#D97706" />
              <stop offset="100%" stopColor="#F59E0B" />
            </linearGradient>
            <linearGradient id="opsRecPostGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#059669" />
              <stop offset="100%" stopColor="#10B981" />
            </linearGradient>
            <linearGradient id="opsRecRegressGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#E11D48" />
              <stop offset="100%" stopColor="#F43F5E" />
            </linearGradient>
            <linearGradient id="opsRecExposureGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#0891B2" />
              <stop offset="100%" stopColor="#22D3EE" />
            </linearGradient>
          </defs>

          {/* Column Headers */}
          <text
            x={8}
            y={15}
            fill="#64748B"
            fontSize="9"
            fontFamily="JetBrains Mono, monospace"
            fontWeight="600"
          >
            ROOT-CAUSE CLUSTER
          </text>
          <text
            x={exposureX + exposureW}
            y={15}
            textAnchor="end"
            fill="#64748B"
            fontSize="9"
            fontFamily="JetBrains Mono, monospace"
            fontWeight="600"
          >
            WEEKLY EXPOSURE
          </text>

          {/* Vertical Gridlines + Scale Ticks */}
          {ticks.map((t) => {
            const x = chartX + t * barAxisW;
            const pctVal = Math.round(t * scaleMax);
            return (
              <g key={t}>
                <line
                  x1={x}
                  y1={headerH - 4}
                  x2={x}
                  y2={viewH - footerPad + 2}
                  stroke={t === 0 ? "rgba(148,163,184,0.32)" : "rgba(51,65,85,0.55)"}
                  strokeDasharray={t === 0 ? undefined : "3 3"}
                  strokeWidth="1"
                />
                <text
                  x={x}
                  y={15}
                  textAnchor={t === 0 ? "start" : t === 1 ? "end" : "middle"}
                  fill="#64748B"
                  fontSize="9"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {pctVal}%
                </text>
              </g>
            );
          })}

          {/* Cluster Rows */}
          {clusters.map((cluster, idx) => {
            const y0 = headerH + idx * rowH;
            const prePct = Math.max(0, cluster.preMitigationRecurrencePct);
            const postPct = cluster.postMitigationRecurrencePct;
            const preBarW = Math.min(
              barAxisW,
              Math.max(prePct > 0 ? 6 : 2, (prePct / scaleMax) * barAxisW)
            );
            const postBarW =
              postPct !== null
                ? Math.min(
                    barAxisW,
                    Math.max(postPct > 0 ? 6 : 8, (postPct / scaleMax) * barAxisW)
                  )
                : 0;
            const exposure = cluster.recommendation.estimatedWeeklySavingsInr || 0;
            const exposureFillW = Math.max(
              10,
              (exposure / maxExposure) * exposureW
            );
            const isVerified = cluster.status === "VERIFIED_RESOLVED";
            const isImproved =
              postPct !== null && postPct <= prePct;
            const sevFill =
              cluster.severity === "P0"
                ? "#F43F5E"
                : cluster.severity === "P1"
                  ? "#F59E0B"
                  : "#94A3B8";
            const inspectQuery = cluster.evidenceRefs[0] ?? cluster.signature;

            return (
              <g
                key={cluster.id}
                role="button"
                tabIndex={0}
                onClick={() => onInspectEvidence(inspectQuery)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onInspectEvidence(inspectQuery);
                  }
                }}
                className="cursor-pointer group"
              >
                <title>{`Click to inspect evidence for ${cluster.title} (${inspectQuery})`}</title>

                {/* Row separator & hover plate */}
                <rect
                  x={2}
                  y={y0 + 2}
                  width={viewW - 4}
                  height={rowH - 4}
                  rx={6}
                  fill="rgba(16, 24, 32, 0.35)"
                  stroke="rgba(30, 41, 59, 0.65)"
                  strokeWidth="1"
                  className="transition group-hover:fill-[rgba(16,185,129,0.08)] group-hover:stroke-[rgba(16,185,129,0.35)]"
                />

                {/* Severity dot + Cluster Title + Ticket count */}
                <circle cx={14} cy={y0 + 20} r={3.5} fill={sevFill} />
                <text
                  x={24}
                  y={y0 + 23}
                  fill="#F1F5F9"
                  fontSize="10.5"
                  fontWeight="600"
                  fontFamily="Inter, system-ui, sans-serif"
                >
                  {truncateLabel(cluster.title, 24)}
                </text>
                <text
                  x={24}
                  y={y0 + 38}
                  fill="#64748B"
                  fontSize="9"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {cluster.severity} · {cluster.totalTicketCount} tkts ·{" "}
                  {cluster.status.replace(/_/g, " ")}
                </text>

                {/* Divider between label and chart */}
                <line
                  x1={labelEndX + 4}
                  y1={y0 + 10}
                  x2={labelEndX + 4}
                  y2={y0 + rowH - 10}
                  stroke="rgba(30,41,59,0.75)"
                  strokeWidth="1"
                />

                {/* Pre-Fix Recurrence Bar (Amber) */}
                <rect
                  x={chartX}
                  y={y0 + 11}
                  width={barAxisW}
                  height={11}
                  rx={3}
                  fill="rgba(15,23,42,0.7)"
                />
                <rect
                  x={chartX}
                  y={y0 + 11}
                  width={preBarW}
                  height={11}
                  rx={3}
                  fill="url(#opsRecPreGrad)"
                />
                <text
                  x={chartX + preBarW + 6}
                  y={y0 + 20}
                  fill="#FBBF24"
                  fontSize="9.5"
                  fontWeight="600"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {prePct.toFixed(1)}% pre
                </text>

                {/* Post-Fix Recurrence Bar (Emerald / Verified / Pending Track) */}
                {postPct !== null ? (
                  <>
                    <rect
                      x={chartX}
                      y={y0 + 28}
                      width={barAxisW}
                      height={11}
                      rx={3}
                      fill="rgba(15,23,42,0.7)"
                    />
                    <rect
                      x={chartX}
                      y={y0 + 28}
                      width={postBarW}
                      height={11}
                      rx={3}
                      fill={
                        isImproved
                          ? "url(#opsRecPostGrad)"
                          : "url(#opsRecRegressGrad)"
                      }
                    />
                    <text
                      x={chartX + postBarW + 6}
                      y={y0 + 37}
                      fill={isImproved ? "#34D399" : "#FB7185"}
                      fontSize="9.5"
                      fontWeight="600"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {postPct.toFixed(1)}% post
                      {isVerified ? " ✓" : ""}
                    </text>
                  </>
                ) : (
                  <>
                    <rect
                      x={chartX}
                      y={y0 + 28}
                      width={Math.min(barAxisW, Math.max(42, preBarW))}
                      height={11}
                      rx={3}
                      fill="rgba(15,23,42,0.45)"
                      stroke="rgba(148,163,184,0.32)"
                      strokeDasharray="3 3"
                      strokeWidth="1"
                    />
                    <text
                      x={chartX + Math.min(barAxisW, Math.max(42, preBarW)) + 6}
                      y={y0 + 37}
                      fill="#94A3B8"
                      fontSize="9"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      pending · 0%
                    </text>
                  </>
                )}

                {/* Right Column: Weekly Exposure Amount & Mini Bar */}
                <text
                  x={exposureX + exposureW}
                  y={y0 + 22}
                  textAnchor="end"
                  fill={isVerified ? "#34D399" : "#67E8F9"}
                  fontSize="11"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {formatInrCompact(exposure)}/wk
                </text>
                <rect
                  x={exposureX}
                  y={y0 + 30}
                  width={exposureW}
                  height={7}
                  rx={3.5}
                  fill="rgba(30,41,59,0.85)"
                />
                <rect
                  x={exposureX}
                  y={y0 + 30}
                  width={exposureFillW}
                  height={7}
                  rx={3.5}
                  fill={
                    isVerified
                      ? "url(#opsRecPostGrad)"
                      : "url(#opsRecExposureGrad)"
                  }
                />
              </g>
            );
          })}
        </svg>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <Activity className="h-3 w-3 text-emerald-400" />
          Preventable Weekly Exposure:{" "}
          <strong className="text-cyan-300">
            ₹{totalExposure.toLocaleString("en-IN")}/wk
          </strong>
          <span className="text-slate-600">·</span>
          Verified:{" "}
          <strong className="text-emerald-400">
            {verifiedClusters.length}/{clusters.length}
          </strong>
        </span>
        <span className="text-slate-500">
          Click any cluster bar to open Evidence Inspector
        </span>
      </div>
    </div>
  );
}

export function PreventionCenterView({
  tickets,
  uxLayer,
  onDeploymentModeChange,
}: PreventionCenterViewProps) {
  const [data, setData] = useState<PreventionApiResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<PreventionTab>("clusters");
  const [banner, setBanner] = useState<{ text: string; tone: "ok" | "err" } | null>(null);

  // Cluster owner / recurrence inputs keyed by clusterId
  const [ownerDrafts, setOwnerDrafts] = useState<Record<string, string>>({});
  const [postFixCounts, setPostFixCounts] = useState<Record<string, string>>({});
  const [verifyNotes, setVerifyNotes] = useState<Record<string, string>>({});

  // SOP search & editor state
  const [sopQuery, setSopQuery] = useState("");
  const [sopMatches, setSopMatches] = useState<SopCitationResult[]>([]);
  const [sopCode, setSopCode] = useState("");
  const [sopTitle, setSopTitle] = useState("");
  const [sopCategory, setSopCategory] = useState<OrgSopDocument["category"]>("payments");
  const [sopCapInr, setSopCapInr] = useState("");
  const [sopSectionId, setSopSectionId] = useState("1.1");
  const [sopSectionHeading, setSopSectionHeading] = useState("");
  const [sopSectionBody, setSopSectionBody] = useState("");
  const [sopSectionTags, setSopSectionTags] = useState("");
  const [sopMandatory, setSopMandatory] = useState(true);

  // Multilingual tester state
  const [mlMessage, setMlMessage] = useState(MULTILINGUAL_SAMPLES[0].message);
  const [mlOrderId, setMlOrderId] = useState(MULTILINGUAL_SAMPLES[0].orderId);
  const [mlAmount, setMlAmount] = useState(String(MULTILINGUAL_SAMPLES[0].amount));
  const [mlCurrency, setMlCurrency] = useState(MULTILINGUAL_SAMPLES[0].currency);
  const [mlExternalConfirmed, setMlExternalConfirmed] = useState(false);
  const [mlResult, setMlResult] = useState<{
    classification: RootCauseClassificationResult;
    dualDraft: DualLanguageDraftResult;
  } | null>(null);

  const flash = useCallback((text: string, tone: "ok" | "err" = "ok") => {
    setBanner({ text, tone });
    window.setTimeout(() => {
      setBanner((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const fetchPreventionState = useCallback(async () => {
    try {
      const res = await fetch("/api/prevention", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as PreventionApiResponse;
      setData(json);
      onDeploymentModeChange?.(json.deploymentMode);
    } catch (err) {
      flash(
        err instanceof Error ? err.message : "Failed to load Prevention Center state",
        "err"
      );
    } finally {
      setLoading(false);
    }
  }, [flash, onDeploymentModeChange]);

  useEffect(() => {
    void fetchPreventionState();
  }, [fetchPreventionState]);

  const handleModeChange = async (mode: DeploymentMode) => {
    setBusyAction(`mode:${mode}`);
    try {
      const res = await fetch("/api/prevention", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set_deployment_mode",
          deploymentMode: mode,
          reason: `Switched via SRE Prevention Center (${uxLayer} layer)`,
        }),
      });
      const json = (await res.json()) as { deploymentMode?: DeploymentMode; error?: string };
      if (!res.ok) throw new Error(json.error || "Mode switch failed");
      await fetchPreventionState();
      flash(`Active deployment mode persisted server-side -> ${mode.toUpperCase()}`);
    } catch (err) {
      flash(err instanceof Error ? err.message : "Failed to update deployment mode", "err");
    } finally {
      setBusyAction(null);
    }
  };

  const handleClusterTickets = async (useSampleBurst: boolean) => {
    setBusyAction(useSampleBurst ? "cluster_burst" : "cluster_inbox");
    try {
      const payloadTickets = useSampleBurst
        ? SAMPLE_BURST_TICKETS
        : tickets.map((t) => ({
            ticketId: t.id,
            title: t.input.title,
            message: t.input.message,
            orderId: t.input.orderId,
            channel: t.input.channel,
            amount: t.session?.entities.requestedAmount ?? undefined,
            currency: t.session?.entities.currency ?? undefined,
            errorCode: t.session?.entities.errorCode ?? undefined,
          }));

      const res = await fetch("/api/prevention", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ingest_tickets",
          tickets: payloadTickets,
        }),
      });
      const json = (await res.json()) as {
        newlyLinkedCount?: number;
        deduplicatedCount?: number;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Clustering failed");
      await fetchPreventionState();
      flash(
        `Cluster analysis complete: ${json.newlyLinkedCount ?? 0} newly linked, ${json.deduplicatedCount ?? 0} deduplicated (idempotent).`
      );
    } catch (err) {
      flash(err instanceof Error ? err.message : "Cluster analysis failed", "err");
    } finally {
      setBusyAction(null);
    }
  };

  const handleAssignOwner = async (clusterId: string) => {
    const owner = (ownerDrafts[clusterId] || "").trim();
    if (!owner) {
      flash("Enter an owner name before assigning.", "err");
      return;
    }
    setBusyAction(`owner:${clusterId}`);
    try {
      const res = await fetch("/api/prevention", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "assign_owner",
          clusterId,
          owner,
          ownerRole: "SRE / Engineering Owner",
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Owner assignment failed");
      setOwnerDrafts((prev) => ({ ...prev, [clusterId]: "" }));
      await fetchPreventionState();
      flash(`Assigned prevention owner "${owner}" to cluster ${clusterId}.`);
    } catch (err) {
      flash(err instanceof Error ? err.message : "Failed to assign owner", "err");
    } finally {
      setBusyAction(null);
    }
  };

  const handleMarkMitigated = async (clusterId: string) => {
    setBusyAction(`mitigate:${clusterId}`);
    try {
      const res = await fetch("/api/prevention", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "mark_mitigated",
          clusterId,
          mitigationNote:
            "Engineering fix rolled out — pending post-fix recurrence verification window.",
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Failed to mark mitigated");
      await fetchPreventionState();
      flash(
        "Marked MITIGATED_UNVERIFIED — run post-fix recurrence check before closing as verified."
      );
    } catch (err) {
      flash(err instanceof Error ? err.message : "Failed to update mitigation", "err");
    } finally {
      setBusyAction(null);
    }
  };

  const handleVerifyRecurrence = async (clusterId: string) => {
    const rawCount = postFixCounts[clusterId] ?? "0";
    const postFixTicketCount = Number(rawCount);
    if (!Number.isFinite(postFixTicketCount) || postFixTicketCount < 0) {
      flash("Provide a valid non-negative post-fix ticket count.", "err");
      return;
    }
    setBusyAction(`verify:${clusterId}`);
    try {
      const res = await fetch("/api/prevention", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "verify_recurrence",
          clusterId,
          postFixTicketCount,
          observationWindowHours: 48,
          verificationNote: verifyNotes[clusterId] || undefined,
        }),
      });
      const json = (await res.json()) as {
        verifiedResolved?: boolean;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Recurrence verification failed");
      await fetchPreventionState();
      flash(
        json.verifiedResolved
          ? "Verified 0 post-fix recurrence — cluster promoted to VERIFIED_RESOLVED with evidence record."
          : `Observed ${postFixTicketCount} recurring ticket(s) — cluster remains MITIGATED_UNVERIFIED.`
      );
    } catch (err) {
      flash(err instanceof Error ? err.message : "Verification failed", "err");
    } finally {
      setBusyAction(null);
    }
  };

  const handleSearchSops = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setBusyAction("search_sop");
    try {
      const res = await fetch("/api/prevention", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "search_sop", query: sopQuery, limit: 6 }),
      });
      const json = (await res.json()) as { results?: SopCitationResult[]; error?: string };
      if (!res.ok) throw new Error(json.error || "SOP search failed");
      setSopMatches(json.results ?? []);
    } catch (err) {
      flash(err instanceof Error ? err.message : "SOP search failed", "err");
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveSop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sopCode.trim() || !sopTitle.trim() || !sopSectionBody.trim()) {
      flash("SOP code, title, and section policy text are required.", "err");
      return;
    }
    setBusyAction("save_sop");
    try {
      const res = await fetch("/api/prevention", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "upsert_sop",
          code: sopCode,
          title: sopTitle,
          category: sopCategory,
          strictCapInr: sopCapInr ? Number(sopCapInr) : undefined,
          sections: [
            {
              sectionId: sopSectionId.trim() || "1.1",
              heading: sopSectionHeading.trim() || sopTitle.trim(),
              body: sopSectionBody.trim(),
              tags: sopSectionTags
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
              mandatoryGuardrail: sopMandatory,
            },
          ],
        }),
      });
      const json = (await res.json()) as { document?: OrgSopDocument; error?: string };
      if (!res.ok) throw new Error(json.error || "Failed to save SOP");
      setSopCode("");
      setSopTitle("");
      setSopCapInr("");
      setSopSectionHeading("");
      setSopSectionBody("");
      setSopSectionTags("");
      await fetchPreventionState();
      flash(
        `Saved ${json.document?.code} v${json.document?.version} with section-level provenance.`
      );
    } catch (err) {
      flash(err instanceof Error ? err.message : "Failed to save SOP", "err");
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteSop = async (docId: string) => {
    setBusyAction(`del_sop:${docId}`);
    try {
      const res = await fetch("/api/prevention", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete_sop", docId }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Delete failed");
      await fetchPreventionState();
      flash(`Removed SOP document ${docId}.`);
    } catch (err) {
      flash(err instanceof Error ? err.message : "Delete failed", "err");
    } finally {
      setBusyAction(null);
    }
  };

  const handleAnalyzeMultilingual = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!mlMessage.trim()) return;
    setBusyAction("multilingual");
    try {
      const res = await fetch("/api/prevention", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "analyze_multilingual",
          message: mlMessage,
          orderId: mlOrderId || undefined,
          amount: Number(mlAmount) || undefined,
          currency: mlCurrency,
          externalResolutionVerified: mlExternalConfirmed,
        }),
      });
      const json = (await res.json()) as {
        classification?: RootCauseClassificationResult;
        dualDraft?: DualLanguageDraftResult;
        error?: string;
      };
      if (!res.ok || !json.classification || !json.dualDraft) {
        throw new Error(json.error || "Multilingual analysis failed");
      }
      setMlResult({
        classification: json.classification,
        dualDraft: json.dualDraft,
      });
    } catch (err) {
      flash(err instanceof Error ? err.message : "Multilingual analysis failed", "err");
    } finally {
      setBusyAction(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="mx-auto max-w-6xl p-6 font-mono text-xs text-slate-400">
        Loading Prevention Center, Deployment Modes &amp; Org SOP Knowledge Base...
      </div>
    );
  }

  const activeMode = data?.deploymentMode ?? "human_approved";

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 pb-24 sm:p-6 sm:pb-24">
      {/* Header Strip */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
              <GitMerge className="h-3 w-3" />
              Project Ascension · Systemic Ops
            </span>
            {data && (
              <span className="rounded border border-slate-800 bg-[#0B1116] px-2 py-0.5 font-mono text-[10px] text-slate-400">
                Org: {data.orgName} · Role: {data.role.toUpperCase()}
              </span>
            )}
          </div>
          <h1 className="mt-2 font-display text-xl font-bold tracking-tight text-slate-100 sm:text-2xl">
            Systemic Prevention, Deployment Modes &amp; SOP Grounding
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Enforce server-persisted safe deployment posture, eliminate recurring incident clusters
            with verified post-fix recurrence checks, manage versioned SOP guardrails, and test
            multilingual intake drafts.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void fetchPreventionState()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#0B1116] px-3 py-1.5 font-mono text-[11px] text-slate-300 transition hover:border-emerald-500/40 hover:text-emerald-300"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Sync State
        </button>
      </div>

      {banner && (
        <div
          className={`flex items-center justify-between rounded-lg border px-3.5 py-2.5 text-xs ${
            banner.tone === "ok"
              ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-200"
              : "border-rose-500/40 bg-rose-500/15 text-rose-200"
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="font-mono text-[10px] underline opacity-80"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* KPI Overview Strip */}
      {data && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <div className="tactical-card rounded-xl p-3.5">
            <div className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
              Active Deployment Mode
            </div>
            <div className="mt-1.5 font-display text-sm font-bold text-amber-300">
              {data.deploymentModeSpec.label}
            </div>
            <div className="mt-0.5 font-mono text-[10px] text-slate-400">
              {data.deploymentModeSpec.badge}
            </div>
          </div>

          <div className="tactical-card rounded-xl p-3.5">
            <div className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
              Root-Cause Clusters
            </div>
            <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-100">
              {data.summary.totalClusters}
            </div>
            <div className="font-mono text-[10px] text-slate-400">
              {data.summary.openOrMitigating} active · {data.summary.verifiedResolved} verified
            </div>
          </div>

          <div className="tactical-card rounded-xl p-3.5">
            <div className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
              Clustered Tickets
            </div>
            <div className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-400">
              {data.summary.totalLinkedTickets}
            </div>
            <div className="font-mono text-[10px] text-slate-400">
              Deduplicated by fingerprint
            </div>
          </div>

          <div className="tactical-card rounded-xl p-3.5">
            <div className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
              Est. Weekly Exposure
            </div>
            <div className="mt-1 font-mono text-xl font-bold tabular-nums text-cyan-300">
              ₹{data.summary.estimatedWeeklySavingsInr.toLocaleString("en-IN")}
            </div>
            <div className="font-mono text-[10px] text-slate-400">
              Preventable repeat load
            </div>
          </div>

          <div className="tactical-card rounded-xl p-3.5">
            <div className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
              Org SOP Policies
            </div>
            <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-100">
              {data.summary.sopDocumentCount}
            </div>
            <div className="font-mono text-[10px] text-slate-400">
              Section-level provenance
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          SECTION A: 4-MODE SAFE DEPLOYMENT SWITCHER (SERVER-PERSISTED)
         ===================================================================== */}
      {data && (
        <section className="tactical-card rounded-xl p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
            <div>
              <h2 className="font-display text-sm font-bold text-slate-100">
                4-Mode Safe Deployment Posture
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Enforced server-side on every <code className="text-emerald-400">/api/triage</code>{" "}
                call. Partner or Admin role required to switch. External resolution is never claimed
                without verified confirmation.
              </p>
            </div>
            <span className="rounded-md border border-emerald-500/25 bg-[#070C10] px-2.5 py-1 font-mono text-[10px] text-emerald-400">
              ACTIVE: {activeMode.toUpperCase()}
            </span>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            {data.allDeploymentModes.map((spec) => {
              const vis = MODE_VISUALS[spec.mode];
              const Icon = vis.icon;
              const isSelected = activeMode === spec.mode;
              const isSaving = busyAction === `mode:${spec.mode}`;

              return (
                <button
                  key={spec.mode}
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => void handleModeChange(spec.mode)}
                  className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition ${
                    isSelected
                      ? `${vis.border} ${vis.activeBg}`
                      : "border-slate-800/90 bg-[#070C10] hover:border-slate-700 hover:bg-[#0E161E]"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[9.5px] font-semibold uppercase ${vis.badgeCls}`}
                      >
                        <Icon className="h-3 w-3" />
                        {spec.badge}
                      </span>
                      {isSelected && (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                      )}
                    </div>

                    <div className="mt-2.5 font-display text-sm font-bold text-slate-100">
                      {spec.label}
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                      {spec.summary}
                    </p>
                  </div>

                  {uxLayer !== "executive" && (
                    <div className="mt-3 space-y-1.5 border-t border-slate-800/80 pt-2.5 font-mono text-[10px]">
                      <div className="text-emerald-400">
                        ALLOWS: {spec.permittedActions[0]}
                      </div>
                      <div className="text-rose-400/90">
                        BLOCKS: {spec.blockedActions[0]}
                      </div>
                    </div>
                  )}

                  <div className="mt-3 flex items-center justify-between font-mono text-[10px]">
                    <span className={isSelected ? "font-semibold text-emerald-300" : "text-slate-500"}>
                      {isSaving ? "Persisting..." : isSelected ? "Active Policy" : "Click to Enforce"}
                    </span>
                    <span className="text-slate-600">{spec.mode}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Operational Sub-Navigation Tabs */}
      <div className="flex flex-wrap gap-2 rounded-xl border border-slate-800/90 bg-[#070C10] p-1.5">
        {(
          [
            {
              id: "clusters",
              label: "Root-Cause Clusters & Recurrence",
              icon: GitMerge,
              count: data?.clusters.length,
            },
            {
              id: "sops",
              label: "Org SOP & Policy Knowledge Base",
              icon: BookMarked,
              count: data?.sopDocuments.length,
            },
            {
              id: "multilingual",
              label: "Multilingual Intake & Dual-Language Drafts",
              icon: Languages,
            },
          ] as Array<{
            id: PreventionTab;
            label: string;
            icon: React.ComponentType<{ className?: string }>;
            count?: number;
          }>
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition ${
                active
                  ? "border border-emerald-500/35 bg-emerald-500/15 text-emerald-200"
                  : "border border-transparent text-slate-400 hover:bg-[#0B1116] hover:text-slate-200"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
              {typeof tab.count === "number" && (
                <span className="rounded bg-slate-800/90 px-1.5 py-0.5 font-mono text-[10px] tabular-nums">
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* =====================================================================
          SECTION B: SHARED ROOT-CAUSE CLUSTERS & RECURRENCE TRACKER
         ===================================================================== */}
      {activeTab === "clusters" && data && (
        <section className="space-y-4">
          <div className="tactical-card flex flex-wrap items-center justify-between gap-3 rounded-xl p-4">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-100">
                1-Click Systemic Root-Cause Clustering
              </h3>
              <p className="mt-0.5 text-xs text-slate-400">
                Correlates tickets across 5 systemic signatures (Gateway 504 Duplicate Debit,
                Courier Hub Stall, Promo Mismatch, Auth Outage, Prompt Injection Probe) with
                strict ticket-ID idempotency.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={Boolean(busyAction) || tickets.length === 0}
                onClick={() => void handleClusterTickets(false)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] px-3.5 py-2 text-xs font-semibold text-[#05080B] transition hover:bg-[#34D399] disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                {busyAction === "cluster_inbox"
                  ? "Clustering..."
                  : `Cluster Inbox Queue (${tickets.length})`}
              </button>
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => void handleClusterTickets(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/35 bg-cyan-500/10 px-3 py-2 text-xs font-semibold text-cyan-300 transition hover:bg-cyan-500/20 disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {busyAction === "cluster_burst" ? "Ingesting..." : "Ingest Systemic Burst (4)"}
              </button>
            </div>
          </div>

          {data.clusters.length > 0 && (
            <SystemicRecurrenceChart
              clusters={data.clusters}
              onInspectEvidence={openEvidenceInspector}
            />
          )}

          {data.clusters.length === 0 ? (
            <div className="tactical-card rounded-xl p-8 text-center text-xs text-slate-400">
              No shared root-cause clusters recorded in this organisation yet. Click{" "}
              <strong className="text-emerald-300">Cluster Inbox Queue</strong> to correlate live
              incidents.
            </div>
          ) : (
            <div className="space-y-3">
              {data.clusters.map((cluster) => (
                <div key={cluster.id} className="tactical-card rounded-xl p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded border border-slate-700 bg-[#070C10] px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-400">
                          {cluster.severity}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            openEvidenceInspector(
                              cluster.evidenceRefs[0] ?? cluster.signature
                            )
                          }
                          title={`Inspect root-cause evidence for ${cluster.signature}`}
                          className="inline-flex items-center gap-1 rounded border border-slate-700/90 bg-[#070C10] px-2 py-0.5 font-mono text-[10px] text-slate-300 transition hover:border-emerald-500/45 hover:bg-emerald-500/10 hover:text-emerald-200"
                        >
                          <FileSearch className="h-2.5 w-2.5 text-emerald-400/80" />
                          <span>{cluster.signature}</span>
                        </button>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${statusPillClasses(
                            cluster.status
                          )}`}
                        >
                          {cluster.status.replace(/_/g, " ")}
                        </span>
                      </div>
                      <h4 className="font-display text-base font-bold text-slate-100">
                        {cluster.title}
                      </h4>
                      <p className="text-xs text-slate-400">{cluster.summary}</p>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center font-mono text-[10px]">
                      <div className="rounded-lg border border-slate-800 bg-[#070C10] px-3 py-2">
                        <div className="text-slate-500">TICKETS</div>
                        <div className="mt-0.5 text-sm font-bold tabular-nums text-slate-100">
                          {cluster.totalTicketCount}
                        </div>
                      </div>
                      <div className="rounded-lg border border-slate-800 bg-[#070C10] px-3 py-2">
                        <div className="text-slate-500">PRE-FIX %</div>
                        <div className="mt-0.5 text-sm font-bold tabular-nums text-amber-300">
                          {cluster.preMitigationRecurrencePct}%
                        </div>
                      </div>
                      <div className="rounded-lg border border-slate-800 bg-[#070C10] px-3 py-2">
                        <div className="text-slate-500">POST-FIX %</div>
                        <div className="mt-0.5 text-sm font-bold tabular-nums text-emerald-400">
                          {cluster.postMitigationRecurrencePct !== null
                            ? `${cluster.postMitigationRecurrencePct}%`
                            : "—"}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Prevention Recommendation Block */}
                  <div className="mt-4 rounded-xl border border-emerald-500/20 bg-[#070C10] p-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                        <Wrench className="h-3.5 w-3.5" />
                        <span>Prevention Fix: {cluster.recommendation.title}</span>
                      </div>
                      <span className="font-mono text-[10px] text-cyan-300">
                        Est. ₹{cluster.recommendation.estimatedWeeklySavingsInr.toLocaleString("en-IN")}/wk saved
                      </span>
                    </div>
                    <p className="text-xs text-slate-300">
                      <strong className="text-slate-200">Engineering:</strong>{" "}
                      {cluster.recommendation.engineeringAction}
                    </p>
                    <p className="text-xs text-slate-400">
                      <strong className="text-slate-300">Support Deflection:</strong>{" "}
                      {cluster.recommendation.supportDeflectionAction}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-1 font-mono text-[10px]">
                      <span className="text-slate-500">
                        Owner:{" "}
                        <strong className="text-slate-200">
                          {cluster.recommendation.owner ?? "Unassigned"}
                        </strong>
                      </span>
                      {cluster.recommendation.sopCitations.map((cit) => (
                        <button
                          key={cit}
                          type="button"
                          onClick={() => openEvidenceInspector(cit)}
                          title={`Inspect SOP provenance for ${cit} in Evidence Inspector`}
                          className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-emerald-300 transition hover:border-emerald-400 hover:bg-emerald-500/20 hover:text-emerald-200"
                        >
                          <BookMarked className="h-2.5 w-2.5 shrink-0 opacity-80" />
                          <span>{cit}</span>
                        </button>
                      ))}
                      {cluster.evidenceRefs.map((evRef) => (
                        <button
                          key={evRef}
                          type="button"
                          onClick={() => openEvidenceInspector(evRef)}
                          title={`Inspect root-cause evidence ${evRef} in Evidence Inspector`}
                          className="inline-flex items-center gap-1 rounded border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 text-cyan-300 transition hover:border-cyan-400 hover:bg-cyan-500/20 hover:text-cyan-200"
                        >
                          <Eye className="h-2.5 w-2.5 shrink-0 opacity-80" />
                          <span>{evRef}</span>
                        </button>
                      ))}
                    </div>
                    {cluster.recommendation.verificationNote && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800 bg-[#0B1116] px-2.5 py-1.5 font-mono text-[10px] text-slate-300">
                        <span>Verification Log: {cluster.recommendation.verificationNote}</span>
                        <button
                          type="button"
                          onClick={() =>
                            openEvidenceInspector(
                              cluster.evidenceRefs[0] ?? cluster.signature
                            )
                          }
                          className="inline-flex shrink-0 items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[9.5px] font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
                        >
                          <FileSearch className="h-2.5 w-2.5" />
                          Inspect Proof
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Linked Tickets + Operator Sign-Off Workflow */}
                  {uxLayer !== "executive" && (
                    <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-3">
                      {/* 1. Assign Owner */}
                      <div className="rounded-lg border border-slate-800/90 bg-[#070C10] p-3 space-y-2">
                        <div className="font-mono text-[10px] uppercase text-slate-400">
                          1. Assign Prevention Owner
                        </div>
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={ownerDrafts[cluster.id] ?? ""}
                            onChange={(e) =>
                              setOwnerDrafts((prev) => ({
                                ...prev,
                                [cluster.id]: e.target.value,
                              }))
                            }
                            placeholder="e.g. Aarav (Payments SRE)"
                            className="w-full rounded-md border border-slate-800 bg-[#0B1116] px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500/50 focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={Boolean(busyAction)}
                            onClick={() => void handleAssignOwner(cluster.id)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                            Assign
                          </button>
                        </div>
                      </div>

                      {/* 2. Mark Fix Deployed */}
                      <div className="rounded-lg border border-slate-800/90 bg-[#070C10] p-3 flex flex-col justify-between gap-2">
                        <div className="font-mono text-[10px] uppercase text-slate-400">
                          2. Deploy Engineering Mitigation
                        </div>
                        <button
                          type="button"
                          disabled={Boolean(busyAction)}
                          onClick={() => void handleMarkMitigated(cluster.id)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-md border border-cyan-500/35 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/25"
                        >
                          <Wrench className="h-3.5 w-3.5" />
                          Mark Mitigated (Unverified)
                        </button>
                      </div>

                      {/* 3. Post-Fix Recurrence Verification */}
                      <div className="rounded-lg border border-slate-800/90 bg-[#070C10] p-3 space-y-2">
                        <div className="font-mono text-[10px] uppercase text-slate-400">
                          3. Post-Fix Recurrence Check (Partner+)
                        </div>
                        <div className="flex gap-1.5">
                          <input
                            type="number"
                            min={0}
                            value={postFixCounts[cluster.id] ?? "0"}
                            onChange={(e) =>
                              setPostFixCounts((prev) => ({
                                ...prev,
                                [cluster.id]: e.target.value,
                              }))
                            }
                            aria-label="Post-fix recurring tickets"
                            className="w-16 rounded-md border border-slate-800 bg-[#0B1116] px-2 py-1.5 font-mono text-xs text-slate-100 focus:border-emerald-500/50 focus:outline-none"
                          />
                          <input
                            type="text"
                            value={verifyNotes[cluster.id] ?? ""}
                            onChange={(e) =>
                              setVerifyNotes((prev) => ({
                                ...prev,
                                [cluster.id]: e.target.value,
                              }))
                            }
                            placeholder="48h window audit note"
                            className="w-full rounded-md border border-slate-800 bg-[#0B1116] px-2 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500/50 focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={Boolean(busyAction)}
                            onClick={() => void handleVerifyRecurrence(cluster.id)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[#10B981] px-2.5 py-1.5 text-xs font-semibold text-[#05080B] hover:bg-[#34D399]"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Verify
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {uxLayer === "advanced" && cluster.linkedTicketIds.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-800/80 pt-2.5 font-mono text-[10px] text-slate-500">
                      <span>Linked IDs:</span>
                      {cluster.linkedTicketIds.map((tid) => (
                        <button
                          key={tid}
                          type="button"
                          onClick={() => openEvidenceInspector(tid)}
                          title={`Inspect evidence linked to ${tid}`}
                          className="rounded border border-slate-800 bg-[#070C10] px-1.5 py-0.5 text-slate-300 transition hover:border-cyan-500/40 hover:text-cyan-200"
                        >
                          {tid}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* =====================================================================
          SECTION C: ORG SOP & POLICY KNOWLEDGE BASE EDITOR + CITATIONS
         ===================================================================== */}
      {activeTab === "sops" && data && (
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left: Provenance Retriever + SOP Catalog */}
          <div className="space-y-4 lg:col-span-7">
            <form
              onSubmit={(e) => void handleSearchSops(e)}
              className="tactical-card rounded-xl p-4 space-y-3"
            >
              <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                Section-Level Provenance Retriever
              </div>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-500" />
                  <input
                    type="text"
                    value={sopQuery}
                    onChange={(e) => setSopQuery(e.target.value)}
                    placeholder="Test SOP retrieval (e.g. 'courier hub stall refund' or 'duplicate UPI 504')..."
                    className="w-full rounded-lg border border-slate-800 bg-[#070C10] py-2 pl-8 pr-3 text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500/50 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-lg bg-[#10B981] px-3.5 py-2 text-xs font-semibold text-[#05080B] hover:bg-[#34D399]"
                >
                  Retrieve
                </button>
              </div>

              {sopMatches.length > 0 && (
                <div className="space-y-2 pt-1">
                  {sopMatches.map((m) => (
                    <div
                      key={`${m.docId}-${m.sectionId}`}
                      className="rounded-lg border border-emerald-500/25 bg-[#070C10] p-3 space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
                        <button
                          type="button"
                          onClick={() => openEvidenceInspector(m.citationTag)}
                          title={`Inspect provenance for ${m.citationTag}`}
                          className="inline-flex items-center gap-1 rounded border border-emerald-500/35 bg-emerald-500/10 px-1.5 py-0.5 font-bold text-emerald-300 transition hover:border-emerald-400 hover:bg-emerald-500/20 hover:text-emerald-200"
                        >
                          <FileSearch className="h-2.5 w-2.5" />
                          <span>{m.citationTag}</span>
                        </button>
                        <span className="text-slate-400">
                          score {(m.score * 100).toFixed(0)}%
                          {m.mandatoryGuardrail ? " · MANDATORY GUARDRAIL" : ""}
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-slate-100">{m.heading}</div>
                      <p className="text-[11px] leading-relaxed text-slate-400">{m.excerpt}</p>
                    </div>
                  ))}
                </div>
              )}
            </form>

            <div className="space-y-3">
              {data.sopDocuments.map((doc) => (
                <div key={doc.id} className="tactical-card rounded-xl p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEvidenceInspector(doc.code)}
                          title={`Inspect provenance for ${doc.code} in Evidence Inspector`}
                          className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300 transition hover:border-emerald-400 hover:bg-emerald-500/20 hover:text-emerald-200"
                        >
                          <BookMarked className="h-2.5 w-2.5" />
                          <span>
                            {doc.code} · v{doc.version}
                          </span>
                        </button>
                        <span className="rounded border border-slate-800 bg-[#070C10] px-2 py-0.5 font-mono text-[10px] uppercase text-slate-400">
                          {doc.category}
                        </span>
                        {doc.strictCapInr && (
                          <span className="rounded border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] text-amber-300">
                            Strict Cap: ₹{doc.strictCapInr.toLocaleString("en-IN")}
                          </span>
                        )}
                      </div>
                      <h4 className="mt-1.5 font-display text-sm font-bold text-slate-100">
                        {doc.title}
                      </h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteSop(doc.id)}
                      title="Delete SOP (Partner/Admin)"
                      className="rounded-md border border-slate-800 p-1.5 text-slate-500 transition hover:border-rose-500/40 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="space-y-2">
                    {doc.sections.map((sec) => (
                      <div
                        key={sec.sectionId}
                        className="rounded-lg border border-slate-800/80 bg-[#070C10] p-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              openEvidenceInspector(`${doc.code} §${sec.sectionId}`)
                            }
                            title={`Inspect provenance for ${doc.code} §${sec.sectionId}`}
                            className="inline-flex items-center gap-1 rounded px-1 py-0.5 font-mono text-[10px] font-semibold text-cyan-300 transition hover:bg-cyan-500/15 hover:text-cyan-200"
                          >
                            <FileSearch className="h-2.5 w-2.5 shrink-0 opacity-80" />
                            <span>
                              §{sec.sectionId} · {sec.heading}
                            </span>
                          </button>
                          {sec.mandatoryGuardrail && (
                            <span className="font-mono text-[9px] uppercase text-amber-400">
                              Strict Guardrail
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                          {sec.body}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Right: Add / Version-Bump Org SOP Form */}
          <div className="lg:col-span-5">
            <form
              onSubmit={(e) => void handleSaveSop(e)}
              className="tactical-card sticky top-4 rounded-xl p-4 space-y-3"
            >
              <div className="flex items-center gap-2 font-display text-sm font-bold text-slate-100">
                <Plus className="h-4 w-4 text-emerald-400" />
                Create or Update Org SOP Policy
              </div>
              <p className="text-[11px] text-slate-400">
                Using an existing SOP code increments its version cleanly. Optional strict INR caps
                automatically win conflicting policy precedence checks.
              </p>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={sopCode}
                  onChange={(e) => setSopCode(e.target.value)}
                  placeholder="Code (e.g. SOP-FIN-09)"
                  className="rounded-lg border border-slate-800 bg-[#070C10] px-3 py-2 font-mono text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500/50 focus:outline-none"
                />
                <select
                  value={sopCategory}
                  onChange={(e) =>
                    setSopCategory(e.target.value as OrgSopDocument["category"])
                  }
                  className="rounded-lg border border-slate-800 bg-[#070C10] px-3 py-2 text-xs text-slate-100 focus:border-emerald-500/50 focus:outline-none"
                >
                  <option value="payments">Payments</option>
                  <option value="logistics">Logistics</option>
                  <option value="promotions">Promotions</option>
                  <option value="security">Security</option>
                  <option value="auth">Auth / SSO</option>
                  <option value="general">General</option>
                </select>
              </div>

              <input
                type="text"
                value={sopTitle}
                onChange={(e) => setSopTitle(e.target.value)}
                placeholder="SOP Document Title"
                className="w-full rounded-lg border border-slate-800 bg-[#070C10] px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500/50 focus:outline-none"
              />

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={sopSectionId}
                  onChange={(e) => setSopSectionId(e.target.value)}
                  placeholder="Section ID (e.g. 1.1)"
                  className="rounded-lg border border-slate-800 bg-[#070C10] px-3 py-2 font-mono text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500/50 focus:outline-none"
                />
                <input
                  type="number"
                  min={0}
                  value={sopCapInr}
                  onChange={(e) => setSopCapInr(e.target.value)}
                  placeholder="Strict Cap INR (optional)"
                  className="rounded-lg border border-slate-800 bg-[#070C10] px-3 py-2 font-mono text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500/50 focus:outline-none"
                />
              </div>

              <input
                type="text"
                value={sopSectionHeading}
                onChange={(e) => setSopSectionHeading(e.target.value)}
                placeholder="Section Heading"
                className="w-full rounded-lg border border-slate-800 bg-[#070C10] px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500/50 focus:outline-none"
              />

              <textarea
                rows={4}
                value={sopSectionBody}
                onChange={(e) => setSopSectionBody(e.target.value)}
                placeholder="Authoritative SOP guardrail text cited verbatim during triage..."
                className="w-full rounded-lg border border-slate-800 bg-[#070C10] px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500/50 focus:outline-none"
              />

              <input
                type="text"
                value={sopSectionTags}
                onChange={(e) => setSopSectionTags(e.target.value)}
                placeholder="Tags (comma-separated: upi, refund, cap)"
                className="w-full rounded-lg border border-slate-800 bg-[#070C10] px-3 py-2 font-mono text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500/50 focus:outline-none"
              />

              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={sopMandatory}
                  onChange={(e) => setSopMandatory(e.target.checked)}
                />
                Mandatory Guardrail Section (elevated precedence &amp; citations)
              </label>

              <button
                type="submit"
                disabled={busyAction === "save_sop"}
                className="w-full rounded-lg bg-[#10B981] py-2 text-xs font-semibold text-[#05080B] transition hover:bg-[#34D399] disabled:opacity-50"
              >
                {busyAction === "save_sop" ? "Saving SOP..." : "Persist Org SOP Document"}
              </button>
            </form>
          </div>
        </section>
      )}

      {/* =====================================================================
          SECTION D: MULTILINGUAL INTAKE & DUAL-LANGUAGE DRAFT TESTER
         ===================================================================== */}
      {activeTab === "multilingual" && (
        <section className="space-y-4">
          <div className="tactical-card rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-2 font-display text-sm font-bold text-slate-100">
                  <Globe2 className="h-4 w-4 text-emerald-400" />
                  Multilingual Intake Detector &amp; Dual-Language Draft Workbench
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Detects English, Hindi (Devanagari), Hinglish, and Spanish complaints; strips PII,
                  cites org SOP sections, and applies the Honesty Guard so drafts never falsely
                  claim external resolution succeeded.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {MULTILINGUAL_SAMPLES.map((s) => (
                  <button
                    key={s.label}
                    type="button"
                    onClick={() => {
                      setMlMessage(s.message);
                      setMlOrderId(s.orderId);
                      setMlAmount(String(s.amount));
                      setMlCurrency(s.currency);
                    }}
                    className="rounded-md border border-slate-800 bg-[#070C10] px-2.5 py-1 font-mono text-[10px] text-slate-300 transition hover:border-emerald-500/40 hover:text-emerald-300"
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={(e) => void handleAnalyzeMultilingual(e)} className="space-y-3">
              <textarea
                rows={3}
                value={mlMessage}
                onChange={(e) => setMlMessage(e.target.value)}
                placeholder="Paste a customer message in English, Hindi, Hinglish, or Spanish..."
                className="w-full rounded-lg border border-slate-800 bg-[#070C10] p-3 text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500/50 focus:outline-none"
              />

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                <input
                  type="text"
                  value={mlOrderId}
                  onChange={(e) => setMlOrderId(e.target.value)}
                  placeholder="Order ID"
                  className="rounded-lg border border-slate-800 bg-[#070C10] px-3 py-2 font-mono text-xs text-slate-100"
                />
                <input
                  type="number"
                  value={mlAmount}
                  onChange={(e) => setMlAmount(e.target.value)}
                  placeholder="Amount"
                  className="rounded-lg border border-slate-800 bg-[#070C10] px-3 py-2 font-mono text-xs text-slate-100"
                />
                <select
                  value={mlCurrency}
                  onChange={(e) => setMlCurrency(e.target.value)}
                  className="rounded-lg border border-slate-800 bg-[#070C10] px-3 py-2 font-mono text-xs text-slate-100"
                >
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($)</option>
                </select>
                <button
                  type="submit"
                  disabled={busyAction === "multilingual"}
                  className="rounded-lg bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#05080B] hover:bg-[#34D399] disabled:opacity-50"
                >
                  {busyAction === "multilingual" ? "Analyzing..." : "Detect & Draft Replies"}
                </button>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-400">
                <input
                  type="checkbox"
                  checked={mlExternalConfirmed}
                  onChange={(e) => setMlExternalConfirmed(e.target.checked)}
                />
                Simulate Explicit External Provider Confirmation Receipt (only allowed to claim
                completion when checked AND in authorised_low_risk mode)
              </label>
            </form>
          </div>

          {mlResult && (
            <div className="space-y-4">
              {/* Telemetry Banner */}
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="tactical-card rounded-xl p-3">
                  <div className="font-mono text-[10px] uppercase text-slate-500">
                    Detected Language
                  </div>
                  <div className="mt-1 font-display text-sm font-bold text-emerald-300">
                    {mlResult.dualDraft.detected.label}
                  </div>
                  <div className="font-mono text-[10px] text-slate-400">
                    Code: {mlResult.dualDraft.detected.language} ·{" "}
                    {Math.round(mlResult.dualDraft.detected.confidence * 100)}% conf
                  </div>
                </div>

                <div className="tactical-card rounded-xl p-3">
                  <div className="font-mono text-[10px] uppercase text-slate-500">
                    Root-Cause Signature
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      openEvidenceInspector(mlResult.classification.signature)
                    }
                    title={`Inspect root-cause evidence for ${mlResult.classification.signature}`}
                    className="mt-1 inline-flex items-center gap-1 rounded border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-xs font-bold text-cyan-300 transition hover:border-cyan-400 hover:bg-cyan-500/20 hover:text-cyan-200"
                  >
                    <Eye className="h-3 w-3 shrink-0" />
                    <span>{mlResult.classification.signature}</span>
                  </button>
                  <div className="mt-1 font-mono text-[10px] text-slate-400">
                    Basis: {mlResult.classification.evidenceBasis}
                  </div>
                </div>

                <div className="tactical-card rounded-xl p-3">
                  <div className="font-mono text-[10px] uppercase text-slate-500">
                    Honesty Verification Guard
                  </div>
                  <div
                    className={`mt-1 flex items-center gap-1 font-mono text-xs font-bold ${
                      mlResult.dualDraft.externalResolutionVerified
                        ? "text-emerald-400"
                        : "text-amber-300"
                    }`}
                  >
                    {mlResult.dualDraft.externalResolutionVerified ? (
                      <>
                        <ShieldCheck className="h-3.5 w-3.5" />
                        VERIFIED RECEIPT
                      </>
                    ) : (
                      <>
                        <ShieldAlert className="h-3.5 w-3.5" />
                        UNVERIFIED · NO FALSE CLAIM
                      </>
                    )}
                  </div>
                  <div className="font-mono text-[10px] text-slate-400">
                    Mode: {mlResult.dualDraft.deploymentMode}
                  </div>
                </div>

                <div className="tactical-card rounded-xl p-3">
                  <div className="font-mono text-[10px] uppercase text-slate-500">
                    PII Redacted &amp; SOPs Cited
                  </div>
                  <div className="mt-1 font-mono text-sm font-bold text-slate-100 tabular-nums">
                    {mlResult.dualDraft.piiRedactedCount} PII ·{" "}
                    {mlResult.dualDraft.sopCitations.length} SOP(s)
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1 font-mono text-[10px]">
                    {mlResult.dualDraft.sopCitations.map((c) => (
                      <button
                        key={c.citationTag}
                        type="button"
                        onClick={() => openEvidenceInspector(c.citationTag)}
                        title={`Inspect provenance for ${c.citationTag}`}
                        className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-emerald-300 transition hover:border-emerald-400 hover:bg-emerald-500/20 hover:text-emerald-200"
                      >
                        <BookMarked className="h-2.5 w-2.5 shrink-0" />
                        <span>{c.citationTag}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {mlResult.classification.trapDefeated && (
                <div className="flex items-center gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                  <span>{mlResult.classification.trapDefeated}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="tactical-card rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between font-mono text-[10px] uppercase text-emerald-400">
                    <span>Localized Customer Draft ({mlResult.dualDraft.detected.label})</span>
                    <span>PII-Safe</span>
                  </div>
                  <pre className="whitespace-pre-wrap rounded-lg border border-slate-800 bg-[#070C10] p-3 font-sans text-xs leading-relaxed text-slate-200">
                    {mlResult.dualDraft.localizedDraft}
                  </pre>
                </div>

                <div className="tactical-card rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between font-mono text-[10px] uppercase text-cyan-400">
                    <span>English SRE Mirror Draft</span>
                    <span>Audit Reference</span>
                  </div>
                  <pre className="whitespace-pre-wrap rounded-lg border border-slate-800 bg-[#070C10] p-3 font-sans text-xs leading-relaxed text-slate-200">
                    {mlResult.dualDraft.englishDraft}
                  </pre>
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-[#070C10] px-4 py-3 text-xs text-slate-400">
                <strong className="font-mono text-[10px] uppercase text-slate-300">
                  Operator Translation Note:{" "}
                </strong>
                {mlResult.dualDraft.operatorTranslationNote}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
