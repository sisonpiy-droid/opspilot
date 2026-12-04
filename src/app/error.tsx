'use client';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0C0E12] px-6 text-[#F3F4F6]">
      <div className="w-full max-w-md rounded-[6px] border border-[#242934] bg-[#13161C] p-6">
        <p className="font-mono text-[11px] uppercase tracking-wider text-[#F87171]">
          OpsPilot · Fault Isolation Boundary
        </p>
        <h1 className="mt-2 text-xl font-semibold tracking-[-0.015em] text-[#F3F4F6]">
          Console view interrupted
        </h1>
        <p className="mt-2 text-sm text-[#A1A8B3]">
          {error.message || 'An unexpected UI fault was contained. All guardrails and audit logs remain preserved.'}
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={reset}
            className="rounded-[4px] bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-[#1D4ED8]"
          >
            Re-Initialize Console
          </button>
          <button
            type="button"
            onClick={() => {
              if (typeof window !== 'undefined') window.location.href = '/';
            }}
            className="rounded-[4px] border border-[#323946] bg-[#090B0E] px-4 py-2 text-xs font-medium text-[#F3F4F6] hover:bg-[#1A1F28]"
          >
            Return to Console
          </button>
        </div>
      </div>
    </div>
  );
}
