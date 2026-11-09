# LitSift2 Implementation Checklist

## Current Task: Dynamic Meta-Tooling for Local Models

- [x] Task 1: Create `src/agent/tools/metaTools.ts` defining `TOOL_SUITES`, suite metadata, and the `load_tool_suite` meta-tool; register in `src/agent/tools/registry.ts`.
- [x] Task 2: Add `litsift_meta_tooling_enabled` preferences in `src/services/modelConfigService.ts` and add the "Agent Strategy & Token Economy" toggle in `src/components/settings/UnifiedModelSettings.tsx`.
- [x] Task 3: Update `src/agent/strategies/LocalIterativeStrategy.ts` to selectively expose only `load_tool_suite` when meta-tooling is active, with concise suite descriptions in system prompt.
- [x] Task 4: Enhance `src/agent/loop/agentLoop.ts` to dynamically bind requested tool suite schemas into `currentExposedTools` when `load_tool_suite` is executed during the multi-turn ReAct loop.
- [x] Task 5: Verify build (`tsc -b && vite build`) and validate token context reduction on local models vs. direct full-tool exposure on Gemini frontier models.

## Next Task: Per-Cell Evidence Quotes

- [ ] Update structured extraction output to request an `_evidence` map keyed by grid column name, with one quote per populated cell.
- [ ] Keep extraction validation lightweight to observe model behavior; require only the expected evidence object shape, without strict document quote matching.
- [ ] Store each cell's quote in its own provenance anchor and remove row-level quote provenance/fallbacks from grid extraction, insertion, and readers.
- [ ] Preserve, clear, or discard cell evidence consistently when grid rows/cells are split, merged, or edited.
- [ ] Verify type checking and production build; inspect extraction output and per-cell navigation behavior.
- [ ] Update the evidence pill: collapsed one-line truncated preview by default; click expands horizontally then vertically to show the full quote; provide a subtle minimize control.
- [ ] Dismiss the pill on outside click. On hover, reveal a copy-quote control; verify copy feedback and keyboard/accessibility behavior.
