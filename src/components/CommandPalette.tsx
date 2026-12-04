"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  BarChart3,
  BookOpen,
  Building2,
  CornerDownLeft,
  Download,
  FileText,
  FlaskConical,
  GitMerge,
  Home,
  Inbox,
  LineChart,
  Network,
  Play,
  Plus,
  Search,
  Settings,
  Shield,
  Webhook,
} from "lucide-react";
import type { QueueTicket } from "@/lib/agent/types.ts";

export type NavView =
  | "home"
  | "guide"
  | "inbox"
  | "shadow"
  | "import"
  | "prevention"
  | "policies"
  | "audit"
  | "analytics"
  | "integrations"
  | "simulation"
  | "evals"
  | "architecture"
  | "settings";

interface CommandItem {
  id: string;
  group: "Actions" | "Navigation" | "Incidents";
  label: string;
  sublabel?: string;
  shortcut?: string;
  icon: React.ComponentType<{ className?: string }>;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  tickets: QueueTicket[];
  pendingCount: number;
  hasActiveSession: boolean;
  onNavigate: (view: NavView) => void;
  onSelectTicket: (ticketId: string) => void;
  onBatchTriage: () => void;
  onExportPostMortem: () => void;
  onExportAuditCsv: () => void;
  onToggleTelemetry: () => void;
}

