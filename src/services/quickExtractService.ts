/**
 * Direct Hybrid Extraction Service
 * Executes `extract_structured_rows` directly for 1-click UI actions while
 * syncing orientation turns into the active Chat session (even when closed)
 * and updating the bottom StatusBar with live progress/completion feedback.
 */

import type { ToolExecutionContext } from '../agent/tools/registry';
import {
  loadActiveGridState,
  saveActiveGridState,
  type GridColumn,
  type GridRow,
} from './gridStateService';
import {
  getActiveModelTarget,
  resolveExtractionTarget,
} from './modelConfigService';
import { setStatusBarMessage } from '../components/layout/StatusBar';
import type { ExtractionOutcomeStatus, RejectedSummary } from '../types/agent';
import type {
  ChatMessage,
  ChatSession,
  ContextPill,
  TimelineTurn,
} from '../types/chat';
import {
  readOrCreateWorkspaceManifest,
  writeDelimitedFileHandle,
  updatePaperInManifest,
  type ManifestPaperEntry,
} from './fileSystemService';
import {
  applyMetadataToRow,
  cacheLlmMetadataInManifest,
  getUnresolvedMetadataColumns,
  normalizeDoi,
  resolvePaperMetadataWithCache,
} from './doiMetadataService';
import { isMetadataColumn } from '../utils/gridOperations';
import { getPaperFileBase, normalizePaperKey } from '../utils/paperReaderUtils';
import { exportGridToDelimitedText } from '../utils/csvGridParser';
import type { ProvenanceAnchor } from './provenanceService';

const SESSIONS_STORAGE_KEY = 'litsift_chat_sessions_v1';
const ACTIVE_SESSION_STORAGE_KEY = 'litsift_active_session_id_v1';

export const CHAT_SESSIONS_UPDATED_EVENT = 'litsift-chat-sessions-updated';
export const CHAT_RUN_PROMPT_EVENT = 'litsift-chat-run-prompt';

export interface ActivePaperInfo {
  doi?: string;
  title?: string;
  fileBase: string;
}

export interface DirectExtractionResult {
  success: boolean;
  status?: ExtractionOutcomeStatus;
  insertedCount: number;
  targetFile: string;
  error?: string;
}

export interface QuickExtractState {
  isExtracting: boolean;
  extractingLabel: string | null;
  extractError: string | null;
}

let currentExtractState: QuickExtractState = {
  isExtracting: false,
  extractingLabel: null,
  extractError: null,
};

let activeAbortController: AbortController | null = null;
let activeRunId = 0;
const extractListeners = new Set<(state: QuickExtractState) => void>();

function updateExtractState(next: Partial<QuickExtractState>): void {
  currentExtractState = { ...currentExtractState, ...next };
  for (const listener of extractListeners) {
    listener(currentExtractState);
  }
}

export function getQuickExtractState(): QuickExtractState {
  return currentExtractState;
}

export function subscribeToQuickExtractState(
  listener: (state: QuickExtractState) => void,
): () => void {
  extractListeners.add(listener);
  return () => {
    extractListeners.delete(listener);
  };
}

export function clearQuickExtractError(): void {
  updateExtractState({ extractError: null });
}

/**
 * Cancels the currently running background extraction, if any.
 */
export function cancelDirectPaperExtraction(): void {
  if (!currentExtractState.isExtracting) return;
  const label = currentExtractState.extractingLabel;
  activeRunId += 1;

  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }

  updateExtractState({
    isExtracting: false,
    extractingLabel: null,
    extractError: null,
  });

  appendOrientationTurnToActiveSession(
    `Stopped extraction${label ? ` for "${label}"` : ''}.`,
    'complete',
  );
  setStatusBarMessage('Extraction stopped', {
    kind: 'info',
    duration: 3000,
  });
}

/**
 * Appends a compact orientation message directly into the active Chat session
 * in localStorage and notifies mounted `useChat` hooks (works even if Chat is closed).
 */
