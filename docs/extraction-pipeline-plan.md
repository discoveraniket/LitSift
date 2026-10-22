# Schema-Guided Structured Extraction Pipeline — Implementation Plan

## Goal

When a user says *"extract data from this paper into my table"*, the agent:
1. Reads the existing grid column order
2. Infers row structure from left-to-right column position (no user configuration)
3. Runs a single generalized LLM call to extract multi-row structured JSON
4. Validates deterministically and inserts into the grid
5. States its interpretation in the reply — correction invited, never blocked

**The user never configures a Schema Contract. It is invisible infrastructure.**

---

## User Review Required

> [!IMPORTANT]
> **Schema Contract persistence**: Inferred contract is saved to `localStorage` under `litsift_schema_contract` after the first successful extraction. Subsequent papers reuse it with no re-inference. User can invalidate it by saying "re-infer from my columns" or by adding/reordering columns. Confirm this is acceptable.

> [!IMPORTANT]
> **Provenance quotes**: Each extracted row still attaches a `_evidence` verbatim quote from the paper (fed into the existing provenance system). This is produced by the extraction LLM call — the prompt asks for it as part of the JSON output. Confirm provenance should be retained for sub-agent extractions.

> [!WARNING]
> **Local model JSON reliability**: Local models may produce malformed JSON. The validator retries up to 2 times, appending the exact parse/validation error. After 2 failed retries, extraction fails gracefully with a clear user message. Two-pass entity scan is deferred — to be added later if local model quality is insufficient.

---

## Open Questions

> [!IMPORTANT]
> **Inference confidence threshold**: When the column-position heuristic produces a contract the agent is uncertain about (e.g., all columns look like identifiers, or there is only one column), should the agent ask one targeted question or proceed with a best-guess and invite correction? **Recommended: always proceed and state interpretation** — correction is cheaper than friction.

---

## Architecture

```
User: "extract data from this paper"
          │
          ▼
  Main Orchestrator Agent
  calls: extract_structured_rows(paperId?)
          │
          ▼
  ┌───────────────────────────────────────────┐
  │         extract_structured_rows tool      │
  │                                           │
  │  1. grid_get_schema → ordered columns     │
  │  2. inferContractFromColumns()            │
  │     (pure TS, no LLM, uses column order)  │
  │  3. Load paper full text                  │
  │  4. Single LLM call → JSON array          │
  │     (generalized prompt, no domain text)  │
  │  5. Deterministic validator               │
  │     ├── valid → grid_insert_rows          │
  │     └── invalid → retry ×2 with error     │
  │  6. Save inferred contract to storage     │
  └───────────────────────────────────────────┘
          │
          ▼
  grid_insert_rows(validated rows)
          │
          ▼
  Agent reply: states row-key interpretation + count
```

---

## Proposed Changes

### Component 1 — Type Definition

---

#### [MODIFY] `src/types/agent.ts`

Add `ExtractionSchemaContract` — internal infrastructure type, never surfaced to user:

```typescript
/**
 * Inferred structural contract for multi-row extraction.
 * Derived automatically from grid column order. Never user-configured directly.
 */
export interface ExtractionSchemaContract {
  /** Ordered column names that together uniquely identify one row.
   *  Derived from the leftmost non-metadata identifier-type columns. */
  rowKey: string[];

  /** All non-metadata column names in grid order. */
  allColumns: string[];

  /** Column names that are entity-level (repeated across interaction rows).
   *  Inferred as: columns between rowKey[0] and the last rowKey column. */
  entityLevelColumns: string[];

  /** Column names specific to each row-key combination.
   *  Inferred as: columns to the right of the last rowKey column. */
  interactionLevelColumns: string[];
}
```

---

### Component 2 — Contract Inference Service

---

#### [NEW] `src/services/schemaContractService.ts`

Pure TypeScript. No LLM. Derives contract from column name semantics + left-to-right position.

