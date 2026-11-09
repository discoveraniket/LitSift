# LitSift2 Implementation Checklist

## Current Task: Minimal Settings Page & Multi-Provider AI Architecture

- [x] Create `src/services/modelConfigService.ts` for unified provider configurations, API keys, presets, and available models.
- [x] Update `src/types/chat.ts` to include first-class provider metadata and popular default models.
- [x] Update `src/services/geminiService.ts` to support user-configured Gemini API keys via `modelConfigService.ts`.
- [x] Update `src/services/openAiCompatibleService.ts` to integrate cleanly with `modelConfigService.ts`.
- [x] Update `src/agent/loop/agentLoop.ts` and `src/agent/extractionSubAgent.ts` so `resolveProviderForModel` respects model provider registration.
- [x] Create `src/components/settings/ModelSettingsSection.tsx` with clean provider cards for Google Gemini, OpenAI-compatible / Local, and API keys.
- [x] Create `src/components/settings/ModelCatalogSection.tsx` with active model table, quick-add popular chips, and active model toggling.
- [x] Create `src/components/settings/AddModelModal.tsx` for adding any Gemini or OpenAI-compatible model with custom IDs and endpoints.
- [x] Create `src/components/settings/AppearanceSettingsSection.tsx` with compact font scaling, typeface, column width, and subtle status info.
- [x] Refactor `src/components/settings/SettingsPage.tsx` into a minimal tabbed shell (<150 lines) housing the subcomponents.
- [x] Update `src/components/chat/ModelSelectorPopover.tsx` to display clean provider badges next to models.
- [x] Verify build (`npm run build`), test adding models, switching active models, and validating UI responsiveness.

## Next Task: Per-Cell Evidence Quotes

- [ ] Update structured extraction output to request an `_evidence` map keyed by grid column name, with one quote per populated cell.
- [ ] Keep extraction validation lightweight to observe model behavior; require only the expected evidence object shape, without strict document quote matching.
- [ ] Store each cell's quote in its own provenance anchor and remove row-level quote provenance/fallbacks from grid extraction, insertion, and readers.
- [ ] Preserve, clear, or discard cell evidence consistently when grid rows/cells are split, merged, or edited.
- [ ] Verify type checking and production build; inspect extraction output and per-cell navigation behavior.
- [ ] Update the evidence pill: collapsed one-line truncated preview by default; click expands horizontally then vertically to show the full quote; provide a subtle minimize control.
- [ ] Dismiss the pill on outside click. On hover, reveal a copy-quote control; verify copy feedback and keyboard/accessibility behavior.