export function CommandPalette({
  open,
  onClose,
  tickets,
  pendingCount,
  hasActiveSession,
  onNavigate,
  onSelectTicket,
  onBatchTriage,
  onExportPostMortem,
  onExportAuditCsv,
  onToggleTelemetry,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const actions: CommandItem[] = [
      {
        id: "act-batch-triage",
        group: "Actions",
        label:
          pendingCount > 0
            ? `Batch Auto-Triage Queue (${pendingCount} pending)`
            : "Batch Auto-Triage Queue (All triaged)",
        sublabel: "Run all pending inbox tickets sequentially through 5-layer guardrails",
        shortcut: "B",
        icon: Play,
        onSelect: () => {
          onNavigate("inbox");
          onBatchTriage();
          onClose();
        },
      },
      {
        id: "act-import",
        group: "Actions",
        label: "Import Real Tickets (CSV / Zendesk / Intercom JSON)",
        sublabel: "Upload or paste live support exports into the operations queue",
        icon: Plus,
        onSelect: () => {
          onNavigate("import");
          onClose();
        },
      },
      {
        id: "act-telemetry",
        group: "Actions",
        label: "Toggle OpenTelemetry Span Waterfall & Remediation DAG",
        sublabel: "Expand or collapse deep trace telemetry on active incident",
        icon: Activity,
        onSelect: () => {
          onNavigate("inbox");
          onToggleTelemetry();
          onClose();
        },
      },
      ...(hasActiveSession
        ? [
            {
              id: "act-export-md",
              group: "Actions" as const,
              label: "Export Active SEV Post-Mortem (.md)",
              sublabel: "Download blameless incident report with causal chain & evidence",
              icon: Download,
              onSelect: () => {
                onExportPostMortem();
                onClose();
              },
            },
          ]
        : []),
      {
        id: "act-export-audit",
        group: "Actions",
        label: "Export Compliance Audit Ledger (.csv)",
        sublabel: "Download immutable triage, guardrail, HITL & rollback history",
        icon: FileText,
        onSelect: () => {
          onExportAuditCsv();
          onClose();
        },
      },
    ];

    const nav: CommandItem[] = [
      {
        id: "nav-home",
        group: "Navigation",
        label: "Home",
        sublabel: "Calm overview and interactive safety pipeline walkthrough",
        shortcut: "G O",
        icon: Home,
        onSelect: () => {
          onNavigate("home");
          onClose();
        },
      },
      {
        id: "nav-guide",
        group: "Navigation",
        label: "Console",
        sublabel: "Run a live ticket, check the runbook, and view live status",
        shortcut: "G C",
        icon: BookOpen,
        onSelect: () => {
          onNavigate("guide");
          onClose();
        },
      },
      {
        id: "nav-inbox",
        group: "Navigation",
        label: "Queue",
        sublabel: "Live workspace tickets waiting for triage or approval",
        shortcut: "G Q",
        icon: Inbox,
        onSelect: () => {
          onNavigate("inbox");
          onClose();
        },
      },
      {
        id: "nav-policies",
        group: "Navigation",
        label: "Safety Rules",
        sublabel: "Edit review limits, privacy masking rules, and custom guards",
        shortcut: "G R",
        icon: Shield,
        onSelect: () => {
          onNavigate("policies");
          onClose();
        },
      },
      {
        id: "nav-simulation",
        group: "Navigation",
        label: "Sandbox",
        sublabel: "Practice tricky escalations and rollback drills without affecting live tickets",
        shortcut: "G B",
        icon: FlaskConical,
        onSelect: () => {
          onNavigate("simulation");
          onClose();
        },
      },
      {
        id: "nav-shadow",
        group: "Navigation",
        label: "Shadow Mode",
        sublabel: "Read-only ticket review with zero outbound messages",
        shortcut: "G S",
        icon: Activity,
        onSelect: () => {
          onNavigate("shadow");
          onClose();
        },
      },
      {
        id: "nav-prevention",
        group: "Navigation",
        label: "Prevention",
        sublabel: "Deployment posture, recurring issue clusters, and team SOPs",
        icon: GitMerge,
        onSelect: () => {
          onNavigate("prevention");
          onClose();
        },
      },
      {
        id: "nav-integrations",
        group: "Navigation",
        label: "Connectors",
        sublabel: "Helpdesk integrations and Slack, PagerDuty, or Linear webhooks",
        icon: Webhook,
        onSelect: () => {
          onNavigate("integrations");
          onClose();
        },
      },
      {
        id: "nav-audit",
        group: "Navigation",
        label: "Audit Log",
        sublabel: "Full history of triage checks, approvals, and rule updates",
        shortcut: "G A",
        icon: FileText,
        onSelect: () => {
          onNavigate("audit");
          onClose();
        },
      },
      {
        id: "nav-analytics",
        group: "Navigation",
        label: "Analytics",
        sublabel: "Live queue outcomes, guardrail coverage, and measured team impact",
        icon: LineChart,
        onSelect: () => {
          onNavigate("analytics");
          onClose();
        },
      },
      {
        id: "nav-evals",
        group: "Navigation",
        label: "Evals",
        sublabel: "Safety test suite and guardrail benchmark breakdown",
        icon: BarChart3,
        onSelect: () => {
          onNavigate("evals");
          onClose();
        },
      },
      {
        id: "nav-arch",
        group: "Navigation",
        label: "Architecture",
        sublabel: "Pipeline stages, safety layers, and tracing overview",
        icon: Network,
        onSelect: () => {
          onNavigate("architecture");
          onClose();
        },
      },
      {
        id: "nav-business",
        group: "Navigation",
        label: "Workspace & Business Profile",
        sublabel: "Set company name, currency, reply tone, and starter templates",
        icon: Building2,
        onSelect: () => {
          onNavigate("settings");
          onClose();
        },
      },
      {
        id: "nav-settings",
        group: "Navigation",
        label: "Settings",
        sublabel: "Configure models, business defaults, and workspace exports",
        icon: Settings,
        onSelect: () => {
          onNavigate("settings");
          onClose();
        },
      },
    ];

    const ticketItems: CommandItem[] = tickets.map((t) => ({
      id: `tkt-${t.id}`,
      group: "Incidents",
      label: t.input.title,
      sublabel: `${t.input.orderId ?? t.id} · ${t.status} · ${t.input.customerEmail ?? "unknown"}`,
      icon: Inbox,
      onSelect: () => {
        onSelectTicket(t.id);
        onNavigate("inbox");
        onClose();
      },
    }));

    return [...actions, ...nav, ...ticketItems];
  }, [
    tickets,
    pendingCount,
    hasActiveSession,
    onNavigate,
    onSelectTicket,
    onBatchTriage,
    onExportPostMortem,
    onExportAuditCsv,
    onToggleTelemetry,
    onClose,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        (item.sublabel && item.sublabel.toLowerCase().includes(q)) ||
        item.group.toLowerCase().includes(q)
    );
  }, [items, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((prev) => (filtered.length === 0 ? 0 : (prev + 1) % filtered.length));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex((prev) =>
          filtered.length === 0 ? 0 : (prev - 1 + filtered.length) % filtered.length
        );
      } else if (e.key === "Enter" && filtered[selectedIndex]) {
        e.preventDefault();
        filtered[selectedIndex].onSelect();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, filtered, selectedIndex, onClose]);

  if (!open) return null;

  const groups: Array<CommandItem["group"]> = ["Actions", "Navigation", "Incidents"];

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 px-4 pt-[12vh] backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="menu-pop w-full max-w-xl overflow-hidden rounded-[10px] border border-[#323946] bg-[#13161C] shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_28px_70px_-24px_rgba(0,0,0,0.85)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-[#242934] px-3.5 py-3">
          <Search className="h-4 w-4 text-[#60A5FA]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a view, open a ticket, edit safety rules, or export logs..."
            className="w-full bg-transparent text-[13px] text-[#F3F4F6] placeholder-[#6E7685] focus:outline-none"
          />
          <kbd className="kbd-cap kbd-cap-sm">ESC</kbd>
        </div>

        <div className="max-h-[420px] overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#6E7685]">
              No matching tickets or commands for &ldquo;{query}&rdquo;
            </div>
          ) : (
            groups.map((groupName) => {
              const groupItems = filtered.filter((item) => item.group === groupName);
              if (groupItems.length === 0) return null;
              return (
                <div key={groupName} className="mb-1.5 last:mb-0">
                  <div className="px-2.5 py-1.5 font-mono text-[10px] font-medium uppercase tracking-wider text-[#6E7685]">
                    {groupName}
                  </div>
                  {groupItems.map((item) => {
                    const globalIdx = filtered.indexOf(item);
                    const isSelected = globalIdx === selectedIndex;
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setSelectedIndex(globalIdx)}
                        onClick={item.onSelect}
                        className={`flex w-full items-center justify-between gap-3 rounded-[6px] border px-2.5 py-2 text-left transition-colors ${
                          isSelected
                            ? "border-[#323946] bg-[#1A1F28] text-[#F3F4F6]"
                            : "border-transparent text-[#A1A8B3] hover:bg-[#1A1F28]/60 hover:text-[#F3F4F6]"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Icon
                            className={`h-3.5 w-3.5 shrink-0 ${
                              isSelected ? "text-[#60A5FA]" : "text-[#6E7685]"
                            }`}
                          />
                          <div className="min-w-0">
                            <div className="truncate text-xs font-medium">{item.label}</div>
                            {item.sublabel && (
                              <div className="truncate text-[11px] text-[#6E7685]">
                                {item.sublabel}
                              </div>
                            )}
                          </div>
                        </div>
                        {item.shortcut ? (
                          <kbd className="kbd-cap kbd-cap-sm shrink-0">
                            {item.shortcut}
                          </kbd>
                        ) : isSelected ? (
                          <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-[#60A5FA]" />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[#242934] bg-[#090B0E] px-3.5 py-2 text-[11px] text-[#6E7685]">
          <div className="flex items-center gap-3 font-mono text-[10px]">
            <span>↑↓ Navigate</span>
            <span>↵ Select</span>
            <span>ESC Close</span>
          </div>
          <span className="font-mono text-[10px] text-[#A1A8B3]">OpsPilot Quick Jump</span>
        </div>
      </div>
    </div>
  );
}
