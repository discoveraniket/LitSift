# Engineering Capabilities Demonstrated by LitSift

LitSift demonstrates the ability to design and evolve a browser-based applied-AI product whose user interface, agent runtime, document services, local persistence, and structured-data workflows work together as one system.

The capabilities below are based on patterns implemented in the repository rather than on hypothetical future architecture.

## 1. Product-oriented system design

The codebase is organized around a complete user workflow: discover a paper, bring it into a workspace, triage it, read it, extract structured evidence, verify the result, and continue the research conversation.

This is stronger than building isolated AI calls or disconnected UI screens. The domain model is carried across the application through paper identifiers, workspace manifests, active paper context, extraction targets, grid state, and provenance anchors.

## 2. Modular React and TypeScript architecture

The application separates responsibilities across clear layers:

- `components/` contains user-facing workbench, chat, reader, grid, ingestion, and settings UI.
- `shell/` contains pure shell descriptors (`badges.ts`, `menus.ts`, `navigation.ts`, `statusBar.ts`, `tabs.ts`) adapted into `@discoveraniket/workbench-ui` via `workbenchUiAdapters.tsx` and `WorkbenchTiles.tsx`.
- `hooks/` owns stateful interaction patterns such as layout, workspace management, editor tabs, chat, agent execution, and grid history.
- `services/` isolates persistence, providers, file-system operations, metadata, open-access retrieval, PDF handling, provenance, and model configuration.
- `agent/` contains the loop, strategies, tools, registry, extraction behavior, and telemetry.
- `prompts/` contains the versioned prompt registry (`registry.ts`), system prompts, and extraction prompts.
- `utils/` contains deterministic parsers, exporters, normalizers, renderers, and transformation helpers.
- `types/` contains shared contracts for agents, chat, context, and layout.

This separation makes it possible to change a UI surface without rewriting provider integration or deterministic parsing logic.

## 3. Multi-provider AI integration

The application integrates different model dialects behind provider-specific services while exposing a shared model-target concept to the rest of the system.

Engineering capabilities demonstrated include:

- Provider-aware request construction.
- Gemini content and function-call handling.
- OpenAI-compatible tool-call message conversion.
- Model preset and endpoint configuration.
- Local endpoint support.
- Provider capability checks.
- Separate API-key resolution and storage logic.
- Dedicated extraction-model configuration.

This is an example of designing for provider variation instead of coupling the entire product to one SDK.

## 4. ReAct-style agent runtime

The agent loop coordinates iterative model inference and tool execution. It handles:

- Conversation history.
- Current user-turn context.
- Strategy-selected system instructions.
- Tool definitions and tool filtering.
- Multiple tool calls and tool results.
- Abort signals.
- Iteration limits.
- Completion, blocked, maximum-iteration, and aborted outcomes.
- Streaming events for thinking, text, tool calls, tool results, follow-ups, and completion.

The loop is designed as a runtime service rather than embedding agent logic inside a component. This makes the behavior easier to inspect, test, and reuse across chat and direct extraction flows.

## 5. Strategy pattern for model classes

`FrontierDenseStrategy` and `LocalIterativeStrategy` implement a shared pipeline-strategy contract.

The strategy pattern controls:

- Model tier.
- Maximum iterations.
- System prompt construction.
- Tool exposure.
- Meta-tool behavior.

This allows the application to adapt to different context sizes, latency profiles, and tool-use behaviors while preserving a common agent loop.

## 6. Registry-based tool architecture

Agent tools are registered through a central registry and grouped into domain suites:

- Workspace tools.
- Paper tools.
- Grid tools.
- UI tools.
- Meta-tools.

Each tool has a definition for model function calling and an execution function that receives a typed execution context. The registry provides discovery, execution, missing-tool errors, result normalization, and exception handling.

The architecture makes adding a new capability a bounded task: define the tool contract, implement execution, register it, and decide which strategies should expose it.

## 7. Dynamic tool exposure

The meta-tooling layer can expose a lightweight core set first and load broader tool suites when needed. This reduces unnecessary tool descriptions in smaller-context models and gives local models a more controlled operating surface.

This demonstrates awareness that tool schemas themselves consume context and can degrade model performance when indiscriminately exposed.

## 8. Context-window and prompt-budget management

The context subsystem treats prompt size as an engineering constraint. It computes safe context budgets, compacts history, assembles attachment and ambient context, and prunes working-loop messages.

The implementation separates:

- Stable system instructions.
- Conversation history.
- Current-turn attachments.
- Workspace context.
- Tool-loop messages.

This creates a foundation for predictable behavior across providers with different context limits.

## 9. Browser-native local data and file handling

The application uses browser capabilities such as the File System Access API, local storage, IndexedDB/Dexie-backed persistence, and browser events.

The file-system service includes explicit operations for:

- Permission checks.
- Directory scanning.
- Workspace manifests.
- Text and binary file reads/writes.
- File and folder creation.
- Rename and delete operations.
- Paper deletion cascades.
- Workspace change notifications.

