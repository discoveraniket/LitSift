# LitSift2 Implementation Checklist

## Current Phase: Provider Dialect & Capability Registry

- [x] Task 1: Add `ProviderDialect` (`types/agent.ts`, `types/chat.ts`) and create `src/services/providerCapabilities.ts` (`PROVIDER_CAPABILITIES`, `resolveProviderDialect`, `applyThinkingEffortToOpenAiPayload`, `resolveStructuredOutputPayload`, downgrade cache).
- [x] Task 2: Persist `providerDialect` in `modelConfigService.ts` and `UnifiedModelSettings.tsx`.
- [x] Task 3: Refactor `openAiCompatibleService.ts` and `extractionSubAgent.ts` to use capability registry + thinking-compatible `json_schema` for LM Studio + cached 400/empty-content downgrade.
- [x] Task 4: Verify `npm run build` and run unit tests (`providerCapabilities`, LM Studio `json_schema`, cached downgrade).

## Next Phase: Human-Agent Collaborative Artifacts & In-App File/Folder Management

- [ ] Task 1: Enable creating, editing, and collaboratively modifying documents and notes in workbench.
- [ ] Task 2: Add right-click context actions and editable canvas.
