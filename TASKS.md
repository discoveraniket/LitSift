# LitSift2 Implementation Checklist

## Current Task: Chat-Level Model Thinking Effort Control

- [x] Task 1: Define `ThinkingEffort` type (`'off' | 'low' | 'med' | 'high'`) and `localStorage` persistence in `src/services/modelConfigService.ts`.
- [x] Task 2: Create `ThinkingEffortPopover.tsx` in `src/components/chat/` with subtle pill button and popover options (`Off`, `Low (1k)`, `Med (2k)`, `High (8k)`).
- [x] Task 3: Integrate `ThinkingEffortPopover` into `src/components/chat/ChatPromptInput.tsx` and thread `thinkingEffort` through `ChatContainer.tsx`, `useChat.ts`, and `useAgent.ts`.
- [x] Task 4: Update `sendOpenAiCompatibleWithTools` in `src/services/openAiCompatibleService.ts` to attach `chat_template_kwargs.enable_thinking` and `reasoning_budget` for NVIDIA NIM / Nemotron, and update `sendGeminiWithTools` in `src/services/geminiService.ts` for Gemini thinking config.
- [x] Task 5: Verify build (`tsc -b && vite build`) and test effort level switching across NIM and Gemini endpoints.

## Next Task: Per-Cell Evidence Quotes

- [ ] Update structured extraction output to request an `_evidence` map keyed by grid column name, with one quote per populated cell.
- [ ] Keep extraction validation lightweight to observe model behavior; require only the expected evidence object shape, without strict document quote matching.
- [ ] Store each cell's quote in its own provenance anchor and remove row-level quote provenance/fallbacks from grid extraction, insertion, and readers.
- [ ] Preserve, clear, or discard cell evidence consistently when grid rows/cells are split, merged, or edited.
- [ ] Verify type checking and production build; inspect extraction output and per-cell navigation behavior.
- [ ] Update the evidence pill: collapsed one-line truncated preview by default; click expands horizontally then vertically to show the full quote; provide a subtle minimize control.
- [ ] Dismiss the pill on outside click. On hover, reveal a copy-quote control; verify copy feedback and keyboard/accessibility behavior.