export function appendOrientationTurnToActiveSession(
  content: string,
  status: 'complete' | 'error' = 'complete',
  contextPills?: ContextPill[],
): void {
  if (typeof window === 'undefined') return;

  try {
    const rawSessions = localStorage.getItem(SESSIONS_STORAGE_KEY);
    let sessions: ChatSession[] = rawSessions
      ? (JSON.parse(rawSessions) as ChatSession[])
      : [];
    if (!Array.isArray(sessions) || sessions.length === 0) {
      const id = `session-${Date.now()}`;
      sessions = [
        {
          id,
          title: 'New Session',
          createdAt: Date.now(),
          updatedAt: Date.now(),
          turns: [],
        },
      ];
      localStorage.setItem(ACTIVE_SESSION_STORAGE_KEY, id);
    }

    const activeId =
      localStorage.getItem(ACTIVE_SESSION_STORAGE_KEY) || sessions[0].id;
    const targetSession =
      sessions.find((s) => s.id === activeId) || sessions[0];

    const turn: ChatMessage = {
      id: `msg-agent-sync-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'agent',
      role: 'assistant',
      content,
      contextPills,
      timestamp: Date.now(),
      status,
    };

    const updatedSessions = sessions.map((s) =>
      s.id === targetSession.id
        ? {
            ...s,
            updatedAt: Date.now(),
            turns: [...(s.turns || []), turn as unknown as TimelineTurn],
          }
        : s,
    );

    localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(updatedSessions));
    window.dispatchEvent(
      new CustomEvent(CHAT_SESSIONS_UPDATED_EVENT, {
        detail: {
          sessions: updatedSessions,
          activeSessionId: targetSession.id,
        },
      }),
    );
  } catch (err) {
    console.warn('Could not sync orientation turn to chat session:', err);
  }
}

/**
 * Opens the Chat sidebar and hands off a failed extraction to the main agent.
 */
export function handoffExtractionErrorToAgent(
  paper: ActivePaperInfo | null | undefined,
  errorMessage: string,
): void {
  if (typeof window === 'undefined') return;

  window.dispatchEvent(
    new CustomEvent('litsift-workbench-navigate', {
      detail: { target: 'chat_sidebar' },
    }),
  );

  const label = paper?.title || paper?.fileBase || 'the active paper';
  const prompt = `Direct data extraction failed for "${label}"${paper?.doi ? ` (DOI: ${paper.doi})` : ''}: ${errorMessage}. Please inspect the issue and complete the extraction.`;

  setTimeout(() => {
    window.dispatchEvent(
      new CustomEvent(CHAT_RUN_PROMPT_EVENT, {
        detail: { prompt },
      }),
    );
  }, 80);
}

/**
 * Executes `extract_structured_rows` directly for the active paper,
 * updating StatusBar and syncing orientation into Chat.
 */
export async function runDirectPaperExtraction(params: {
  workspaceDirHandle?: FileSystemDirectoryHandle | null;
  paperContext?: ActivePaperInfo | null;
  onRefreshWorkspace?: () => Promise<void> | void;
}): Promise<DirectExtractionResult> {
  const { workspaceDirHandle, paperContext, onRefreshWorkspace } = params;
  const paperLabel =
    paperContext?.title || paperContext?.fileBase || 'active paper';
  const gridTitle = loadActiveGridState().title || 'Data Grid';

  if (currentExtractState.isExtracting) {
    return {
      success: false,
      insertedCount: 0,
      targetFile: gridTitle,
      error: 'An extraction is already running.',
    };
  }

  const runId = ++activeRunId;
  const controller = new AbortController();
  activeAbortController = controller;

  updateExtractState({
    isExtracting: true,
    extractingLabel: paperLabel,
    extractError: null,
  });

  setStatusBarMessage(`Extracting "${paperLabel}"...`, {
    kind: 'loading',
    duration: 0,
  });

  const modelTarget = getActiveModelTarget();
  const context: ToolExecutionContext = {
    workspaceDirHandle,
    activePaperContext: paperContext || undefined,
    onRefreshWorkspace,
    modelTarget,
    signal: controller.signal,
  };

  try {
    const { extractStructuredRowsTool } = await import(
      '../agent/tools/gridTools'
    );
    const rawResult = await extractStructuredRowsTool.execute({}, context);

    if (runId !== activeRunId || controller.signal.aborted) {
      return { success: false, insertedCount: 0, targetFile: gridTitle };
    }

    const status = (
      typeof rawResult?.status === 'string'
        ? rawResult.status
        : rawResult?.success
          ? 'clean'
          : 'failed'
    ) as ExtractionOutcomeStatus;
    const insertedCount =
      typeof rawResult?.insertedCount === 'number'
        ? rawResult.insertedCount
        : 0;
    const rejectedCount =
      typeof rawResult?.rejectedCount === 'number'
        ? rawResult.rejectedCount
        : 0;
    const rejectedSummary = rawResult?.rejectedSummary as
      | RejectedSummary
      | undefined;
    const targetFile = loadActiveGridState().title || gridTitle;

    const orientationPills: ContextPill[] = [
      ...(paperContext?.fileBase
        ? [
            {
              id: `paper:${paperContext.fileBase}`,
              label: paperLabel,
              icon: 'paper' as const,
              mode: 'full' as const,
            },
          ]
        : []),
      {
        id: `grid:${targetFile}`,
        label: targetFile,
        icon: 'grid' as const,
        mode: 'reference' as const,
      },
    ];

    const formatRejectedHint = (summary?: RejectedSummary): string => {
      if (!summary || summary.samples.length === 0) return '';
      const first = summary.samples[0];
      const previewStr = Object.entries(first.entityPreview)
        .map(([k, v]) => `${k}: "${v}"`)
        .join(', ');
      return ` Example: ${previewStr ? `[${previewStr}] — ` : ''}${first.message}`;
    };

    if (status === 'clean') {
      updateExtractState({
        isExtracting: false,
        extractingLabel: null,
        extractError: null,
      });
      appendOrientationTurnToActiveSession(
        `Extracted ${insertedCount} row${insertedCount === 1 ? '' : 's'} from "${paperLabel}" into \`${targetFile}\` (status: \`done\`).`,
        'complete',
        orientationPills,
      );
      setStatusBarMessage(
        `Extracted ${insertedCount} row${insertedCount === 1 ? '' : 's'} into ${targetFile}`,
        {
          kind: 'success',
          duration: 4500,
          actionTarget: 'chat',
        },
      );
      return { success: true, status, insertedCount, targetFile };
    }

    if (status === 'partial') {
      updateExtractState({
        isExtracting: false,
        extractingLabel: null,
        extractError: null,
      });
      const detail = `${insertedCount} inserted, ${rejectedCount} quarantined (status: \`review\`).${formatRejectedHint(rejectedSummary)}`;
      appendOrientationTurnToActiveSession(
        `Partial extraction for "${paperLabel}" into \`${targetFile}\`: ${detail}`,
        'complete',
        orientationPills,
      );
      setStatusBarMessage(
        `Inserted ${insertedCount} row${insertedCount === 1 ? '' : 's'}; ${rejectedCount} quarantined · Review`,
        {
          kind: 'info',
          duration: 5500,
          actionTarget: 'chat',
        },
      );
      return { success: true, status, insertedCount, targetFile };
    }

    const errMsg =
      (typeof rawResult?.errorSummary === 'string' && rawResult.errorSummary) ||
      (typeof rawResult?.error === 'string' && rawResult.error) ||
      'Extraction did not insert any rows.';
    const detail = `${errMsg}${formatRejectedHint(rejectedSummary)}`;
    const needsReviewStatus =
      status === 'blocked_by_schema' || status === 'empty';

    updateExtractState({
      isExtracting: false,
      extractingLabel: null,
      extractError: needsReviewStatus ? null : errMsg,
    });
    appendOrientationTurnToActiveSession(
      needsReviewStatus
        ? `Extraction for "${paperLabel}" needs review (status: \`review\`, ${status}): ${detail}`
        : `Direct extraction for "${paperLabel}" failed: ${detail}`,
      'error',
      orientationPills,
    );
    setStatusBarMessage(
      needsReviewStatus
        ? `Extraction needs review (${status}) · Check Agent panel`
        : 'Extraction failed · Check Agent panel',
      {
        kind: needsReviewStatus ? 'info' : 'error',
        duration: 6000,
        actionTarget: 'chat',
      },
    );

    return {
      success: false,
      status,
      insertedCount: 0,
      targetFile,
      error: detail,
    };
  } catch (err) {
    if (runId !== activeRunId || controller.signal.aborted) {
      return { success: false, insertedCount: 0, targetFile: gridTitle };
    }

    const errMsg = err instanceof Error ? err.message : String(err);
    updateExtractState({
      isExtracting: false,
      extractingLabel: null,
      extractError: errMsg,
    });
    appendOrientationTurnToActiveSession(
      `Direct extraction for "${paperLabel}" threw an error: ${errMsg}`,
      'error',
    );
    setStatusBarMessage('Extraction error · Check Agent panel', {
      kind: 'error',
      duration: 6000,
      actionTarget: 'chat',
    });
    return {
      success: false,
      insertedCount: 0,
      targetFile: gridTitle,
      error: errMsg,
    };
  } finally {
    if (activeAbortController === controller) {
      activeAbortController = null;
    }
  }
}

