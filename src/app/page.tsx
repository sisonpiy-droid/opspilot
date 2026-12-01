import evalResultsData from "@/data/eval-results.json";
import { resolveDefaultMode } from "@/lib/agent/llm.ts";
import { PRESET_INCIDENTS } from "@/lib/agent/presets.ts";
import type { EvalReport } from "@/lib/agent/types.ts";
import { OpsPilotWorkspace } from "@/components/OpsPilotWorkspace.tsx";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const defaultMode = resolveDefaultMode();
  const evalReport = evalResultsData as unknown as EvalReport;

  return (
    <OpsPilotWorkspace
      presets={PRESET_INCIDENTS}
      evalReport={evalReport}
      serverDefaultMode={defaultMode}
    />
  );
}