The code also accounts for browser support and permission failure rather than assuming server-side filesystem access.

## 10. Domain-specific document processing

The repository contains dedicated processing paths for:

- PDF acquisition and rendering.
- PDF-to-Markdown extraction.
- Markdown parsing and rendering.
- JATS/XML parsing.
- Abstract parsing and merging.
- DOI and PMID metadata resolution.
- Open-access search and downloads.
- CSV and TSV parsing.
- Citation export.
- LaTeX normalization.

These capabilities show an engineering approach that combines AI with deterministic document processing instead of asking a model to perform every transformation.

## 11. Structured data and provenance modeling

The grid state, schema contracts, extraction services, provenance service, and reader overlays form a structured-data pipeline.

Important engineering decisions include:

- Explicit grid column and row contracts.
- Schema-key configuration separate from presentation labels.
- Evidence anchors linked to source documents.
- Normalized quote matching.
- Provenance preview and navigation events.
- Editable results instead of immutable model output.
- Grid history transactions for reversible changes.

This is a strong pattern for applied AI products where users need to audit and correct generated data.

## 12. Event-driven coordination between subsystems

The UI and services communicate through focused callbacks and named browser events for situations such as:

- Workspace file changes.
- Model configuration changes.
- Active model changes.
- Chat session updates.
- Quick extraction state changes.
- Provenance navigation and preview.
- Typed workbench navigation/settings commands via `workbenchCommandService.ts`.

This keeps loosely coupled surfaces synchronized without forcing every component into one large state container.

## 13. Resilient async workflows

The code includes several practical reliability patterns:

- Abort controllers for cancellable agent and extraction runs.
- In-flight refresh deduplication for workspace scans.
- Explicit success and error results from tools.
- Provider-specific fallback and error handling.
- Metadata caching.
- Undo/redo for triage and grid operations.
- Loading, error, and cancellation states in UI workflows.
- Safe handling of browser permissions and unavailable files.

These patterns are important in document applications because network, filesystem, model, and browser operations can all fail independently.

## 14. Observability and user-visible telemetry

The agent logger records structured events and performance information. The UI exposes agent timelines, tool execution badges, reasoning disclosures, and performance metrics.

This gives users and developers visibility into what the AI system did, how it progressed, and where time was spent. It also creates a foundation for diagnosing provider latency, tool failures, and long-running extraction tasks.

## 15. Human-in-the-loop interaction design

The engineering supports review rather than hiding automation:

- Tool executions are visible.
- Extracted cells remain editable.
- Evidence can be opened from results.
- Triage actions can be undone.
- Model configuration is explicit.
- Reader and grid views remain available for manual inspection.

This is a practical safety and usability pattern for research software, where correctness depends on source interpretation and not only on syntactically valid model output.

## 16. Testing and deterministic boundaries

The test suite focuses on deterministic, credential-free behavior such as:

- Grid operations.
- Filename sanitization.
- Schema and parsing behavior.
- Citation export.
- Context and provider capability logic.

External provider calls and browser integration remain outside the unit-test suite. This boundary keeps CI reproducible and avoids requiring paid API credentials for basic verification.

## 17. Build and repository quality practices

The repository includes:

- TypeScript compilation (`npm run typecheck` for `tsconfig.tools.json`; `tsc -b` in `npm run build` for `src/`).
- Vite production bundling.
- Biome formatting and linting.
- Vitest unit tests, including architectural boundary assertions in `tests/coreBoundary.test.ts`.
- Playwright Chromium E2E smoke tests (`tests/e2e/`) using isolated OPFS fixtures with external HTTPS aborted.
- GitHub Actions CI running `format:check`, `lint`, `typecheck`, `test`, `test:e2e`, and `build`.
- `.env.example` and secret-oriented ignore rules.
- `AGENTS.md` with contributor and coding-agent guardrails.
- Deployment documentation for Render.

These practices make the project easier to reproduce, review, and extend by another engineer or an AI coding agent.

## 18. Accessibility and interaction polish

Interactive controls use explicit button types, label associations, keyboard shortcuts, and semantic roles from `@discoveraniket/workbench-ui`. Biome lint passes cleanly across all checked source/test files (`0` errors/warnings), and composite shell/reader interactions (menus, toggles, tab switching, maximize exclusivity) are covered by Playwright smoke tests in `tests/e2e/`.

## 19. Portfolio-level engineering story

The strongest engineering story in LitSift is the combination of:

1. A real document workflow.
2. A multi-provider agent runtime.
3. Tool-driven AI interaction.
4. Local-first browser workspace handling.
5. Structured, provenance-aware outputs.
6. Human review and reversible operations.
7. Deterministic tests and CI validation.

Together, these demonstrate capability in applied AI product engineering, workflow automation, document processing, TypeScript application architecture, and agent-friendly software development.
