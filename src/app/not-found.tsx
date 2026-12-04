import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0C0E12] px-6 text-[#F3F4F6]">
      <div className="w-full max-w-md rounded-[6px] border border-[#242934] bg-[#13161C] p-6">
        <p className="font-mono text-xs uppercase tracking-widest text-[#60A5FA]">404 · OpsPilot</p>
        <h1 className="mt-2 text-xl font-semibold tracking-[-0.015em] text-[#F3F4F6]">Endpoint not found</h1>
        <p className="mt-2 text-sm text-[#A1A8B3]">
          Return to the OpsPilot Operations Console to triage incidents and inspect guardrails.
        </p>
        <Link
          href="/"
          className="mt-5 inline-flex items-center rounded-[4px] bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-[#1D4ED8]"
        >
          Back to OpsPilot
        </Link>
      </div>
    </div>
  );
}
