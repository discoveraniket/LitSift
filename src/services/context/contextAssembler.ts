/**
 * Context Assembler (Layers 2 + 3 + Turn Deduplication).
 * Materializes staged context items into prompt blocks and multimodal parts,
 * deduplicating against prior turns in the same chat session to preserve prefix caches
 * and prevent redundant TPM consumption.
 */

import type { ResolvedModelTarget } from '../../types/agent';
import type { ContextPill } from '../../types/chat';
import type {
  AmbientContextSnapshot,
  BuiltTurnContext,
  StagedContextItem,
  TurnAttachmentRecord,
} from '../../types/context';
import { resolvePaperDocumentSource } from '../../agent/adapters/documentIngestionAdapter';
import {
  readOrCreateWorkspaceManifest,
  type ManifestPaperEntry,
} from '../fileSystemService';
import {
  loadActiveGridState,
  type GridColumn,
  type GridRow,
} from '../gridStateService';
import { normalizeDoi } from '../doiMetadataService';
import {
  getPaperFileBase,
  normalizePaperKey,
} from '../../utils/paperReaderUtils';
import { projectGridRowsForLlm } from '../../utils/gridRowProjection';
import { formatAmbientPointersBlock } from './contextSnapshotService';
import {
  computeSafeContextBudget,
  estimatePdfTokens,
  estimateTextTokens,
  formatTokensShort,
} from './tokenBudget';

function simpleHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

async function readWorkspaceRelativeText(
  root: FileSystemDirectoryHandle,
  relPath: string,
): Promise<string | null> {
  try {
    const parts = relPath.split('/').filter(Boolean);
    const name = parts.pop();
    if (!name) return null;
    let dir = root;
    for (const seg of parts) {
      dir = await dir.getDirectoryHandle(seg);
    }
    const fh = await dir.getFileHandle(name);
    const file = await fh.getFile();
    return await file.text();
  } catch {
    return null;
  }
}

function findRelatedGridRows(
  rows: GridRow[],
  columns: GridColumn[],
  paper?: AmbientContextSnapshot['activePaper'],
): GridRow[] {
  if (!paper || rows.length === 0) return [];
  const targetDoi = paper.doi ? normalizeDoi(paper.doi).toLowerCase() : '';
  const targetBase = paper.fileBase.trim().toLowerCase();
  const targetTitleKey = normalizePaperKey(paper.title);

  const doiColIds = columns
    .filter((c) => c.type === 'doi' || c.name.toLowerCase().includes('doi'))
    .map((c) => c.id);
  const titleColIds = columns
    .filter(
      (c) =>
        c.name.toLowerCase().includes('title') ||
        c.name.toLowerCase().includes('paper'),
    )
    .map((c) => c.id);

  return rows.filter((row) => {
    // 1. Check provenance links first
    if (row._provenance) {
      for (const anchor of Object.values(row._provenance)) {
        if (!anchor) continue;
        if (
          targetDoi &&
          anchor.doi &&
          normalizeDoi(anchor.doi).toLowerCase() === targetDoi
        ) {
          return true;
        }
        if (anchor.fileBase && anchor.fileBase.toLowerCase() === targetBase) {
          return true;
        }
      }
    }
    // 2. Check DOI columns
    if (targetDoi) {
      for (const colId of doiColIds) {
        const val = String(row[colId] ?? '').trim();
        if (val && normalizeDoi(val).toLowerCase() === targetDoi) return true;
      }
    }
    // 3. Check title / paper columns
    for (const colId of titleColIds) {
      const val = String(row[colId] ?? '').trim();
      if (!val) continue;
      if (
        val.toLowerCase() === targetBase ||
        normalizePaperKey(val) === targetTitleKey
      ) {
        return true;
      }
    }
    return false;
  });
}

function findManifestPaperEntry(
  papers: ManifestPaperEntry[],
  fileBase: string,
  doi?: string,
): ManifestPaperEntry | undefined {
  const lowerBase = fileBase.toLowerCase();
  const lowerDoi = doi ? normalizeDoi(doi).toLowerCase() : '';
  return papers.find((p) => {
    if (lowerDoi && p.doi && normalizeDoi(p.doi).toLowerCase() === lowerDoi)
      return true;
    const pdfBase = p.pdfPath ? getPaperFileBase(p.pdfPath).toLowerCase() : '';
    const mdBase = p.mdPath ? getPaperFileBase(p.mdPath).toLowerCase() : '';
    return (
      pdfBase === lowerBase ||
      mdBase === lowerBase ||
      p.id.toLowerCase() === lowerBase
    );
  });
}