```typescript
import type { ExtractionSchemaContract } from '../types/agent';
import type { GridColumn } from './gridStateService';

const STORAGE_KEY = 'litsift_schema_contract';

export function loadSchemaContract(): ExtractionSchemaContract | null { ... }
export function saveSchemaContract(c: ExtractionSchemaContract): void { ... }
export function clearSchemaContract(): void { ... }

/**
 * Infers the Schema Contract from grid column order.
 *
 * Heuristic (left-to-right primacy convention):
 *
 * Researchers place columns from most-primary to most-derived:
 *   [metadata] [primary ID] [entity attributes] [secondary ID] [measurements]
 *
 * Algorithm:
 *   1. Skip metadata columns (isMetadata=true, e.g. Article DOI).
 *   2. Scan remaining columns left-to-right for "identifier-type" names
 *      (Name, Species, Strain, ID, Type, Gene, Drug, Compound, Material,
 *       Organism, Phage, Virus, Bacteria, Cell, Line, Condition, Sample, Model).
 *   3. Identifier columns → rowKey candidates.
 *   4. Non-identifier columns between two identifier columns → entityLevelColumns.
 *   5. All columns after the last identifier column → interactionLevelColumns.
 *   6. If only one identifier found → rowKey = [that column], all others = interactionLevelColumns.
 *   7. If no identifier found → rowKey = [first non-metadata column], rest = interactionLevelColumns.
 */
export function inferContractFromColumns(
  columns: GridColumn[]
): ExtractionSchemaContract { ... }
```

**Identifier token list** (the only domain knowledge in the system — generic enough to cover any research field):

```typescript
const IDENTIFIER_TOKENS = [
  'name', 'species', 'strain', 'id', 'type', 'gene', 'drug',
  'compound', 'material', 'organism', 'phage', 'virus', 'bacteria',
  'cell', 'line', 'condition', 'sample', 'model', 'treatment',
  'group', 'isolate', 'variant', 'allele', 'protein', 'peptide',
];
```

A column is considered an identifier if **any token appears as a whole word** in its name (case-insensitive). This is deliberately broad — false positives are preferable to false negatives for row key inference.

---

### Component 3 — Extraction Sub-Agent

---

#### [NEW] `src/agent/extractionSubAgent.ts`

Runs the single LLM call. Returns validated rows. Retries on failure.

**Key design: the prompt is intentionally generalized — no domain-specific text, no examples, no micro-instructions.**

```typescript
export interface ExtractionResult {
  success: boolean;
  insertedCount: number;
  skippedCount: number;
  retries: number;
  contract: ExtractionSchemaContract;
  errorSummary?: string;
}

export async function runExtractionSubAgent(options: {
  paperText: string;
  paperDoi: string;
  paperTitle: string;
  contract: ExtractionSchemaContract;
  apiKey?: string;
  endpointUrl?: string;
  model?: string;
  signal?: AbortSignal;
}): Promise<ExtractionResult>
```

---

#### The Extraction Prompt

Generalized. No domain knowledge. No examples. The schema contract carries all structural intent.

```
You are a structured data extraction engine.

Extract rows from the document below that match the schema. Output ONLY a valid JSON array — no markdown, no commentary.

Schema:
- Columns: ${allColumns.join(' | ')}
- A unique row is identified by: ${rowKey.join(' + ')}
- Only extract rows for entities that have actual reported data in the document. 
  Entities that are merely mentioned, cited, or used for comparison do not produce rows.
- Values missing from the document must be an empty string "". Never omit a column key.

Output format:
[
  {
    "data": { "<column name>": "<extracted value>" },
    "_evidence": "<shortest verbatim quote from the document that supports this row>"
  }
]

Document:
${paperText}
```

That's the entire prompt. Three rules in the schema block, one output format block, the document. Nothing else.

---

#### Deterministic Validator

Pure function — no LLM:

```typescript
function validateRows(
  rows: unknown[],
  contract: ExtractionSchemaContract
): { valid: ExtractedRow[]; errors: string[] }
```

Checks per row:
1. `data` object exists and is a plain object
2. All `rowKey` columns are non-empty strings → noise gate (entities with no identity = noise)
3. At least one `interactionLevelColumn` is non-empty → content gate (rows with only entity metadata = likely noise)
4. All expected columns present as keys in `data` → schema compliance

**Retry payload on failure** (appended to the same prompt, no system prompt change):

```
The previous output had validation errors. Fix only the failing rows
and re-output the complete JSON array.

Errors:
${errors.join('\n')}
```

---

### Component 4 — Orchestrator Tool

---

#### [MODIFY] `src/agent/tools/gridTools.ts`

Add `extract_structured_rows` to `GRID_TOOLS`. This is the only new tool the orchestrator sees.

