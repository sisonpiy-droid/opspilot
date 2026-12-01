import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "OpsPilot — Autonomous Support & Incident Operations Platform",
  description:
    "Enterprise autonomous incident triage, editable 5-layer defense-in-depth guardrails, OpenTelemetry span tracing, HITL controls, and reproducible safety evaluations.",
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
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-[#08090a] text-[#f7f8f8] antialiased selection:bg-[#10b981]/25 selection:text-[#f7f8f8]">
        {children}
      </body>
    </html>
  );
}