function getRowPaperIdentity(
  row: GridRow,
  columns: GridColumn[],
  allPapers: ManifestPaperEntry[],
): {
  doi: string;
  fileBase: string;
  title: string;
  entry?: ManifestPaperEntry;
  groupKey: string;
} {
  let rowDoi = '';
  let rowTitle = '';
  let provFileBase = '';

  for (const col of columns) {
    const val = String(row[col.id] ?? '').trim();
    if (!val || val.toLowerCase() === 'not reported') continue;
    const lowerName = col.name.trim().toLowerCase();
    const lowerId = col.id.trim().toLowerCase();
    if (
      !rowDoi &&
      (col.type === 'doi' || lowerId === 'doi' || lowerName.includes('doi'))
    ) {
      rowDoi = normalizeDoi(val);
    }
    if (!rowTitle && (lowerId === 'title' || lowerName.includes('title'))) {
      rowTitle = val;
    }
  }

  if (row._provenance) {
    for (const anchor of Object.values(row._provenance)) {
      if (anchor?.fileBase && !provFileBase) provFileBase = anchor.fileBase;
      if (anchor?.doi && !rowDoi) rowDoi = normalizeDoi(anchor.doi);
    }
  }

  const entry = allPapers.find(
    (p) =>
      (provFileBase &&
        getPaperFileBase(p.pdfPath || p.id).toLowerCase() ===
          provFileBase.toLowerCase()) ||
      (rowDoi &&
        p.doi &&
        normalizeDoi(p.doi).toLowerCase() === rowDoi.toLowerCase()) ||
      (rowTitle &&
        p.title &&
        normalizePaperKey(p.title) === normalizePaperKey(rowTitle)),
  );

  const fileBase =
    provFileBase || (entry ? getPaperFileBase(entry.pdfPath || entry.id) : '');
  const doi = rowDoi || entry?.doi || '';
  const title = rowTitle || entry?.title || fileBase;
  const groupKey =
    entry?.id ||
    (doi
      ? `doi:${doi.toLowerCase()}`
      : fileBase
        ? `base:${fileBase}`
        : `title:${normalizePaperKey(title)}`);

  return { doi, fileBase, title, entry, groupKey };
}

