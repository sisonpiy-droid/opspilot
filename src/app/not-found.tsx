import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#05080B] px-6 text-[#F8FAFC]">
      <div className="w-full max-w-md rounded-xl border border-emerald-500/20 bg-[#0B1116] p-8 text-center">
        <p className="font-mono text-xs uppercase tracking-widest text-[#10B981]">404 · OpsPilot SRE</p>
        <h1 className="mt-2 text-2xl font-bold text-white">Endpoint not found</h1>
        <p className="mt-2 text-sm text-slate-400">
          Return to the OpsPilot Command Console to triage incidents and inspect guardrails.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex items-center rounded-lg bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#05080B] hover:bg-[#34D399]"
        >
          Back to OpsPilot
        </Link>
      </div>
    </div>
  );
}
