import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "OpsPilot — Incident & Support Operations Console",
  description:
    "SRE and support incident triage console with editable 5-layer defense-in-depth guardrails, read-only Shadow Mode, OpenTelemetry span tracing, HITL approvals, and reproducible safety evaluations.",
  openGraph: {
    title: "OpsPilot — Incident & Support Operations Console",
    description:
      "6-tool parallel investigation swarm, 5-layer safety guardrails (Prompt Injection, Idempotency, Monetary Cap, PII Redaction, Fraud Velocity), read-only Shadow Mode, and HITL controls.",
    type: "website",
    siteName: "OpsPilot",
  },
  twitter: {
    card: "summary_large_image",
    title: "OpsPilot — Incident & Support Operations Console",
    description: "5-layer defense-in-depth incident triage console with 0% injection, PII, and duplicate-refund leakage.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600&family=JetBrains+Mono:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-[#0C0E12] text-[#F3F4F6] antialiased selection:bg-[#2563EB]/30 selection:text-[#F3F4F6]">
        {children}
      </body>
    </html>
  );
}