export async function assembleTurnContext(options: {
  snapshot: AmbientContextSnapshot;
  stagedItems: StagedContextItem[];
  target: ResolvedModelTarget;
  workspaceDirHandle?: FileSystemDirectoryHandle | null;
  priorAttachmentRecords?: TurnAttachmentRecord[];
  currentTurnIndex?: number;
}): Promise<BuiltTurnContext> {
  const {
    snapshot,
    stagedItems,
    target,
    workspaceDirHandle,
    priorAttachmentRecords = [],
    currentTurnIndex = 1,
  } = options;

  const budget = computeSafeContextBudget(target);
  const ambientText = formatAmbientPointersBlock(snapshot);
  const attachmentTextBlocks: string[] = [];
  const attachmentPdfParts: Array<{
    base64: string;
    mimeType: 'application/pdf';
    filename: string;
  }> = [];
  const contextPills: ContextPill[] = [];
  const attachmentRecords: TurnAttachmentRecord[] = [];

  let usedAttachmentTokens = 0;

  let manifestPapers: ManifestPaperEntry[] = [];
  if (
    workspaceDirHandle &&
    stagedItems.some(
      (s) => !s.excluded && s.kind === 'paper' && s.mode === 'full',
    )
  ) {
    try {
      const manifest = await readOrCreateWorkspaceManifest(workspaceDirHandle);
      manifestPapers = Object.values(manifest.papers || {});
    } catch {
      manifestPapers = [];
    }
  }

  for (const item of stagedItems) {
    if (item.excluded) continue;

    if (item.mode === 'reference') {
      contextPills.push({
        id: item.id,
        label: item.label,
        icon: item.kind === 'grid' ? 'grid' : 'paper',
        mode: 'reference',
      });
      continue;
    }

    // --- Full Paper Attachment ---
    if (item.kind === 'paper' && item.fileBase && workspaceDirHandle) {
      const resolvedPaper = findManifestPaperEntry(
        manifestPapers,
        item.fileBase,
        item.doi,
      );
      const docRes = await resolvePaperDocumentSource({
        handle: workspaceDirHandle,
        paperBase: item.fileBase,
        resolvedPaper,
        provider: target.provider,
        isLocalModel: target.tier === 'local',
      });

      if (!docRes.success || !docRes.source) {
        contextPills.push({
          id: item.id,
          label: item.label,
          icon: 'paper',
          mode: 'reference',
        });
        continue;
      }

      const src = docRes.source;
      const itemTokens =
        src.kind === 'text'
          ? estimateTextTokens(src.text)
          : estimatePdfTokens(src.sizeBytes);
      const contentHash =
        src.kind === 'text'
          ? simpleHash(
              `text:${item.fileBase}:${src.text.length}:${src.text.slice(0, 128)}`,
            )
          : simpleHash(`pdf:${item.fileBase}:${src.sizeBytes}:${src.filename}`);

      const priorMatch = priorAttachmentRecords.find(
        (r) =>
          r.id === item.id &&
          r.contentHash === contentHash &&
          r.mode === 'full',
      );

      if (priorMatch) {
        attachmentTextBlocks.push(
          `[Context Attachment "${item.label}" (${item.fileBase}) was already provided verbatim in Turn #${priorMatch.turnIndex} of this session — reuse that content directly.]`,
        );
        contextPills.push({
          id: item.id,
          label: item.label,
          icon: 'paper',
          mode: 'full',
          tokensLabel: 'cached',
        });
        continue;
      }

      if (usedAttachmentTokens + itemTokens > budget.maxAttachmentTokens) {
        attachmentTextBlocks.push(
          `[Context Attachment "${item.label}" (~${formatTokensShort(itemTokens)} tok) skipped from inline attachment to stay within the ${formatTokensShort(budget.maxAttachmentTokens)}-token attachment budget. Use paper tools to inspect sections on demand.]`,
        );
        contextPills.push({
          id: item.id,
          label: item.label,
          icon: 'paper',
          mode: 'reference',
        });
        continue;
      }

      usedAttachmentTokens += itemTokens;
      attachmentRecords.push({
        id: item.id,
        contentHash,
        turnIndex: currentTurnIndex,
        mode: 'full',
      });

      if (src.kind === 'pdf_base64') {
        attachmentPdfParts.push({
          base64: src.base64,
          mimeType: 'application/pdf',
          filename: src.filename,
        });
        attachmentTextBlocks.push(
          `[Attached Active Paper PDF: "${item.label}" (fileBase: "${item.fileBase}", file: "${src.filename}") — raw PDF is attached to this turn.]`,
        );
      } else {
        attachmentTextBlocks.push(
          `<attached_paper fileBase="${item.fileBase}" title="${item.label}" source="${src.sourceDescription}">\n${src.text}\n</attached_paper>`,
        );
      }

      contextPills.push({
        id: item.id,
        label: item.label,
        icon: 'paper',
        mode: 'full',
        tokensLabel: formatTokensShort(itemTokens),
      });
      continue;
    }

    // --- Full Active Grid Attachment (Schema + Active-Paper-Related Rows Only) ---
    if (item.kind === 'grid') {
      const gridState = loadActiveGridState();
      const relatedRows = findRelatedGridRows(
        gridState.rows,
        gridState.columns,
        snapshot.activePaper,
      );
      const compactRows = projectGridRowsForLlm(
        relatedRows,
        gridState.columns,
        {
          includeQuotes: true,
        },
      );
      const serialized = JSON.stringify(compactRows, null, 2);
      const itemTokens = estimateTextTokens(serialized);
      const contentHash = simpleHash(
        `grid:${gridState.filePath || gridState.title}:${gridState.columns.map((c) => c.id).join(',')}:${serialized}`,
      );

      const priorMatch = priorAttachmentRecords.find(
        (r) =>
          r.id === item.id &&
          r.contentHash === contentHash &&
          r.mode === 'full',
      );

      if (priorMatch) {
        attachmentTextBlocks.push(
          `[Context Attachment "${item.label}" matching rows unchanged since Turn #${priorMatch.turnIndex}.]`,
        );
        contextPills.push({
          id: item.id,
          label: `${item.label} (${relatedRows.length} rows)`,
          icon: 'grid',
          mode: 'full',
          tokensLabel: 'cached',
        });
        continue;
      }

      if (usedAttachmentTokens + itemTokens <= budget.maxAttachmentTokens) {
        usedAttachmentTokens += itemTokens;
        attachmentRecords.push({
          id: item.id,
          contentHash,
          turnIndex: currentTurnIndex,
          mode: 'full',
        });

        if (compactRows.length > 0) {
          attachmentTextBlocks.push(
            `<attached_grid_rows title="${gridState.title}" matchingPaper="${snapshot.activePaper?.fileBase || 'none'}" matchingCount="${compactRows.length}" totalGridRows="${gridState.rows.length}">\n${serialized}\n</attached_grid_rows>`,
          );
        } else {
          attachmentTextBlocks.push(
            `[Active Grid "${gridState.title}" has ${gridState.rows.length} total row(s), 0 matching the currently active paper. Use grid_get_rows to inspect rows from other papers if needed.]`,
          );
        }

        contextPills.push({
          id: item.id,
          label: `${item.label} (${relatedRows.length} rows)`,
          icon: 'grid',
          mode: 'full',
          tokensLabel: formatTokensShort(itemTokens),
        });
      }
      continue;
    }

    // --- Manual Workspace File Attachment ---
    if (item.kind === 'file' && item.filePath && workspaceDirHandle) {
      const fileText = await readWorkspaceRelativeText(
        workspaceDirHandle,
        item.filePath,
      );
      if (fileText === null) {
        contextPills.push({
          id: item.id,
          label: item.label,
          icon: 'file',
          mode: 'reference',
        });
        continue;
      }

      const itemTokens = estimateTextTokens(fileText);
      const contentHash = simpleHash(
        `file:${item.filePath}:${fileText.length}:${fileText.slice(0, 128)}`,
      );
      const priorMatch = priorAttachmentRecords.find(
        (r) =>
          r.id === item.id &&
          r.contentHash === contentHash &&
          r.mode === 'full',
      );

      if (priorMatch) {
        attachmentTextBlocks.push(
          `[Context Attachment "${item.label}" (${item.filePath}) was already provided verbatim in Turn #${priorMatch.turnIndex} of this session — reuse that content directly.]`,
        );
        contextPills.push({
          id: item.id,
          label: item.label,
          icon: 'file',
          mode: 'full',
          tokensLabel: 'cached',
        });
        continue;
      }

      if (usedAttachmentTokens + itemTokens > budget.maxAttachmentTokens) {
        attachmentTextBlocks.push(
          `[Context Attachment "${item.label}" (~${formatTokensShort(itemTokens)} tok) skipped from inline attachment to stay within the ${formatTokensShort(budget.maxAttachmentTokens)}-token attachment budget.]`,
        );
        contextPills.push({
          id: item.id,
          label: item.label,
          icon: 'file',
          mode: 'reference',
        });
        continue;
      }

      usedAttachmentTokens += itemTokens;
      attachmentRecords.push({
        id: item.id,
        contentHash,
        turnIndex: currentTurnIndex,
        mode: 'full',
      });
      attachmentTextBlocks.push(
        `<attached_file path="${item.filePath}">\n${fileText}\n</attached_file>`,
      );
      contextPills.push({
        id: item.id,
        label: item.label,
        icon: 'file',
        mode: 'full',
        tokensLabel: formatTokensShort(itemTokens),
      });
    }
  }

  const estimatedTokens =
    estimateTextTokens(ambientText) +
    attachmentTextBlocks.reduce((acc, b) => acc + estimateTextTokens(b), 0) +
    attachmentPdfParts.reduce(
      (acc, p) =>
        acc + estimatePdfTokens(Math.floor((p.base64.length * 3) / 4)),
      0,
    );

  return {
    ambientText,
    attachmentTextBlocks,
    attachmentPdfParts,
    contextPills,
    attachmentRecords,
    estimatedTokens,
  };
}
