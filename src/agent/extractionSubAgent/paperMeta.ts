import type { ResolvedModelTarget } from '../../types/agent';
import type { ExtractionDocumentSource } from '../adapters/documentIngestionAdapter';
import { callLlmForJson } from './llmClient';
import { parseExtractionPayload } from './jsonParser';

/**
 * Lightweight single-call LLM extraction for unresolved paper-level metadata
 * (Corresponding Author, Author Email, Author Institution, Author ORCID, etc.)
 * used when backfilling existing grid rows without re-extracting scientific data.
 */
export async function extractPaperMetaOnly(options: {
  documentSource: ExtractionDocumentSource;
  frontMatterHint?: string;
  unresolvedMetadataColumns: string[];
  target: ResolvedModelTarget;
  signal?: AbortSignal;
}): Promise<{
  paperMeta: Record<string, string>;
  paperMetaEvidence: Record<string, string>;
}> {
  if (options.unresolvedMetadataColumns.length === 0) {
    return { paperMeta: {}, paperMetaEvidence: {} };
  }

  let excerpt = options.frontMatterHint?.trim() || '';
  if (!excerpt && options.documentSource.kind === 'text') {
    const raw = options.documentSource.text;
    if (raw.length > 5500) {
      excerpt = `${raw.slice(0, 4000).trim()}\n\n[...]\n\n${raw.slice(-1500).trim()}`;
    } else {
      excerpt = raw;
    }
  }

  const docPart =
    options.documentSource.kind === 'pdf_base64'
      ? '[The document PDF is attached. Inspect the front matter, correspondence footnotes, and end-of-article author notes.]'
      : `Front Matter & Author Notes Excerpt:\n${excerpt}`;

  const prompt = `Extract only these paper-level bibliographic metadata columns: ${options.unresolvedMetadataColumns.join(' | ')}
  
Rules:
- Output ONLY a valid JSON object — no markdown fences or commentary.
- Set any field not found in the paper to "Not reported".
- For every populated field, include a supporting verbatim quote in "_paperMetaEvidence".

Output format:
{
  "_paperMeta": { "<column name>": "<value or Not reported>" },
  "_paperMetaEvidence": { "<column name>": "<verbatim quote>" }
}

${docPart}`;

  const result = await callLlmForJson(prompt, {
    target: options.target,
    pdfBase64:
      options.documentSource.kind === 'pdf_base64'
        ? options.documentSource.base64
        : undefined,
    signal: options.signal,
  });

  const parsed = parseExtractionPayload(result.content);
  return {
    paperMeta: parsed.paperMeta,
    paperMetaEvidence: parsed.paperMetaEvidence,
  };
}