```typescript
export const extractStructuredRowsTool: AgentTool = {
  definition: {
    name: 'extract_structured_rows',
    description:
      'Extracts structured multi-row data from a research paper into the active grid. ' +
      'Automatically infers row structure from the grid column order. ' +
      'Handles one-to-many row relationships, noise filtering, and column scoping. ' +
      'Use this for any structured tabular extraction task from a document.',
    parameters: {
      type: 'object',
      properties: {
        paperId: {
          type: 'string',
          description: 'Paper ID, DOI, or title. Defaults to the active paper.',
        },
        resetContract: {
          type: 'boolean',
          description:
            'Set true to re-infer the row structure from the current column layout, ' +
            'ignoring any previously saved contract. Use when columns have been reordered or changed.',
        },
      },
      required: [],
    },
  },
  execute: async (args, context) => {
    // 1. Load grid schema (ordered columns)
    // 2. Load or infer Schema Contract
    // 3. Load paper text via paper_read_full_context logic
    // 4. Call runExtractionSubAgent(...)
    // 5. Save contract to localStorage
    // 6. Return summary for orchestrator to narrate
  },
};
```

The **orchestrator agent then narrates** the result in natural language:

> *"I treated each **[Phage Name × Host Bacterial Species]** pair as one row — your two leftmost entity columns. Extracted **6 rows** from this paper (2 phages × 3 hosts). Phage-level properties like Genome Size are duplicated across host rows. Let me know if the row grouping should be different."*

The narration is produced by the orchestrator naturally from the tool's return payload — no hardcoded strings in the tool itself.

---

### Component 5 — Registry

---

#### [MODIFY] `src/agent/tools/registry.ts`

`extractStructuredRowsTool` is imported and registered as part of `GRID_TOOLS` — no separate registration needed.

#### [MODIFY] `src/agent/strategies/LocalIterativeStrategy.ts`

`extract_structured_rows` is **not filtered** for local models. The sub-agent call handles context internally; the orchestrator tool is lightweight.

---

## Staged Implementation Tasks

### Stage 1 — Types + Inference (no LLM, fully testable)
- [ ] Add `ExtractionSchemaContract` to `src/types/agent.ts`
- [ ] Create `src/services/schemaContractService.ts`
  - `inferContractFromColumns()` with identifier-token heuristic
  - `loadSchemaContract()` / `saveSchemaContract()` / `clearSchemaContract()`
- [ ] Manually verify inference output against the CSV example columns

### Stage 2 — Extraction Sub-Agent
- [ ] Create `src/agent/extractionSubAgent.ts`
  - Generalized prompt builder (schema contract → text, no domain words)
  - Single LLM call (reuse `sendGeminiWithTools` / `sendOpenAiCompatibleWithTools` in no-tool mode)
  - `validateRows()` deterministic validator
  - Retry loop (max 2, appends errors to prompt)

### Stage 3 — Orchestrator Tool
- [ ] Add `extractStructuredRowsTool` to `src/agent/tools/gridTools.ts`
- [ ] Add to `GRID_TOOLS` export array
- [ ] Wire `runExtractionSubAgent` inside `execute`
- [ ] Return structured summary payload for orchestrator narration

### Stage 4 — Integration Testing
- [ ] **Frontier (Gemini/Claude)**: set contract, "extract from this paper" → verify row count, noise filtering, entity column duplication
- [ ] **Local (Ollama)**: same test → monitor JSON reliability → confirm retry kicks in on parse error
- [ ] **Column reorder test**: add a column, set `resetContract: true` → verify new contract inferred
- [ ] `tsc -b && vite build` — clean production build

---

## Verification Plan

### Type Check
```powershell
cd d:\Codes\GitHub\asma-workspace\LitSift_v2
npx tsc -b --noEmit
```

### Manual Verification Steps

1. **Inference accuracy**: Open a table with columns matching the CSV example. Ask the agent `"extract data from this paper"`. Confirm it narrates `"Phage Name × Host Bacterial Species"` as the row key without being asked.

2. **Noise filtering**: Use a paper that mentions 5 phages but only tests 2. Confirm exactly 2 × N host rows appear — not 5.

3. **Entity column duplication**: Confirm genome size, taxonomy etc. repeat correctly across host rows for the same phage.

4. **Local model JSON retry**: Use a local model (Ollama). If extraction succeeds first try — log it. If it fails → confirm retry fires with error appended and second attempt succeeds.

5. **`resetContract`**: Reorder columns, call extraction with `resetContract: true`. Confirm new row key inferred from new order.