/**
 * Populates blank bibliographic metadata cells (Corresponding Author, Author Email,
 * Author Institution, Author ORCID, Journal, etc.) on existing grid rows using
 * check-once Europe PMC resolution and lightweight front-matter LLM fallback.
 */
export async function runBackfillPaperMetadata(params: {
  workspaceDirHandle?: FileSystemDirectoryHandle | null;
  paperContext?: ActivePaperInfo | null;
}): Promise<{ success: boolean; updatedRows: number; error?: string }> {
  const { workspaceDirHandle, paperContext } = params;
  if (!workspaceDirHandle) {
    return {
      success: false,
      updatedRows: 0,
      error: 'Open a workspace folder first.',
    };
  }
  if (currentExtractState.isExtracting) {
    return {
      success: false,
      updatedRows: 0,
      error: 'An extraction or backfill task is already running.',
    };
  }

  const gridState = loadActiveGridState();
  const metadataCols = gridState.columns.filter((c) => isMetadataColumn(c));
  if (metadataCols.length === 0 || gridState.rows.length === 0) {
    return {
      success: false,
      updatedRows: 0,
      error: 'No rows or metadata columns to backfill.',
    };
  }

  const runId = ++activeRunId;
  const controller = new AbortController();
  activeAbortController = controller;

  updateExtractState({
    isExtracting: true,
    extractingLabel: 'metadata backfill',
    extractError: null,
  });
  setStatusBarMessage('Backfilling paper metadata...', {
    kind: 'loading',
    duration: 0,
  });

  try {
    const manifest = await readOrCreateWorkspaceManifest(workspaceDirHandle);
    const allPapers = Object.values(manifest.papers || {});

    const { resolvePaperDocumentSource, loadPaperFrontMatterSnippet } =
      await import('../agent/adapters/documentIngestionAdapter');
    const { extractPaperMetaOnly } = await import(
      '../agent/extractionSubAgent'
    );
    const { target: extractionTarget } = resolveExtractionTarget(
      getActiveModelTarget(),
    );
    const provider = extractionTarget.provider;

    const nextRows = gridState.rows.map((r) => ({ ...r }));
    const rowGroups = new Map<
      string,
      { info: ReturnType<typeof getRowPaperIdentity>; indices: number[] }
    >();

    const targetBase = (paperContext?.fileBase || '').trim().toLowerCase();
    const targetDoi = paperContext?.doi
      ? normalizeDoi(paperContext.doi).toLowerCase()
      : '';
    const targetTitleKey = paperContext?.title
      ? normalizePaperKey(paperContext.title)
      : '';

    for (let i = 0; i < nextRows.length; i++) {
      const row = nextRows[i];
      const hasBlankMeta = metadataCols.some(
        (c) => !String(row[c.id] ?? '').trim(),
      );
      if (!hasBlankMeta) continue;
      const info = getRowPaperIdentity(row, gridState.columns, allPapers);
      if (!info.doi && !info.fileBase && !info.title) continue;

      if (paperContext) {
        const matchesBase = Boolean(
          targetBase && info.fileBase.trim().toLowerCase() === targetBase,
        );
        const matchesDoi = Boolean(
          targetDoi &&
            info.doi &&
            normalizeDoi(info.doi).toLowerCase() === targetDoi,
        );
        const matchesTitle = Boolean(
          targetTitleKey &&
            info.title &&
            normalizePaperKey(info.title) === targetTitleKey,
        );
        if (!matchesBase && !matchesDoi && !matchesTitle) continue;
      }

      const existingGroup = rowGroups.get(info.groupKey);
      if (existingGroup) existingGroup.indices.push(i);
      else rowGroups.set(info.groupKey, { info, indices: [i] });
    }

    let updatedRowCount = 0;
    const totalGroups = rowGroups.size;
    let processedGroups = 0;

    for (const { info, indices } of rowGroups.values()) {
      if (runId !== activeRunId || controller.signal.aborted) break;

      processedGroups++;
      const rawLabel = info.title || info.fileBase || info.doi || 'paper';
      const shortLabel =
        rawLabel.length > 44 ? `${rawLabel.slice(0, 41)}...` : rawLabel;
      const progressPrefix =
        totalGroups > 1 ? `(${processedGroups}/${totalGroups}) ` : '';
      updateExtractState({ extractingLabel: `${progressPrefix}${shortLabel}` });
      setStatusBarMessage(
        `Backfilling metadata ${progressPrefix}: ${shortLabel}`,
        {
          kind: 'loading',
          duration: 0,
        },
      );

      const frontMatter = info.fileBase
        ? await loadPaperFrontMatterSnippet({
            handle: workspaceDirHandle,
            paperBase: info.fileBase,
            resolvedPaper: info.entry,
          })
        : '';

      const stage1 = await resolvePaperMetadataWithCache({
        workspaceDirHandle,
        manifest,
        paperEntry: info.entry,
        doi: info.doi,
        title: info.title,
        fileBase: info.fileBase,
        frontMatterText: frontMatter,
      });

      const canonicalDoi = stage1.metadata?.doi || info.doi;
      if (canonicalDoi && info.entry && !info.entry.doi) {
        await updatePaperInManifest(workspaceDirHandle, info.entry.id, {
          doi: canonicalDoi,
        }).catch(() => {});
      }

      const unresolvedCols = getUnresolvedMetadataColumns(
        gridState.columns,
        stage1.metadata,
      ).filter((col) =>
        indices.some((idx) => !String(nextRows[idx][col.id] ?? '').trim()),
      );

      let llmMeta: Record<string, string> = {};
      let llmEvidence: Record<string, string> = {};

      if (unresolvedCols.length > 0 && info.fileBase) {
        const docRes = await resolvePaperDocumentSource({
          handle: workspaceDirHandle,
          paperBase: info.fileBase,
          resolvedPaper: info.entry,
          provider,
          isLocalModel: extractionTarget.tier === 'local',
        });

        if (docRes.success && docRes.source && !controller.signal.aborted) {
          const metaRes = await extractPaperMetaOnly({
            documentSource: docRes.source,
            frontMatterHint: frontMatter || undefined,
            unresolvedMetadataColumns: unresolvedCols.map((c) => c.name),
            target: extractionTarget,
            signal: controller.signal,
          });
          llmMeta = metaRes.paperMeta;
          llmEvidence = metaRes.paperMetaEvidence;

          if (Object.keys(llmMeta).length > 0) {
            await cacheLlmMetadataInManifest({
              workspaceDirHandle,
              paperId: info.entry?.id,
              paperFileBase: info.fileBase,
              doi: canonicalDoi,
              paperMeta: llmMeta,
              columns: gridState.columns,
            });
          }
        }
      }

      for (const idx of indices) {
        let row = nextRows[idx];
        let rowChanged = false;

        if (stage1.metadata) {
          const applied = applyMetadataToRow(
            row,
            gridState.columns,
            stage1.metadata,
            {
              overwriteNotReported: true,
            },
          );
          row = applied.updatedRow;
          rowChanged = rowChanged || applied.changed;
        }

        if (unresolvedCols.length > 0 && Object.keys(llmMeta).length > 0) {
          const nextProv: Record<string, ProvenanceAnchor> = {
            ...(row._provenance || {}),
          };
          for (const col of unresolvedCols) {
            if (String(row[col.id] ?? '').trim()) continue;
            const metaKey = Object.keys(llmMeta).find(
              (k) => k.trim().toLowerCase() === col.name.trim().toLowerCase(),
            );
            const val = metaKey ? llmMeta[metaKey].trim() : '';
            if (val) {
              row[col.id] = val;
              rowChanged = true;
              const evKey = Object.keys(llmEvidence).find(
                (k) => k.trim().toLowerCase() === col.name.trim().toLowerCase(),
              );
              const quote = evKey ? llmEvidence[evKey] : undefined;
              if (quote && val.toLowerCase() !== 'not reported') {
                nextProv[col.id] = {
                  doi: canonicalDoi || undefined,
                  fileBase: info.fileBase || undefined,
                  quote: { exact: quote },
                  cellValue: val,
                  columnName: col.name,
                };
              }
            }
          }
          row._provenance = nextProv;
        }

        nextRows[idx] = row;
        if (rowChanged) updatedRowCount++;
      }
    }

    if (runId !== activeRunId || controller.signal.aborted) {
      return { success: false, updatedRows: 0 };
    }

    if (updatedRowCount > 0) {
      saveActiveGridState(
        { ...gridState, rows: nextRows },
        { description: `Backfill metadata (${updatedRowCount} row(s))` },
      );
      const targetFilename =
        manifest.activeExtractionTarget ||
        gridState.filePath ||
        gridState.title;
      if (targetFilename) {
        const cleanName = targetFilename.split(/[/\\]/).pop() || targetFilename;
        if (
          cleanName.toLowerCase().endsWith('.csv') ||
          cleanName.toLowerCase().endsWith('.tsv')
        ) {
          const fileHandle = await workspaceDirHandle.getFileHandle(cleanName, {
            create: true,
          });
          const delimited = exportGridToDelimitedText(
            gridState.columns,
            nextRows,
            cleanName.toLowerCase().endsWith('.tsv') ? '\t' : ',',
          );
          await writeDelimitedFileHandle(fileHandle, delimited);
        }
      }
    }

    updateExtractState({
      isExtracting: false,
      extractingLabel: null,
      extractError: null,
    });
    setStatusBarMessage(
      updatedRowCount > 0
        ? `Backfilled metadata for ${updatedRowCount} row${updatedRowCount === 1 ? '' : 's'}`
        : 'All metadata fields already up to date',
      { kind: 'success', duration: 4000, actionTarget: 'grid' },
    );
    return { success: true, updatedRows: updatedRowCount };
  } catch (err) {
    if (runId !== activeRunId || controller.signal.aborted) {
      return { success: false, updatedRows: 0 };
    }
    const errMsg = err instanceof Error ? err.message : String(err);
    updateExtractState({
      isExtracting: false,
      extractingLabel: null,
      extractError: errMsg,
    });
    setStatusBarMessage('Metadata backfill failed', {
      kind: 'error',
      duration: 5000,
      actionTarget: 'grid',
    });
    return { success: false, updatedRows: 0, error: errMsg };
  } finally {
    if (activeAbortController === controller) {
      activeAbortController = null;
    }
  }
}
