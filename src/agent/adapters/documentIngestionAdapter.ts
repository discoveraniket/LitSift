/**
 * Document Ingestion Adapter
 *
 * Decoupled, modular adapter for resolving document sources for structured extraction:
 * - Direct raw PDF base64 ingestion for multimodal frontier models (Google Gemini)
 *   without creating companion markdown files or polluting the workspace.
 * - Semantic text / markdown / LLM context ingestion for text-based models (NIM, Ollama, OpenRouter).
 * - PDF.js text extraction as the final, memory-only fallback for local models without companion text.
 */

import type { ManifestPaperEntry } from '../../services/fileSystemService';
import { normalizePaperKey } from '../../utils/paperReaderUtils';
import { normalizeScientificTextForLlm } from '../../utils/latexNormalization';
import { agentLogger } from '../telemetry/logger';
import { setStatusBarMessage } from '../../components/layout/StatusBar';
import { extractPdfText } from '../../utils/pdfTextExtractor';

export type ExtractionDocumentSource =
  | {
      kind: 'text';
      text: string;
      sourceDescription: string;
    }
  | {
      kind: 'pdf_base64';
      base64: string;
      mimeType: 'application/pdf';
      filename: string;
      sizeBytes: number;
    };

export interface ResolveDocumentSourceOptions {
  handle: FileSystemDirectoryHandle;
  paperBase: string;
  resolvedPaper?: ManifestPaperEntry | null;
  provider: 'gemini' | 'openai-compatible' | string;
  isLocalModel: boolean;
}

export interface ResolveDocumentSourceResult {
  success: boolean;
  source?: ExtractionDocumentSource;
  error?: string;
}

const MAX_GEMINI_INLINE_PDF_BYTES = 20 * 1024 * 1024; // 20 MB API limit

/**
 * Fast, chunked ArrayBuffer to Base64 encoder for binary document transfer.
 */
export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const len = bytes.byteLength;
  const chunkSize = 8192;
  for (let i = 0; i < len; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, len));
    binary += String.fromCharCode.apply(null, chunk as unknown as number[]);
  }
  return btoa(binary);
}

/**
 * Traverses relative directory paths on a FileSystemDirectoryHandle with resilient
 * filename matching for space/hyphen differences between filesystem and manifest.
 */
