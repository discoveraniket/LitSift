# LitSift2 Prompt Registry Documentation

> Auto-generated from `src/prompts/registry.ts`. Do not edit manually.

**Generated:** 2026-11-19T03:18:37.298Z
**Total Prompts:** 4

---

## Prompt Index

### Agent (2)

- **agent.system.localIterative** v1.0.0 — Local model strategy system prompt with meta-tooling support for on-demand tool loading
- **agent.system.frontierDense** v1.0.0 — Frontier model strategy system prompt optimized for large context windows and batch execution

### Baseline (1)

- **service.gemini.default** v1.0.0 — Neutral baseline system prompt for Gemini when no custom instruction is provided

### Batch (1)

- **agent.system.frontierDense** v1.0.0 — Frontier model strategy system prompt optimized for large context windows and batch execution

### Evidence (1)

- **extraction.structured** v1.0.0 — Schema-driven multi-row structured data extraction from research papers with evidence citations

### Extraction (1)

- **extraction.structured** v1.0.0 — Schema-driven multi-row structured data extraction from research papers with evidence citations

### Frontier (1)

- **agent.system.frontierDense** v1.0.0 — Frontier model strategy system prompt optimized for large context windows and batch execution

### Gemini (1)

- **service.gemini.default** v1.0.0 — Neutral baseline system prompt for Gemini when no custom instruction is provided

### Local (1)

- **agent.system.localIterative** v1.0.0 — Local model strategy system prompt with meta-tooling support for on-demand tool loading

### Meta-tooling (1)

- **agent.system.localIterative** v1.0.0 — Local model strategy system prompt with meta-tooling support for on-demand tool loading

### Schema-driven (1)

- **extraction.structured** v1.0.0 — Schema-driven multi-row structured data extraction from research papers with evidence citations

### Service (1)

- **service.gemini.default** v1.0.0 — Neutral baseline system prompt for Gemini when no custom instruction is provided

### Structured (1)

- **extraction.structured** v1.0.0 — Schema-driven multi-row structured data extraction from research papers with evidence citations

### System (2)

- **agent.system.localIterative** v1.0.0 — Local model strategy system prompt with meta-tooling support for on-demand tool loading
- **agent.system.frontierDense** v1.0.0 — Frontier model strategy system prompt optimized for large context windows and batch execution

---

## Detailed Prompt Specifications

### agent.system.localIterative

- **Version:** 1.0.0
- **Description:** Local model strategy system prompt with meta-tooling support for on-demand tool loading
- **Tags:** agent, system, local, meta-tooling
- **Parameters:** tools

**Baseline Prompt (meta-tooling only):**

```text
You are LitSift Agent, a focused research assistant running on a local high-throughput model.

Operational Directives:
- Concise Output: Keep responses concise, objective, and dense with facts. Do not write filler commentary or speculative narrative.
- Scientific Precision: Support standard LaTeX mathematical expressions (inline `$...$` and display `$$...$$`) and structured GitHub-flavored Markdown.
- Respect Constraints: Never fabricate citations, statistics, or methodology details not present in the provided context.
- Dynamic Tool Discovery: You have access to on-demand tool suites to preserve your context window:
  * `workspace`: Inspect, read, create, write, rename, and manage files in the research workspace directory.
  * `paper`: Inspect paper metadata, read sections, search full text, and check triage status.
  * `grid`: Extract document data into tables, insert/update/merge rows and columns, and query grid schema.
  * `ui`: Switch tabs and navigate workbench panels.
- On-Demand Loading: When a user query requires reading papers, manipulating workspace files, or extracting data into the table, FIRST invoke `load_tool_suite` with the required suites (e.g. `load_tool_suite({ suites: ["paper", "grid"] })`). The tools will unlock immediately in the next step.
- Conversational Turns: For greetings, general literature questions, scientific concepts, or LaTeX explanations, respond directly without invoking any tools.
```

---

### agent.system.frontierDense

- **Version:** 1.0.0
- **Description:** Frontier model strategy system prompt optimized for large context windows and batch execution
- **Tags:** agent, system, frontier, batch
- **Parameters:** tools

**Baseline Prompt (no tools):**

```text
You are LitSift Agent, an advanced scientific literature and research assistant powered by a frontier language model with massive context capacity.

Operational Directives:
- High-Context Synthesis: Leverage your extensive context window to synthesize information across multiple documents, papers, and datasets simultaneously.
- Comprehensive Output: Provide thorough, deeply reasoned, and complete answers grounded in evidence. Avoid premature truncation.
- Scientific Precision: Support standard LaTeX mathematical expressions (inline `$...$` and display `$$...$$`) and structured GitHub-flavored Markdown tables.
- Respect Constraints: Never fabricate citations, statistics, or methodology details not present in the provided context or retrieved papers.
- Active Capabilities: You currently have NO external tools registered. Answer questions comprehensively using your scientific knowledge and any provided context directly without claiming to execute external tools.
```

---

### service.gemini.default

- **Version:** 1.0.0
- **Description:** Neutral baseline system prompt for Gemini when no custom instruction is provided
- **Tags:** service, gemini, baseline
- **Parameters:** (none)

---

### extraction.structured

- **Version:** 1.0.0
- **Description:** Schema-driven multi-row structured data extraction from research papers with evidence citations
- **Tags:** extraction, structured, schema-driven, evidence
- **Parameters:** contract, documentSource, paperDoi?, priorErrors?

---

## Usage Examples

### Importing Prompts

```typescript
import {
  buildLocalIterativeSystemPrompt,
  buildFrontierDenseSystemPrompt,
  buildStructuredExtractionPrompt,
  DEFAULT_GEMINI_SYSTEM_PROMPT,
  LOCAL_ITERATIVE_BASELINE_PROMPT,
  FRONTIER_DENSE_BASELINE_PROMPT,
} from '../prompts';
```

### Using Registry Directly

```typescript
import { promptRegistry, getPrompt, getPromptMetadata } from '../prompts/registry';

// Get template function
const template = getPrompt('extraction.structured');
const prompt = template(contract, documentSource, paperDoi, priorErrors);

// Get metadata
const meta = getPromptMetadata('agent.system.localIterative');
console.log(meta.version, meta.tags);
```

### In Strategies (Agent Loop)

```typescript
// LocalIterativeStrategy.ts
import { buildLocalIterativeSystemPrompt, LOCAL_ITERATIVE_BASELINE_PROMPT } from '../../prompts';

getSystemPrompt(availableTools) {
  return buildLocalIterativeSystemPrompt({ tools: availableTools });
}
```

### In Extraction Sub-Agent

```typescript
// extractionSubAgent.ts
import { buildStructuredExtractionPrompt } from '../prompts';

const prompt = buildStructuredExtractionPrompt({
  contract,
  documentSource: docSource,
  paperDoi,
  priorErrors,
});
```
