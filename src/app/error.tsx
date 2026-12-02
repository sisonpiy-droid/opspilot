'use client';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#05080B] px-6 text-[#F8FAFC]">
      <div className="w-full max-w-md rounded-xl border border-emerald-500/25 bg-[#0B1116] p-7">
        <p className="font-mono text-[11px] uppercase tracking-wider text-[#F43F5E]">
          OpsPilot SRE · Fault Isolation Boundary
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-white">
          Console view interrupted
        </h1>
        <p className="mt-2 text-sm text-slate-400">
          {error.message || 'An unexpected UI fault was contained. All guardrails and audit logs remain preserved.'}
        </p>
        <div className="mt-6 flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={reset}
            className="rounded-lg bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#05080B] hover:bg-[#34D399]"
          >
            Re-Initialize Console
          </button>
          <button
            type="button"
            onClick={() => {
              if (typeof window !== 'undefined') window.location.href = '/';
            }}
            className="rounded-lg border border-slate-700 bg-[#05080B] px-4 py-2 text-xs font-medium text-slate-200 hover:bg-slate-900"
          >
            Return to Command Home
          </button>
        </div>
      </div>
    </div>
  );
}
