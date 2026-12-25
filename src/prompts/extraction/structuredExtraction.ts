/**
 * Structured Data Extraction Prompt.
 * Domain-agnostic prompt built dynamically from the ExtractionSchemaContract.
 * Used by the ExtractionSubAgent for multi-row structured data extraction from research papers.
 */

import type { ExtractionSchemaContract } from '../../types/agent';
import type { ExtractionDocumentSource } from '../../agent/adapters/documentIngestionAdapter';

export interface StructuredExtractionPromptParams {
  contract: ExtractionSchemaContract;
  documentSource: ExtractionDocumentSource;
  paperDoi?: string;
  unresolvedMetadataColumns?: string[];
  frontMatterHint?: string;
  priorSyntaxError?: string;
  guidance?: string;
}

/**
 * Builds a generalized, domain-agnostic extraction prompt from the schema
 * contract. No examples, no domain keywords, no micro-instructions.
 * The contract carries all structural intent.
 */
export function buildStructuredExtractionPrompt({
  contract,
  documentSource,
  paperDoi,
  unresolvedMetadataColumns,
  frontMatterHint,
  priorSyntaxError,
  guidance,
}: StructuredExtractionPromptParams): string {
  const rowKeyStr = contract.rowKey.join(' + ');
  const allColsStr = contract.allColumns.join(' | ');
  const hasMetaFallback = Boolean(
    unresolvedMetadataColumns && unresolvedMetadataColumns.length > 0,
  );
  const metaColsStr = unresolvedMetadataColumns?.join(' | ') || '';

  const errorBlock = priorSyntaxError?.trim()
    ? `\nYour previous output could not be parsed as complete valid JSON (${priorSyntaxError.trim()}). Output ONLY complete, syntactically valid JSON with no truncation, markdown fences, or commentary.\n`
    : '';

  const guidanceBlock = guidance?.trim()
    ? `\n<orchestrator_guidance>\n${guidance.trim()}\n</orchestrator_guidance>\n`
    : '';

  const frontMatterSection = frontMatterHint?.trim()
    ? `<front_matter_excerpt>\n${frontMatterHint.trim()}\n</front_matter_excerpt>\n\n`
    : '';

  const docContext =
    documentSource.kind === 'pdf_base64'
      ? `${frontMatterSection}Document:\n[The complete document is provided as the attached PDF file. Extract data directly from the PDF pages.]`
      : `${frontMatterSection}Document:\n${documentSource.text}`;

  const doiInstruction = !paperDoi
    ? '- Locate the document\'s canonical DOI (e.g. 10.xxxx/yyyy) from the front matter, header, or footer, and include it as "_doi": "<canonical DOI>" on each row object.\n'
    : '';
  const granularityInstruction =
    contract.granularityMode === 'one_per_primary'
      ? `- Row granularity: Consolidate related observations for each primary entity (${contract.rowKey[0] || 'primary entity'}) into one summary row rather than splitting across secondary keys.\n`
      : `- Row granularity: Emit one separate row object for every unique [${rowKeyStr}] combination with actual reported data; do NOT merge multiple distinct key entities into one concatenated row.\n`;
  const multiValueInstruction =
    '- Multi-value cells: When a single cell contains multiple distinct items, conditions, or observations, format them as bullet-separated lines using escaped newlines in JSON (e.g. "• Item 1\\n• Item 2") rather than semicolons or commas.\n';

  if (hasMetaFallback) {
    return `You are a structured data extraction engine.

Extract rows and unresolved paper-level metadata from the document that match the schema. Output ONLY a valid JSON object — no markdown fences, no commentary, no explanation.
${errorBlock}${guidanceBlock}
Schema:
- Paper-level metadata columns (extract once in "_paperMeta"): ${metaColsStr}
- Observation row columns (in order): ${allColsStr}
- A unique row is identified by: ${rowKeyStr}
${granularityInstruction}${multiValueInstruction}${doiInstruction}- For "_paperMeta": include ONLY these exact keys [${metaColsStr}] using exact values from the front matter, affiliation notes, correspondence footnotes, or header/footer. Do not add extra keys. Set any unavailable field to "Not Reported".
- For "_paperMetaEvidence": include verbatim supporting quotes ONLY for populated "_paperMeta" fields; omit keys whose value is "Not Reported" (use {} if none are populated).
- Only extract rows for entities that have actual reported or measured data in the document. Entities that are merely mentioned, cited, or compared do not produce rows.
- For each cell, extract the actual reported value, word, or line from the paper; return "Not Reported" when it is actually not present in the paper. Never leave cells as empty strings "". Never omit a column key.
- _evidence must be an object keyed by exact column name. For each actual reported data value, provide a verbatim document quote that supports that specific cell. Values marked "Not Reported" do not need evidence quotes. Do not paraphrase or invent quotes.

Output format — a single JSON object:
{
  "_paperMeta": { "<metadata column name>": "<extracted value or Not Reported>" },
  "_paperMetaEvidence": { "<populated metadata column name>": "<verbatim quote supporting that field>" },
  "rows": [
    {
      ${!paperDoi ? '"_doi": "<canonical DOI or Not Reported>",\n      ' : ''}"data": { "<column name>": "<extracted value or Not Reported>" },
      "_evidence": { "<column name>": "<verbatim quote supporting that cell>" }
    }
  ]
}

${docContext}`;
  }

  return `You are a structured data extraction engine.

Extract rows from the document that match the schema. Output ONLY a valid JSON object — no markdown fences, no commentary, no explanation.
${errorBlock}${guidanceBlock}
Schema:
- Columns (in order): ${allColsStr}
- A unique row is identified by: ${rowKeyStr}
${granularityInstruction}${multiValueInstruction}${doiInstruction}- Only extract rows for entities that have actual reported or measured data in the document. Entities that are merely mentioned, cited, or compared do not produce rows.
- For each cell, extract the actual reported value, word, or line from the paper; return "Not Reported" when it is actually not present in the paper. Never leave cells as empty strings "". Never omit a column key.
- _evidence must be an object keyed by exact column name. For each actual reported data value, provide a verbatim document quote that supports that specific cell. Values marked "Not Reported" do not need evidence quotes. Do not paraphrase or invent quotes.

Output format — a single JSON object containing "rows" (one object per unique ${rowKeyStr} combination with actual data):
{
  "rows": [
    {
      ${!paperDoi ? '"_doi": "<canonical DOI or Not Reported>",\n      ' : ''}"data": { "<column name>": "<extracted value or Not Reported>" },
      "_evidence": { "<column name>": "<verbatim quote supporting that cell>" }
    }
  ]
}

${docContext}`;
}
