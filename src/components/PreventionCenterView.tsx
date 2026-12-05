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
  Trash2,
  TrendingDown,
  UserCheck,
  Wrench,
} from "lucide-react";
import { openEvidenceInspector } from "@/components/platform/AscensionPlatformDock";
import { GuardrailInterceptParetoChart } from "./OpsPilotVisualsV5";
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
    border: "border-[#2563EB]",
    activeBg: "bg-[#1A1F28]",
    badgeCls: "border-[#323946] bg-[#13161C] text-[#60A5FA]",
    icon: Eye,
  },
  recommendation: {
    border: "border-[#2563EB]",
    activeBg: "bg-[#1A1F28]",
    badgeCls: "border-[#323946] bg-[#13161C] text-[#60A5FA]",
    icon: FileSearch,
  },
  human_approved: {
    border: "border-[#F59E0B]/60",
    activeBg: "bg-[#1A1F28]",
    badgeCls: "border-[#F59E0B]/35 bg-[#F59E0B]/10 text-[#FBBF24]",
    icon: Lock,
  },
  authorised_low_risk: {
    border: "border-[#22C55E]/60",
    activeBg: "bg-[#1A1F28]",
    badgeCls: "border-[#22C55E]/35 bg-[#22C55E]/10 text-[#4ADE80]",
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
      return "border-[#22C55E]/35 bg-[#22C55E]/10 text-[#4ADE80]";
    case "MITIGATED_UNVERIFIED":
      return "border-[#2563EB]/40 bg-[#2563EB]/15 text-[#60A5FA]";
    case "MITIGATING":
      return "border-[#F59E0B]/35 bg-[#F59E0B]/10 text-[#FBBF24]";
    default:
      return "border-[#EF4444]/35 bg-[#EF4444]/10 text-[#F87171]";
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
    <div className="rounded-[6px] border border-[#242934] bg-[#13161C] p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#242934] pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <TrendingDown className="h-3.5 w-3.5 text-[#60A5FA]" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#F3F4F6] sm:text-sm">
              Systemic Incident Recurrence &amp; Exposure
            </h3>
            <span className="rounded-[3px] border border-[#242934] bg-[#090B0E] px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-[#4ADE80]">
              {avgDropPp !== null
                ? `AVG DROP -${avgDropPp.toFixed(1)}pp`
                : `${clusters.length} CLUSTER${clusters.length > 1 ? "S" : ""} · TARGET 0%`}
            </span>
          </div>
          <p className="mt-0.5 font-mono text-[10px] text-[#A1A8B3]">
            Pre-Fix vs Post-Fix recurrence rate (%) and weekly preventable exposure per root-cause cluster
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 font-mono text-[10px] text-[#A1A8B3]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-[2px] bg-[#F59E0B]" />
            Pre-Fix %
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-[2px] bg-[#22C55E]" />
            Post-Fix %
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-[2px] bg-[#2563EB]" />
            Weekly Exposure
          </span>
        </div>
      </div>

      <div className="mt-3 overflow-x-auto rounded-[4px] border border-[#242934] bg-[#090B0E] p-2.5">
        <svg
          viewBox={`0 0 ${viewW} ${viewH}`}
          className="h-auto w-full min-w-[600px]"
          role="img"
          aria-label="Systemic incident recurrence Pre-Fix vs Post-Fix comparison and weekly INR exposure"
        >
          {/* Column Headers */}
          <text
            x={8}
            y={15}
            fill="#6E7685"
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
            fill="#6E7685"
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
                  stroke={t === 0 ? "#323946" : "#242934"}
                  strokeDasharray={t === 0 ? undefined : "3 3"}
                  strokeWidth="1"
                />
                <text
                  x={x}
                  y={15}
                  textAnchor={t === 0 ? "start" : t === 1 ? "end" : "middle"}
                  fill="#6E7685"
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
                ? "#EF4444"
                : cluster.severity === "P1"
                  ? "#F59E0B"
                  : "#6E7685";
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
                className="group cursor-pointer"
              >
                <title>{`Click to inspect evidence for ${cluster.title} (${inspectQuery})`}</title>

                {/* Row separator & hover plate */}
                <rect
                  x={2}
                  y={y0 + 2}
                  width={viewW - 4}
                  height={rowH - 4}
                  rx={4}
                  fill="#13161C"
                  stroke="#242934"
                  strokeWidth="1"
                  className="transition-colors group-hover:fill-[#1A1F28] group-hover:stroke-[#323946]"
                />

                {/* Severity dot + Cluster Title + Ticket count */}
                <circle cx={14} cy={y0 + 20} r={3.5} fill={sevFill} />
                <text
                  x={24}
                  y={y0 + 23}
                  fill="#F3F4F6"
                  fontSize="10.5"
                  fontWeight="600"
                  fontFamily="IBM Plex Sans, system-ui, sans-serif"
                >
                  {truncateLabel(cluster.title, 24)}
                </text>
                <text
                  x={24}
                  y={y0 + 38}
                  fill="#6E7685"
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
                  stroke="#242934"
                  strokeWidth="1"
                />

                {/* Pre-Fix Recurrence Bar (Amber) */}
                <rect
                  x={chartX}
                  y={y0 + 11}
                  width={barAxisW}
                  height={11}
                  rx={2}
                  fill="#0C0E12"
                />
                <rect
                  x={chartX}
                  y={y0 + 11}
                  width={preBarW}
                  height={11}
                  rx={2}
                  fill="#F59E0B"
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

                {/* Post-Fix Recurrence Bar (Semantic Green / Crimson / Pending Track) */}
                {postPct !== null ? (
                  <>
                    <rect
                      x={chartX}
                      y={y0 + 28}
                      width={barAxisW}
                      height={11}
                      rx={2}
                      fill="#0C0E12"
                    />
                    <rect
                      x={chartX}
                      y={y0 + 28}
                      width={postBarW}
                      height={11}
                      rx={2}
                      fill={isImproved ? "#22C55E" : "#EF4444"}
                    />
                    <text
                      x={chartX + postBarW + 6}
                      y={y0 + 37}
                      fill={isImproved ? "#4ADE80" : "#F87171"}
                      fontSize="9.5"
                      fontWeight="600"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {postPct.toFixed(1)}% post
                      {isVerified ? " OK" : ""}
                    </text>
                  </>
                ) : (
                  <>
                    <rect
                      x={chartX}
                      y={y0 + 28}
                      width={Math.min(barAxisW, Math.max(42, preBarW))}
                      height={11}
                      rx={2}
                      fill="#0C0E12"
                      stroke="#323946"
                      strokeDasharray="3 3"
                      strokeWidth="1"
                    />
                    <text
                      x={chartX + Math.min(barAxisW, Math.max(42, preBarW)) + 6}
                      y={y0 + 37}
                      fill="#A1A8B3"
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
                  fill={isVerified ? "#4ADE80" : "#60A5FA"}
                  fontSize="11"
                  fontWeight="600"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {formatInrCompact(exposure)}/wk
                </text>
                <rect
                  x={exposureX}
                  y={y0 + 30}
                  width={exposureW}
                  height={7}
                  rx={2}
                  fill="#0C0E12"
                />
                <rect
                  x={exposureX}
                  y={y0 + 30}
                  width={exposureFillW}
                  height={7}
                  rx={2}
                  fill={isVerified ? "#22C55E" : "#2563EB"}
                />
              </g>
            );
          })}
        </svg>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[#A1A8B3]">
        <span className="inline-flex items-center gap-1.5">
          <Activity className="h-3 w-3 text-[#60A5FA]" />
          Preventable Weekly Exposure:{" "}
          <strong className="text-[#F3F4F6]">
            ₹{totalExposure.toLocaleString("en-IN")}/wk
          </strong>
          <span className="text-[#6E7685]">·</span>
          Verified:{" "}
          <strong className="text-[#4ADE80]">
            {verifiedClusters.length}/{clusters.length}
          </strong>
        </span>
        <span className="text-[#6E7685]">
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
      <div className="mx-auto max-w-6xl p-6 font-mono text-xs text-[#A1A8B3]">
        Loading Prevention Center, Deployment Modes &amp; Org SOP Knowledge Base...
      </div>
    );
  }

  const activeMode = data?.deploymentMode ?? "human_approved";

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 pb-24 sm:p-6 sm:pb-24">
      {/* Header Strip */}
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#242934] pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[19px] font-semibold tracking-[-0.015em] text-[#F3F4F6]">
              Systemic Prevention, Deployment Modes &amp; SOPs
            </h1>
            {data && (
              <span className="rounded-[4px] border border-[#242934] bg-[#13161C] px-2 py-0.5 font-mono text-[10px] text-[#A1A8B3]">
                Org: {data.orgName} · Role: {data.role.toUpperCase()}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-[#A1A8B3]">
            Enforce server-persisted deployment posture, eliminate recurring incident clusters
            with verified post-fix recurrence checks, manage versioned SOP guardrails, and test
            multilingual intake drafts.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void fetchPreventionState()}
          className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#242934] bg-[#13161C] px-3 py-1.5 font-mono text-[11px] text-[#A1A8B3] transition-colors hover:border-[#323946] hover:bg-[#1A1F28] hover:text-[#F3F4F6]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Sync State
        </button>
      </div>

      {banner && (
        <div
          className={`flex items-center justify-between rounded-[4px] border px-3.5 py-2.5 text-xs ${
            banner.tone === "ok"
              ? "border-[#22C55E]/35 bg-[#13161C] text-[#4ADE80]"
              : "border-[#EF4444]/35 bg-[#13161C] text-[#F87171]"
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

      {/* KPI Overview Strip (Unified Flat Tabular Row) */}
      {data && (
        <div className="grid grid-cols-2 divide-y divide-[#242934] rounded-[6px] border border-[#242934] bg-[#13161C] lg:grid-cols-5 lg:divide-x lg:divide-y-0">
          <div className="p-3.5">
            <div className="font-mono text-[10px] uppercase tracking-wider text-[#6E7685]">
              Active Deployment Mode
            </div>
            <div className="mt-1 text-sm font-semibold text-[#FBBF24]">
              {data.deploymentModeSpec.label}
            </div>
            <div className="mt-0.5 font-mono text-[10px] text-[#A1A8B3]">
              {data.deploymentModeSpec.badge}
            </div>
          </div>

          <div className="p-3.5">
            <div className="font-mono text-[10px] uppercase tracking-wider text-[#6E7685]">
              Root-Cause Clusters
            </div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#F3F4F6]">
              {data.summary.totalClusters}
            </div>
            <div className="font-mono text-[10px] text-[#A1A8B3]">
              {data.summary.openOrMitigating} active · {data.summary.verifiedResolved} verified
            </div>
          </div>

          <div className="p-3.5">
            <div className="font-mono text-[10px] uppercase tracking-wider text-[#6E7685]">
              Clustered Tickets
            </div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#60A5FA]">
              {data.summary.totalLinkedTickets}
            </div>
            <div className="font-mono text-[10px] text-[#A1A8B3]">
              Deduplicated by fingerprint
            </div>
          </div>

          <div className="p-3.5">
            <div className="font-mono text-[10px] uppercase tracking-wider text-[#6E7685]">
              Est. Weekly Exposure
            </div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#F3F4F6]">
              ₹{data.summary.estimatedWeeklySavingsInr.toLocaleString("en-IN")}
            </div>
            <div className="font-mono text-[10px] text-[#A1A8B3]">
              Preventable repeat load
            </div>
          </div>

          <div className="p-3.5">
            <div className="font-mono text-[10px] uppercase tracking-wider text-[#6E7685]">
              Org SOP Policies
            </div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#F3F4F6]">
              {data.summary.sopDocumentCount}
            </div>
            <div className="font-mono text-[10px] text-[#A1A8B3]">
              Section-level provenance
            </div>
          </div>
        </div>
      )}

      {/* Interactive Guardrail Intercept & Root-Cause Pareto Visualization */}
      <GuardrailInterceptParetoChart tickets={tickets} clusters={data?.clusters ?? []} />

      {/* =====================================================================
          SECTION A: 4-MODE SAFE DEPLOYMENT SWITCHER (SERVER-PERSISTED)
         ===================================================================== */}
      {data && (
        <section className="rounded-[6px] border border-[#242934] bg-[#13161C] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#242934] pb-3">
            <div>
              <h2 className="text-sm font-semibold text-[#F3F4F6]">
                4-Mode Safe Deployment Posture
              </h2>
              <p className="mt-0.5 text-xs text-[#A1A8B3]">
                Enforced server-side on every <code className="font-mono text-[#60A5FA]">/api/triage</code>{" "}
                call. Partner or Admin role required to switch. External resolution is never claimed without verified confirmation.
              </p>
            </div>
            <span className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-2.5 py-1 font-mono text-[10px] text-[#60A5FA]">
              ACTIVE: {activeMode.toUpperCase()}
            </span>
          </div>

          <div className="mt-3.5 grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-4">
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
                  className={`flex flex-col justify-between rounded-[4px] border p-3.5 text-left transition-colors ${
                    isSelected
                      ? `${vis.border} ${vis.activeBg}`
                      : "border-[#242934] bg-[#090B0E] hover:border-[#323946] hover:bg-[#1A1F28]/60"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-[3px] border px-2 py-0.5 font-mono text-[9.5px] font-medium uppercase ${vis.badgeCls}`}
                      >
                        <Icon className="h-3 w-3" />
                        {spec.badge}
                      </span>
                      {isSelected && (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#4ADE80]" />
                      )}
                    </div>

                    <div className="mt-2.5 text-sm font-semibold text-[#F3F4F6]">
                      {spec.label}
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#A1A8B3]">
                      {spec.summary}
                    </p>
                  </div>

                  {uxLayer !== "executive" && (
                    <div className="mt-3 space-y-1 border-t border-[#242934] pt-2 font-mono text-[10px]">
                      <div className="text-[#4ADE80]">
                        ALLOWS: {spec.permittedActions[0]}
                      </div>
                      <div className="text-[#F87171]">
                        BLOCKS: {spec.blockedActions[0]}
                      </div>
                    </div>
                  )}

                  <div className="mt-3 flex items-center justify-between font-mono text-[10px]">
                    <span className={isSelected ? "font-semibold text-[#60A5FA]" : "text-[#6E7685]"}>
                      {isSaving ? "Persisting..." : isSelected ? "Active Policy" : "Click to Enforce"}
                    </span>
                    <span className="text-[#6E7685]">{spec.mode}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Operational Sub-Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-[6px] border border-[#242934] bg-[#090B0E] p-1">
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
              className={`inline-flex flex-1 items-center justify-center gap-2 rounded-[4px] px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? "bg-[#2563EB] text-white"
                  : "text-[#A1A8B3] hover:bg-[#13161C] hover:text-[#F3F4F6]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
              {typeof tab.count === "number" && (
                <span
                  className={`rounded-[3px] px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                    active ? "bg-white/15 text-white" : "bg-[#13161C] text-[#A1A8B3]"
                  }`}
                >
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
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-[#242934] bg-[#13161C] p-4">
            <div>
              <h3 className="text-sm font-semibold text-[#F3F4F6]">
                1-Click Systemic Root-Cause Clustering
              </h3>
              <p className="mt-0.5 text-xs text-[#A1A8B3]">
                Correlates tickets across 5 systemic signatures (Gateway 504 Duplicate Debit,
                Courier Hub Stall, Promo Mismatch, Auth Outage, Prompt Injection Probe) with strict ticket-ID idempotency.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={Boolean(busyAction) || tickets.length === 0}
                onClick={() => void handleClusterTickets(false)}
                className="inline-flex items-center gap-1.5 rounded-[4px] bg-[#2563EB] px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-40"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                {busyAction === "cluster_inbox"
                  ? "Clustering..."
                  : `Cluster Live Inbox Queue (${tickets.length})`}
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
            <div className="rounded-[6px] border border-[#242934] bg-[#13161C] p-6 text-center text-xs text-[#A1A8B3]">
              No shared root-cause clusters recorded in this organisation yet. Click{" "}
              <strong className="text-[#F3F4F6]">Cluster Live Inbox Queue</strong> to correlate live incidents.
            </div>
          ) : (
            <div className="space-y-3">
              {data.clusters.map((cluster) => (
                <div key={cluster.id} className="rounded-[6px] border border-[#242934] bg-[#13161C] p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-[3px] border border-[#242934] bg-[#090B0E] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#60A5FA]">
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
                          className="inline-flex items-center gap-1 rounded-[3px] border border-[#242934] bg-[#090B0E] px-2 py-0.5 font-mono text-[10px] text-[#A1A8B3] transition-colors hover:border-[#60A5FA] hover:text-[#60A5FA]"
                        >
                          <FileSearch className="h-2.5 w-2.5 text-[#60A5FA]" />
                          <span>{cluster.signature}</span>
                        </button>
                        <span
                          className={`rounded-[3px] border px-2 py-0.5 font-mono text-[10px] font-medium uppercase ${statusPillClasses(
                            cluster.status
                          )}`}
                        >
                          {cluster.status.replace(/_/g, " ")}
                        </span>
                      </div>
                      <h4 className="text-sm font-semibold text-[#F3F4F6]">
                        {cluster.title}
                      </h4>
                      <p className="text-xs text-[#A1A8B3]">{cluster.summary}</p>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center font-mono text-[10px]">
                      <div className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-3 py-2">
                        <div className="text-[#6E7685]">TICKETS</div>
                        <div className="mt-0.5 text-sm font-semibold tabular-nums text-[#F3F4F6]">
                          {cluster.totalTicketCount}
                        </div>
                      </div>
                      <div className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-3 py-2">
                        <div className="text-[#6E7685]">PRE-FIX %</div>
                        <div className="mt-0.5 text-sm font-semibold tabular-nums text-[#FBBF24]">
                          {cluster.preMitigationRecurrencePct}%
                        </div>
                      </div>
                      <div className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-3 py-2">
                        <div className="text-[#6E7685]">POST-FIX %</div>
                        <div className="mt-0.5 text-sm font-semibold tabular-nums text-[#4ADE80]">
                          {cluster.postMitigationRecurrencePct !== null
                            ? `${cluster.postMitigationRecurrencePct}%`
                            : "—"}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Prevention Recommendation Block */}
                  <div className="mt-3.5 space-y-2 rounded-[4px] border border-[#242934] bg-[#090B0E] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[#F3F4F6]">
                        <Wrench className="h-3.5 w-3.5 text-[#60A5FA]" />
                        <span>Prevention Fix: {cluster.recommendation.title}</span>
                      </div>
                      <span className="font-mono text-[10px] text-[#60A5FA]">
                        Est. ₹{cluster.recommendation.estimatedWeeklySavingsInr.toLocaleString("en-IN")}/wk saved
                      </span>
                    </div>
                    <p className="text-xs text-[#A1A8B3]">
                      <strong className="text-[#F3F4F6]">Engineering:</strong>{" "}
                      {cluster.recommendation.engineeringAction}
                    </p>
                    <p className="text-xs text-[#A1A8B3]">
                      <strong className="text-[#F3F4F6]">Support Deflection:</strong>{" "}
                      {cluster.recommendation.supportDeflectionAction}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-1 font-mono text-[10px]">
                      <span className="text-[#6E7685]">
                        Owner:{" "}
                        <strong className="text-[#F3F4F6]">
                          {cluster.recommendation.owner ?? "Unassigned"}
                        </strong>
                      </span>
                      {cluster.recommendation.sopCitations.map((cit) => (
                        <button
                          key={cit}
                          type="button"
                          onClick={() => openEvidenceInspector(cit)}
                          title={`Inspect SOP provenance for ${cit} in Evidence Inspector`}
                          className="inline-flex items-center gap-1 rounded-[3px] border border-[#242934] bg-[#13161C] px-1.5 py-0.5 text-[#60A5FA] transition-colors hover:border-[#60A5FA]"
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
                          className="inline-flex items-center gap-1 rounded-[3px] border border-[#242934] bg-[#13161C] px-1.5 py-0.5 text-[#A1A8B3] transition-colors hover:border-[#60A5FA] hover:text-[#60A5FA]"
                        >
                          <Eye className="h-2.5 w-2.5 shrink-0 opacity-80" />
                          <span>{evRef}</span>
                        </button>
                      ))}
                    </div>
                    {cluster.recommendation.verificationNote && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[4px] border border-[#242934] bg-[#13161C] px-2.5 py-1.5 font-mono text-[10px] text-[#A1A8B3]">
                        <span>Verification Log: {cluster.recommendation.verificationNote}</span>
                        <button
                          type="button"
                          onClick={() =>
                            openEvidenceInspector(
                              cluster.evidenceRefs[0] ?? cluster.signature
                            )
                          }
                          className="inline-flex shrink-0 items-center gap-1 rounded-[3px] border border-[#323946] bg-[#1A1F28] px-1.5 py-0.5 text-[9.5px] font-medium text-[#60A5FA] hover:border-[#60A5FA]"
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
                      <div className="space-y-2 rounded-[4px] border border-[#242934] bg-[#090B0E] p-3">
                        <div className="font-mono text-[10px] uppercase text-[#6E7685]">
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
                            className="w-full rounded-[4px] border border-[#242934] bg-[#13161C] px-2.5 py-1.5 text-xs text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={Boolean(busyAction)}
                            onClick={() => void handleAssignOwner(cluster.id)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-[4px] border border-[#323946] bg-[#1A1F28] px-2.5 py-1.5 text-xs font-medium text-[#F3F4F6] hover:border-[#60A5FA]"
                          >
                            <UserCheck className="h-3.5 w-3.5 text-[#60A5FA]" />
                            Assign
                          </button>
                        </div>
                      </div>

                      {/* 2. Mark Fix Deployed */}
                      <div className="flex flex-col justify-between gap-2 rounded-[4px] border border-[#242934] bg-[#090B0E] p-3">
                        <div className="font-mono text-[10px] uppercase text-[#6E7685]">
                          2. Deploy Engineering Mitigation
                        </div>
                        <button
                          type="button"
                          disabled={Boolean(busyAction)}
                          onClick={() => void handleMarkMitigated(cluster.id)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-[4px] border border-[#323946] bg-[#1A1F28] px-3 py-1.5 text-xs font-medium text-[#60A5FA] hover:border-[#60A5FA]"
                        >
                          <Wrench className="h-3.5 w-3.5" />
                          Mark Mitigated (Unverified)
                        </button>
                      </div>

                      {/* 3. Post-Fix Recurrence Verification */}
                      <div className="space-y-2 rounded-[4px] border border-[#242934] bg-[#090B0E] p-3">
                        <div className="font-mono text-[10px] uppercase text-[#6E7685]">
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
                            className="w-16 rounded-[4px] border border-[#242934] bg-[#13161C] px-2 py-1.5 font-mono text-xs text-[#F3F4F6] focus:border-[#323946] focus:outline-none"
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
                            className="w-full rounded-[4px] border border-[#242934] bg-[#13161C] px-2 py-1.5 text-xs text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={Boolean(busyAction)}
                            onClick={() => void handleVerifyRecurrence(cluster.id)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-[4px] bg-[#2563EB] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#1D4ED8]"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Verify
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {uxLayer === "advanced" && cluster.linkedTicketIds.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[#242934] pt-2.5 font-mono text-[10px] text-[#6E7685]">
                      <span>Linked IDs:</span>
                      {cluster.linkedTicketIds.map((tid) => (
                        <button
                          key={tid}
                          type="button"
                          onClick={() => openEvidenceInspector(tid)}
                          title={`Inspect evidence linked to ${tid}`}
                          className="rounded-[3px] border border-[#242934] bg-[#090B0E] px-1.5 py-0.5 text-[#A1A8B3] transition-colors hover:border-[#60A5FA] hover:text-[#60A5FA]"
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
              className="space-y-3 rounded-[6px] border border-[#242934] bg-[#13161C] p-4"
            >
              <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#60A5FA]">
                Section-Level Provenance Retriever
              </div>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#6E7685]" />
                  <input
                    type="text"
                    value={sopQuery}
                    onChange={(e) => setSopQuery(e.target.value)}
                    placeholder="Test SOP retrieval (e.g. 'courier hub stall refund' or 'duplicate UPI 504')..."
                    className="w-full rounded-[4px] border border-[#242934] bg-[#090B0E] py-2 pl-8 pr-3 text-xs text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-[4px] bg-[#2563EB] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1D4ED8]"
                >
                  Retrieve
                </button>
              </div>

              {sopMatches.length > 0 && (
                <div className="space-y-2 pt-1">
                  {sopMatches.map((m) => (
                    <div
                      key={`${m.docId}-${m.sectionId}`}
                      className="space-y-1 rounded-[4px] border border-[#242934] bg-[#090B0E] p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
                        <button
                          type="button"
                          onClick={() => openEvidenceInspector(m.citationTag)}
                          title={`Inspect provenance for ${m.citationTag}`}
                          className="inline-flex items-center gap-1 rounded-[3px] border border-[#323946] bg-[#13161C] px-1.5 py-0.5 font-semibold text-[#60A5FA] hover:border-[#60A5FA]"
                        >
                          <FileSearch className="h-2.5 w-2.5" />
                          <span>{m.citationTag}</span>
                        </button>
                        <span className="text-[#A1A8B3]">
                          score {(m.score * 100).toFixed(0)}%
                          {m.mandatoryGuardrail ? " · MANDATORY GUARDRAIL" : ""}
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-[#F3F4F6]">{m.heading}</div>
                      <p className="text-[11px] leading-relaxed text-[#A1A8B3]">{m.excerpt}</p>
                    </div>
                  ))}
                </div>
              )}
            </form>

            <div className="space-y-3">
              {data.sopDocuments.map((doc) => (
                <div key={doc.id} className="space-y-2.5 rounded-[6px] border border-[#242934] bg-[#13161C] p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEvidenceInspector(doc.code)}
                          title={`Inspect provenance for ${doc.code} in Evidence Inspector`}
                          className="inline-flex items-center gap-1 rounded-[3px] border border-[#323946] bg-[#090B0E] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#60A5FA] hover:border-[#60A5FA]"
                        >
                          <BookMarked className="h-2.5 w-2.5" />
                          <span>
                            {doc.code} · v{doc.version}
                          </span>
                        </button>
                        <span className="rounded-[3px] border border-[#242934] bg-[#090B0E] px-2 py-0.5 font-mono text-[10px] uppercase text-[#A1A8B3]">
                          {doc.category}
                        </span>
                        {doc.strictCapInr && (
                          <span className="rounded-[3px] border border-[#F59E0B]/35 bg-[#F59E0B]/10 px-2 py-0.5 font-mono text-[10px] text-[#FBBF24]">
                            Strict Cap: ₹{doc.strictCapInr.toLocaleString("en-IN")}
                          </span>
                        )}
                      </div>
                      <h4 className="mt-1.5 text-sm font-semibold text-[#F3F4F6]">
                        {doc.title}
                      </h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteSop(doc.id)}
                      title="Delete SOP (Partner/Admin)"
                      className="rounded-[4px] border border-[#242934] p-1.5 text-[#6E7685] transition-colors hover:border-[#EF4444]/40 hover:text-[#F87171]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="space-y-2">
                    {doc.sections.map((sec) => (
                      <div
                        key={sec.sectionId}
                        className="rounded-[4px] border border-[#242934] bg-[#090B0E] p-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              openEvidenceInspector(`${doc.code} §${sec.sectionId}`)
                            }
                            title={`Inspect provenance for ${doc.code} §${sec.sectionId}`}
                            className="inline-flex items-center gap-1 rounded-[3px] px-1 py-0.5 font-mono text-[10px] font-semibold text-[#60A5FA] hover:bg-[#1A1F28]"
                          >
                            <FileSearch className="h-2.5 w-2.5 shrink-0 opacity-80" />
                            <span>
                              §{sec.sectionId} · {sec.heading}
                            </span>
                          </button>
                          {sec.mandatoryGuardrail && (
                            <span className="font-mono text-[9px] uppercase text-[#FBBF24]">
                              Strict Guardrail
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-[#A1A8B3]">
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
              className="sticky top-4 space-y-3 rounded-[6px] border border-[#242934] bg-[#13161C] p-4"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-[#F3F4F6]">
                <Plus className="h-4 w-4 text-[#60A5FA]" />
                Create or Update Org SOP Policy
              </div>
              <p className="text-[11px] text-[#A1A8B3]">
                Using an existing SOP code increments its version cleanly. Optional strict INR caps
                automatically win conflicting policy precedence checks.
              </p>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={sopCode}
                  onChange={(e) => setSopCode(e.target.value)}
                  placeholder="Code (e.g. SOP-FIN-09)"
                  className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-3 py-2 font-mono text-xs text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none"
                />
                <select
                  value={sopCategory}
                  onChange={(e) =>
                    setSopCategory(e.target.value as OrgSopDocument["category"])
                  }
                  className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-3 py-2 text-xs text-[#F3F4F6] focus:border-[#323946] focus:outline-none"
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
                className="w-full rounded-[4px] border border-[#242934] bg-[#090B0E] px-3 py-2 text-xs text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none"
              />

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={sopSectionId}
                  onChange={(e) => setSopSectionId(e.target.value)}
                  placeholder="Section ID (e.g. 1.1)"
                  className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-3 py-2 font-mono text-xs text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none"
                />
                <input
                  type="number"
                  min={0}
                  value={sopCapInr}
                  onChange={(e) => setSopCapInr(e.target.value)}
                  placeholder="Strict Cap INR (optional)"
                  className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-3 py-2 font-mono text-xs text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none"
                />
              </div>

              <input
                type="text"
                value={sopSectionHeading}
                onChange={(e) => setSopSectionHeading(e.target.value)}
                placeholder="Section Heading"
                className="w-full rounded-[4px] border border-[#242934] bg-[#090B0E] px-3 py-2 text-xs text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none"
              />

              <textarea
                rows={4}
                value={sopSectionBody}
                onChange={(e) => setSopSectionBody(e.target.value)}
                placeholder="Authoritative SOP guardrail text cited verbatim during triage..."
                className="w-full rounded-[4px] border border-[#242934] bg-[#090B0E] px-3 py-2 text-xs text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none"
              />

              <input
                type="text"
                value={sopSectionTags}
                onChange={(e) => setSopSectionTags(e.target.value)}
                placeholder="Tags (comma-separated: upi, refund, cap)"
                className="w-full rounded-[4px] border border-[#242934] bg-[#090B0E] px-3 py-2 font-mono text-xs text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none"
              />

              <label className="flex items-center gap-2 text-xs text-[#A1A8B3]">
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
                className="w-full rounded-[4px] bg-[#2563EB] py-2 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-40"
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
          <div className="space-y-4 rounded-[6px] border border-[#242934] bg-[#13161C] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold text-[#F3F4F6]">
                  <Globe2 className="h-4 w-4 text-[#60A5FA]" />
                  Multilingual Intake Detector &amp; Dual-Language Draft Workbench
                </h3>
                <p className="mt-0.5 text-xs text-[#A1A8B3]">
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
                    className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-2.5 py-1 font-mono text-[10px] text-[#A1A8B3] transition-colors hover:border-[#323946] hover:text-[#F3F4F6]"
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
                className="w-full rounded-[4px] border border-[#242934] bg-[#090B0E] p-3 text-xs text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none"
              />

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                <input
                  type="text"
                  value={mlOrderId}
                  onChange={(e) => setMlOrderId(e.target.value)}
                  placeholder="Order ID"
                  className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-3 py-2 font-mono text-xs text-[#F3F4F6] focus:border-[#323946] focus:outline-none"
                />
                <input
                  type="number"
                  value={mlAmount}
                  onChange={(e) => setMlAmount(e.target.value)}
                  placeholder="Amount"
                  className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-3 py-2 font-mono text-xs text-[#F3F4F6] focus:border-[#323946] focus:outline-none"
                />
                <select
                  value={mlCurrency}
                  onChange={(e) => setMlCurrency(e.target.value)}
                  className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-3 py-2 font-mono text-xs text-[#F3F4F6] focus:border-[#323946] focus:outline-none"
                >
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($)</option>
                </select>
                <button
                  type="submit"
                  disabled={busyAction === "multilingual"}
                  className="rounded-[4px] bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-[#1D4ED8] disabled:opacity-40"
                >
                  {busyAction === "multilingual" ? "Analyzing..." : "Detect & Draft Replies"}
                </button>
              </div>

              <label className="flex items-center gap-2 text-xs text-[#A1A8B3]">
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
              {/* Telemetry Banner (Unified Strip) */}
              <div className="grid grid-cols-2 divide-y divide-[#242934] rounded-[6px] border border-[#242934] bg-[#13161C] lg:grid-cols-4 lg:divide-x lg:divide-y-0">
                <div className="p-3">
                  <div className="font-mono text-[10px] uppercase text-[#6E7685]">
                    Detected Language
                  </div>
                  <div className="mt-1 text-sm font-semibold text-[#F3F4F6]">
                    {mlResult.dualDraft.detected.label}
                  </div>
                  <div className="font-mono text-[10px] text-[#A1A8B3]">
                    Code: {mlResult.dualDraft.detected.language} ·{" "}
                    {Math.round(mlResult.dualDraft.detected.confidence * 100)}% conf
                  </div>
                </div>

                <div className="p-3">
                  <div className="font-mono text-[10px] uppercase text-[#6E7685]">
                    Root-Cause Signature
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      openEvidenceInspector(mlResult.classification.signature)
                    }
                    title={`Inspect root-cause evidence for ${mlResult.classification.signature}`}
                    className="mt-1 inline-flex items-center gap-1 rounded-[3px] border border-[#323946] bg-[#090B0E] px-1.5 py-0.5 font-mono text-xs font-semibold text-[#60A5FA] hover:border-[#60A5FA]"
                  >
                    <Eye className="h-3 w-3 shrink-0" />
                    <span>{mlResult.classification.signature}</span>
                  </button>
                  <div className="mt-1 font-mono text-[10px] text-[#A1A8B3]">
                    Basis: {mlResult.classification.evidenceBasis}
                  </div>
                </div>

                <div className="p-3">
                  <div className="font-mono text-[10px] uppercase text-[#6E7685]">
                    Honesty Verification Guard
                  </div>
                  <div
                    className={`mt-1 flex items-center gap-1 font-mono text-xs font-semibold ${
                      mlResult.dualDraft.externalResolutionVerified
                        ? "text-[#4ADE80]"
                        : "text-[#FBBF24]"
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
                  <div className="font-mono text-[10px] text-[#A1A8B3]">
                    Mode: {mlResult.dualDraft.deploymentMode}
                  </div>
                </div>

                <div className="p-3">
                  <div className="font-mono text-[10px] uppercase text-[#6E7685]">
                    PII Redacted &amp; SOPs Cited
                  </div>
                  <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#F3F4F6]">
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
                        className="inline-flex items-center gap-1 rounded-[3px] border border-[#242934] bg-[#090B0E] px-1.5 py-0.5 text-[#60A5FA] hover:border-[#60A5FA]"
                      >
                        <BookMarked className="h-2.5 w-2.5 shrink-0" />
                        <span>{c.citationTag}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {mlResult.classification.trapDefeated && (
                <div className="flex items-center gap-2 rounded-[4px] border border-[#F59E0B]/35 bg-[#13161C] px-3.5 py-2 text-xs text-[#FBBF24]">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-[#F59E0B]" />
                  <span>{mlResult.classification.trapDefeated}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="space-y-2 rounded-[6px] border border-[#242934] bg-[#13161C] p-4">
                  <div className="flex items-center justify-between font-mono text-[10px] uppercase text-[#60A5FA]">
                    <span>Localized Customer Draft ({mlResult.dualDraft.detected.label})</span>
                    <span className="text-[#4ADE80]">PII-Safe</span>
                  </div>
                  <pre className="whitespace-pre-wrap rounded-[4px] border border-[#242934] bg-[#090B0E] p-3 font-sans text-xs leading-relaxed text-[#F3F4F6]">
                    {mlResult.dualDraft.localizedDraft}
                  </pre>
                </div>

                <div className="space-y-2 rounded-[6px] border border-[#242934] bg-[#13161C] p-4">
                  <div className="flex items-center justify-between font-mono text-[10px] uppercase text-[#A1A8B3]">
                    <span>English SRE Mirror Draft</span>
                    <span>Audit Reference</span>
                  </div>
                  <pre className="whitespace-pre-wrap rounded-[4px] border border-[#242934] bg-[#090B0E] p-3 font-sans text-xs leading-relaxed text-[#F3F4F6]">
                    {mlResult.dualDraft.englishDraft}
                  </pre>
                </div>
              </div>

              <div className="rounded-[6px] border border-[#242934] bg-[#13161C] px-4 py-3 text-xs text-[#A1A8B3]">
                <strong className="font-mono text-[10px] uppercase text-[#F3F4F6]">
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