async function readRelativeFile(
  root: FileSystemDirectoryHandle,
  relativePath: string,
): Promise<File | null> {
  try {
    const parts = relativePath.replace(/\\/g, '/').split('/').filter(Boolean);
    const fileName = parts.pop();
    if (!fileName) return null;

    let dir = root;
    for (const part of parts) {
      dir = await dir.getDirectoryHandle(part);
    }

    // 1. Try direct exact match first
    try {
      const fileHandle = await dir.getFileHandle(fileName);
      return await fileHandle.getFile();
    } catch {
      // Direct lookup failed; fall through to resilient scan
    }

    // 2. Resilient entry scan fallback (matching normalized key WITH identical file extension)
    // IMPORTANT: File extension must match so that a request for .md or .llm.txt never
    // erroneously resolves a binary .pdf file, which would cause raw binary garbage to be read as text.
    const targetExtMatch = fileName.match(/\.([a-z0-9]+)$/i);
    const targetExt = targetExtMatch ? targetExtMatch[1].toLowerCase() : '';
    const targetKey = normalizePaperKey(fileName);

    const iterableDir = dir as unknown as {
      entries?: () => AsyncIterable<[string, FileSystemHandle]>;
    };
    if (typeof iterableDir.entries === 'function') {
      for await (const [entryName, entryHandle] of iterableDir.entries()) {
        if (entryHandle.kind === 'file') {
          const entryExtMatch = entryName.match(/\.([a-z0-9]+)$/i);
          const entryExt = entryExtMatch ? entryExtMatch[1].toLowerCase() : '';
          if (
            entryExt === targetExt &&
            normalizePaperKey(entryName) === targetKey
          ) {
            return await (entryHandle as FileSystemFileHandle).getFile();
          }
        }
      }
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Extracts up to ~1,500 chars right before References/Bibliography (or the end of text)
 * so author/correspondence/ORCID blocks at the end of an article are also captured.
 */
function extractPreReferencesTailSnippet(
  raw: string,
  headEndIndex: number,
): string {
  const refMatch =
    /^\s*#{1,6}\s+(?:references|bibliography|literature cited|works cited)\b/im.exec(
      raw,
    );
  const tailEnd =
    refMatch && refMatch.index > headEndIndex ? refMatch.index : raw.length;
  const tailStart = Math.max(headEndIndex, tailEnd - 1500);
  if (tailEnd - tailStart < 80) return '';
  return raw.slice(tailStart, tailEnd).trim();
}

/**
 * Loads a compact leading front-matter excerpt (before Abstract/Introduction or page 1)
 * plus a ~1,500-char pre-References tail excerpt for DOI sniffing and author metadata extraction.
 */
export async function loadPaperFrontMatterSnippet(options: {
  handle: FileSystemDirectoryHandle;
  paperBase: string;
  resolvedPaper?: ManifestPaperEntry | null;
}): Promise<string> {
  const { handle, paperBase, resolvedPaper } = options;

  const mdCandidates = [
    resolvedPaper?.mdPath,
    `markdown/${paperBase}.md`,
    `papers/${paperBase}.md`,
    `${paperBase}.md`,
  ].filter((p): p is string => Boolean(p));

  for (const path of [...new Set(mdCandidates)]) {
    const file = await readRelativeFile(handle, path);
    if (!file) continue;
    try {
      const raw = await file.text();
      if (!raw.trim()) continue;
      // Strip YAML frontmatter delimiter block if huge, keeping first ~3500 chars
      const bodyStart = raw.startsWith('---') ? raw.indexOf('\n---', 3) : -1;
      const headEnd = bodyStart !== -1 ? bodyStart + 3500 : 3500;
      const head =
        bodyStart !== -1
          ? `${raw.slice(0, bodyStart + 4)}\n${raw.slice(bodyStart + 4, headEnd)}`
          : raw.slice(0, headEnd);
      const tail = extractPreReferencesTailSnippet(raw, headEnd);
      const combined = tail
        ? `${head.trim()}\n\n[...]\n\n${tail}`
        : head.trim();
      return normalizeScientificTextForLlm(combined);
    } catch {
      // Continue trying fallback candidates
    }
  }

  // Fallback to page 1 of MinerU JSON if present
  const mineruPath =
    resolvedPaper?.mineruJsonPath ||
    (resolvedPaper?.id
      ? `.litsift/data/${resolvedPaper.id}.mineru.json`
      : undefined);
  if (mineruPath) {
    const mineruFile = await readRelativeFile(handle, mineruPath);
    if (mineruFile) {
      try {
        const parsed = JSON.parse(await mineruFile.text()) as {
          pages?: Array<{ blocks?: Array<{ content?: string }> }>;
        };
        const firstPage = (parsed.pages?.[0]?.blocks || [])
          .map((b) => b.content || '')
          .filter(Boolean)
          .join('\n\n')
          .slice(0, 3500)
          .trim();
        if (firstPage) return normalizeScientificTextForLlm(firstPage);
      } catch {
        // Ignore malformed mineru json
      }
    }
  }

  return '';
}

/**
 * Resolves the appropriate document source for an extraction task based on
 * available workspace files and the active model provider capabilities.
 */
export async function resolvePaperDocumentSource(
  options: ResolveDocumentSourceOptions,
): Promise<ResolveDocumentSourceResult> {
  const { handle, paperBase, resolvedPaper, provider, isLocalModel } = options;
  const paperTitle = resolvedPaper?.title || paperBase;

  // 1. Check for pre-existing semantic text contexts (.llm.txt or companion markdown)
  const textCandidates = [
    resolvedPaper?.llmPath,
    `.litsift/llm/${paperBase}.llm.txt`,
    resolvedPaper?.id ? `.litsift/llm/${resolvedPaper.id}.llm.txt` : undefined,
    resolvedPaper?.mdPath,
    `markdown/${paperBase}.md`,
    `papers/${paperBase}.md`,
    `${paperBase}.md`,
    `papers/${paperBase}.txt`,
    `${paperBase}.txt`,
  ].filter((p): p is string => Boolean(p));

  for (const path of [...new Set(textCandidates)]) {
    const file = await readRelativeFile(handle, path);
    if (file) {
      try {
        const text = await file.text();
        if (text && text.trim().length >= 100) {
          return {
            success: true,
            source: {
              kind: 'text',
              text: normalizeScientificTextForLlm(text),
              sourceDescription: path,
            },
          };
        }
      } catch {
        // Continue searching other candidates
      }
    }
  }

  // 2. If no text context exists, check if raw PDF exists in workspace
  const pdfCandidates = [
    resolvedPaper?.pdfPath,
    `${paperBase}.pdf`,
    `papers/${paperBase}.pdf`,
  ].filter((p): p is string => Boolean(p));

  let pdfFile: File | null = null;
  for (const path of [...new Set(pdfCandidates)]) {
    pdfFile = await readRelativeFile(handle, path);
    if (pdfFile) break;
  }

  if (pdfFile) {
    // 3. Provider Capabilities Gate
    if (provider === 'gemini') {
      if (pdfFile.size > MAX_GEMINI_INLINE_PDF_BYTES) {
        return {
          success: false,
          error: `PDF file "${pdfFile.name}" (${(pdfFile.size / (1024 * 1024)).toFixed(1)}MB) exceeds the 20MB inline multimodal limit for direct Gemini extraction.`,
        };
      }

      const pdfBuffer = await pdfFile.arrayBuffer();
      const base64 = arrayBufferToBase64(pdfBuffer);

      // Invariant: Do NOT generate or write markdown files to disk.
      return {
        success: true,
        source: {
          kind: 'pdf_base64',
          base64,
          mimeType: 'application/pdf',
          filename: pdfFile.name,
          sizeBytes: pdfFile.size,
        },
      };
    }
    if (!isLocalModel) {
      return {
        success: false,
        error: `Paper "${paperTitle}" only exists as a raw PDF, but the active provider (${provider}) requires text. Add a companion Markdown/text file or switch to Google Gemini for direct PDF input.`,
      };
    }

    const pdfBuffer = await pdfFile.arrayBuffer();
    const extractionMessage = `PDF.js is extracting text from "${pdfFile.name}" as the final local-model fallback.`;
    agentLogger.info('PDF', extractionMessage);
    setStatusBarMessage(extractionMessage, {
      kind: 'loading',
      duration: 0,
      actionTarget: 'output',
    });

    try {
      const text = await extractPdfText(pdfBuffer, (pageNumber, pageCount) => {
        if (
          pageNumber !== 1 &&
          pageNumber % 10 !== 0 &&
          pageNumber !== pageCount
        )
          return;
        const progressMessage = `PDF.js text extraction for "${pdfFile.name}": page ${pageNumber}/${pageCount}.`;
        agentLogger.info('PDF', progressMessage);
        setStatusBarMessage(progressMessage, {
          kind: 'loading',
          duration: 0,
          actionTarget: 'output',
        });
      });

      agentLogger.info(
        'PDF',
        `PDF.js extracted ${text.length} characters from "${pdfFile.name}".`,
      );
      setStatusBarMessage(`PDF text ready for "${paperTitle}".`, {
        kind: 'success',
        duration: 5000,
        actionTarget: 'output',
      });
      return {
        success: true,
        source: {
          kind: 'text',
          text: normalizeScientificTextForLlm(text),
          sourceDescription: `${pdfFile.name} (PDF.js text extraction)`,
        },
      };
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      agentLogger.error(
        'PDF',
        `PDF.js could not extract text from "${pdfFile.name}": ${detail}`,
      );
      setStatusBarMessage('PDF text extraction failed · Check Output', {
        kind: 'error',
        duration: 0,
        actionTarget: 'output',
      });
      return {
        success: false,
        error: `Could not extract usable text from "${pdfFile.name}": ${detail} Use Google Gemini for direct PDF input or add a companion Markdown/text file.`,
      };
    }
  }

  return {
    success: false,
    error: `Could not find PDF or text file for paper "${paperTitle}" in the workspace.`,
  };
}
