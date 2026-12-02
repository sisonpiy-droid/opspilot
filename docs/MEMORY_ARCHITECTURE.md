# OpsPilot — 4-Layer Organisational Memory & Intelligence Graph

**Date:** 2026-12-02

## Four Memory Layers (`src/lib/platform/memory.ts`)
1. **Working Memory (`working`):** Active task/workflow context and intermediate findings.
2. **Episodic Memory (`episodic`):** Historical workflow runs, monitor deltas, rejected deals/recommendations, and Loop E user corrections.
3. **Semantic Memory (`semantic`):** Verified facts, reconciled company/competitor/incident profiles, SOPs, and investment theses.
4. **Procedural Memory (`procedural`):** Approved organisational rules, diligence frameworks, guardrail lessons, and operating standards.

## Entity Relationship Graph & Retrieval
- **Entity Resolution & Deduplication:** `canonicalizeEntityKey()` collapses domain/legal variants (`acme.ai` === `Acme Labs Inc.`) within `orgId` and appends longitudinal `EntitySnapshot[]` timelines rather than overwriting history.
- **Observed vs Inferred Separation:** Every `EntityEdge` explicitly carries `epistemicType: 'observed_fact' | 'inferred_relationship'`, `confidence`, and `evidenceIds[]`.
- **Immutability Guarantee:** `immutableOriginal: true` ensures generated summaries never overwrite original evidence; updates link via `supersededBy`.
- **Hybrid Permission-Aware Retrieval:** `rankMemoriesHybrid()` combines TF-IDF cosine vector similarity + exact keyword phrase boost + tag match + layer weight, strictly pre-filtered by `orgId` and `restrictedRoomIds`.
