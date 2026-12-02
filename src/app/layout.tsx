import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "OpsPilot — Tactical SRE & Autonomous Incident Operations Console",
  description:
    "Enterprise autonomous incident triage, editable 5-layer defense-in-depth guardrails, OpenTelemetry span tracing, HITL controls, and reproducible safety evaluations.",
  openGraph: {
    title: "OpsPilot — Tactical SRE & Autonomous Incident Operations Console",
    description:
      "6-tool parallel investigation swarm + 5-layer safety guardrails (Prompt Injection, Idempotency, Monetary Cap, PII Redaction, Fraud Velocity) + HITL approvals & rollback.",
    type: "website",
    siteName: "OpsPilot",
  },
  twitter: {
    card: "summary_large_image",
    title: "OpsPilot — Autonomous Support & Incident Operations Console",
    description: "5-layer defense-in-depth incident resolution agent with 0% injection/PII/duplicate leakage.",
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
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-[#05080B] text-slate-100 antialiased selection:bg-[#10B981]/25 selection:text-emerald-100">
        {children}
      </body>
    </html>
  );
}
