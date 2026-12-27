/**
 * Ambient Workspace Snapshot & Tier-Adaptive Context Staging Service.
 * Produces Layer 2 (lightweight Ambient Pointers) and Layer 3 default Staged Items.
 */

import type { ResolvedModelTarget } from '../../types/agent';
import type {
  AmbientContextSnapshot,
  ContextStagingOverride,
  ManualContextItem,
  StagedContextItem,
} from '../../types/context';
import type { ActiveTabSnapshot } from '../../agent/tools/uiTools';
import { getActiveTabSnapshot } from '../../agent/tools/uiTools';
import {
  readOrCreateWorkspaceManifest,
  readWorkspaceRelativeFile,
  type ManifestPaperEntry,
} from '../fileSystemService';
import { getPaperStatus } from '../paperTriageService';
import { loadActiveGridState } from '../gridStateService';
import {
  getPaperFileBase,
  normalizePaperKey,
} from '../../utils/paperReaderUtils';
import { estimatePdfTokens, estimateTextTokens } from './tokenBudget';

export interface ActivePaperRef {
  fileBase?: string;
  doi?: string;
  title?: string;
}

function matchManifestPaper(
  papers: ManifestPaperEntry[],
  activePaperContext?: ActivePaperRef | null,
): ManifestPaperEntry | undefined {
  if (!activePaperContext) return undefined;
  const targetBase = (activePaperContext.fileBase || '').trim().toLowerCase();
  const targetDoi = (activePaperContext.doi || '').trim().toLowerCase();
  const targetTitleKey = activePaperContext.title
    ? normalizePaperKey(activePaperContext.title)
    : '';

  return papers.find((p) => {
    if (targetDoi && p.doi && p.doi.toLowerCase() === targetDoi) return true;
    const pdfBase = p.pdfPath ? getPaperFileBase(p.pdfPath).toLowerCase() : '';
    const mdBase = p.mdPath ? getPaperFileBase(p.mdPath).toLowerCase() : '';
    if (
      targetBase &&
      (pdfBase === targetBase ||
        mdBase === targetBase ||
        p.id.toLowerCase() === targetBase)
    ) {
      return true;
    }
    if (
      targetTitleKey &&
      p.title &&
      normalizePaperKey(p.title) === targetTitleKey
    )
      return true;
    return false;
  });
}

export async function collectAmbientSnapshot(params: {
  workspaceDirHandle?: FileSystemDirectoryHandle | null;
  workspaceId?: string;
  activePaperContext?: ActivePaperRef | null;
  activeTabSnapshot?: ActiveTabSnapshot | null;
}): Promise<AmbientContextSnapshot> {
  const {
    workspaceDirHandle,
    workspaceId = 'default_ws',
    activePaperContext,
  } = params;
  const tabSnap = params.activeTabSnapshot ?? getActiveTabSnapshot();

  let workspaceName: string | undefined;
  let totalPapers: number | undefined;
  let triageCounts: AmbientContextSnapshot['triageCounts'];
  let matchedPaper: ManifestPaperEntry | undefined;

  if (workspaceDirHandle) {
    try {
      const manifest = await readOrCreateWorkspaceManifest(workspaceDirHandle);
      const papers = Object.values(manifest.papers || {});
      workspaceName = manifest.name || workspaceDirHandle.name;
      totalPapers = papers.length;
      triageCounts = { pending: 0, done: 0, review: 0, deleted: 0 };
      for (const p of papers) {
        const base = p.pdfPath ? getPaperFileBase(p.pdfPath) : p.id;
        const st = getPaperStatus(workspaceId, base);
        triageCounts[st] = (triageCounts[st] || 0) + 1;
      }
      matchedPaper = matchManifestPaper(papers, activePaperContext);
    } catch {
      workspaceName = workspaceDirHandle.name;
    }
  }

  const activeBase = matchedPaper?.pdfPath
    ? getPaperFileBase(matchedPaper.pdfPath)
    : activePaperContext?.fileBase;
  const activePaper = activePaperContext?.fileBase
    ? {
        id: matchedPaper?.id,
        fileBase: activePaperContext.fileBase,
        title:
          matchedPaper?.title ||
          activePaperContext.title ||
          activePaperContext.fileBase,
        doi: matchedPaper?.doi || activePaperContext.doi || undefined,
        triageStatus: activeBase
          ? getPaperStatus(workspaceId, activeBase)
          : undefined,
        formats: {
          hasPdf: Boolean(matchedPaper?.pdfPath),
          hasMarkdown: Boolean(matchedPaper?.mdPath),
          hasLlmContext: Boolean(matchedPaper?.llmPath),
        },
      }
    : null;

  const gridState = loadActiveGridState();
  const activeGrid =
    gridState.columns.length > 0
      ? {
          title: gridState.title,
          filePath: gridState.filePath,
          totalRows: gridState.rows.length,
          columns: gridState.columns.map((c) => ({
            id: c.id,
            name: c.name,
            type: c.type,
            isMetadata: Boolean(c.isMetadata),
          })),
        }
      : null;

  return {
    workspaceOpen: Boolean(workspaceDirHandle),
    workspaceName,
    totalPapers,
    triageCounts,
    activeTab: tabSnap
      ? {
          id: tabSnap.id,
          title: tabSnap.title,
          type: tabSnap.type,
          filePath: tabSnap.filePath,
        }
      : undefined,
    openTabs: tabSnap?.openTabs,
    activePaper,
    activeGrid,
  };
}

export function formatAmbientPointersBlock(
  snapshot: AmbientContextSnapshot,
): string {
  const lines: string[] = ['[Ambient Workspace Context]'];

  if (snapshot.workspaceOpen) {
    const counts = snapshot.triageCounts
      ? ` (pending: ${snapshot.triageCounts.pending}, done: ${snapshot.triageCounts.done}, review: ${snapshot.triageCounts.review}, deleted: ${snapshot.triageCounts.deleted})`
      : '';
    lines.push(
      `Workspace: "${snapshot.workspaceName || 'Open'}" | Papers: ${snapshot.totalPapers ?? 0}${counts}`,
    );
  } else {
    lines.push('Workspace: None open (Welcome screen)');
  }

  if (snapshot.activeTab) {
    const tabsSummary =
      snapshot.openTabs && snapshot.openTabs.length > 0
        ? ` | OpenTabs(${snapshot.openTabs.length}): [${snapshot.openTabs.map((t) => t.title).join(', ')}]`
        : '';
    lines.push(
      `ActiveTab: "${snapshot.activeTab.title}" (${snapshot.activeTab.type}${snapshot.activeTab.filePath ? `, path: ${snapshot.activeTab.filePath}` : ''})${tabsSummary}`,
    );
  }

  if (snapshot.activePaper) {
    const p = snapshot.activePaper;
    const formats = [
      p.formats.hasLlmContext ? 'llm.txt' : null,
      p.formats.hasMarkdown ? 'md' : null,
      p.formats.hasPdf ? 'pdf' : null,
    ]
      .filter(Boolean)
      .join(', ');
    lines.push(
      `ActivePaper: "${p.title}" | fileBase: "${p.fileBase}"${p.id ? ` | id: "${p.id}"` : ''}${p.doi ? ` | doi: "${p.doi}"` : ''}${p.triageStatus ? ` | triage: ${p.triageStatus}` : ''}${formats ? ` | formats: [${formats}]` : ''}`,
    );
  } else {
    lines.push('ActivePaper: None focused');
  }

  if (snapshot.activeGrid) {
    const g = snapshot.activeGrid;
    const cols = g.columns
      .map((c) => `${c.name}${c.isMetadata ? ' [meta]' : ''}`)
      .join(' | ');
    lines.push(
      `ActiveGrid: "${g.title}"${g.filePath ? ` (${g.filePath})` : ''} | rows: ${g.totalRows} | columns(${g.columns.length}): [${cols}]`,
    );
  } else {
    lines.push('ActiveGrid: Empty / no columns defined');
  }

  return lines.join('\n');
}

export async function estimateActivePaperAttachmentTokens(
  workspaceDirHandle: FileSystemDirectoryHandle | null | undefined,
  fileBase: string,
  provider: 'gemini' | 'openai-compatible',
): Promise<number> {
  if (!workspaceDirHandle || !fileBase) return 0;
  try {
    const manifest = await readOrCreateWorkspaceManifest(workspaceDirHandle);
    const paper = Object.values(manifest.papers || {}).find((p) => {
      const base = p.pdfPath ? getPaperFileBase(p.pdfPath) : p.id;
      return base.toLowerCase() === fileBase.toLowerCase();
    });
    const textCandidates = [
      paper?.llmPath,
      `.litsift/llm/${fileBase}.llm.txt`,
      paper?.mdPath,
      `markdown/${fileBase}.md`,
    ].filter((p): p is string => Boolean(p));

    for (const rel of textCandidates) {
      try {
        const parts = rel.split('/').filter(Boolean);
        let dir: FileSystemDirectoryHandle = workspaceDirHandle;
        const name = parts.pop();
        if (!name) continue;
        for (const seg of parts) dir = await dir.getDirectoryHandle(seg);
        const fh = await dir.getFileHandle(name);
        const file = await fh.getFile();
        if (file.size > 100) {
          return estimateTextTokens(await file.text());
        }
      } catch {
        // try next candidate
      }
    }

    if (provider === 'gemini') {
      const pdfCandidates = [
        paper?.pdfPath,
        `${fileBase}.pdf`,
        `papers/${fileBase}.pdf`,
      ].filter((p): p is string => Boolean(p));
      for (const rel of pdfCandidates) {
        try {
          const parts = rel.split('/').filter(Boolean);
          let dir: FileSystemDirectoryHandle = workspaceDirHandle;
          const name = parts.pop();
          if (!name) continue;
          for (const seg of parts) dir = await dir.getDirectoryHandle(seg);
          const fh = await dir.getFileHandle(name);
          const file = await fh.getFile();
          return estimatePdfTokens(file.size);
        } catch {
          // try next
        }
      }
    }
  } catch {
    // ignore estimation failure
  }
  return 0;
}

export function isAutoAttachableTabFile(
  activeTab?: { filePath?: string } | null,
): boolean {
  if (!activeTab?.filePath) return false;
  const ext = activeTab.filePath.split('.').pop()?.toLowerCase();
  if (!ext) return false;
  return ['md', 'txt', 'csv', 'tsv'].includes(ext);
}

export async function estimateWorkspaceFileTokens(
  workspaceDirHandle: FileSystemDirectoryHandle | null | undefined,
  relPath: string,
): Promise<number> {
  if (!workspaceDirHandle || !relPath) return 0;
  try {
    const file = await readWorkspaceRelativeFile(workspaceDirHandle, relPath);
    if (!file) return 0;
    return estimateTextTokens(await file.text());
  } catch {
    return 0;
  }
}

export function computeStagedItems(
  snapshot: AmbientContextSnapshot,
  target: ResolvedModelTarget,
  overrides: Record<string, ContextStagingOverride> = {},
  paperTokenEstimate = 0,
  manualItems: ManualContextItem[] = [],
  activeFileTokenEstimate = 0,
): StagedContextItem[] {
  const items: StagedContextItem[] = [];
  const defaultMode = target.tier === 'frontier' ? 'full' : 'reference';

  if (snapshot.activePaper) {
    const id = `paper:${snapshot.activePaper.fileBase}`;
    const ov = overrides[id];
    const mode = ov?.mode ?? (ov?.pinned ? 'full' : defaultMode);
    items.push({
      id,
      kind: 'paper',
      label: snapshot.activePaper.title,
      mode,
      source: ov?.pinned ? 'pinned' : 'auto',
      excluded: Boolean(ov?.excluded),
      fileBase: snapshot.activePaper.fileBase,
      doi: snapshot.activePaper.doi,
      estimatedTokens: mode === 'full' ? paperTokenEstimate : 0,
    });
  }

  if (snapshot.activeGrid) {
    const id = `grid:${snapshot.activeGrid.filePath || snapshot.activeGrid.title}`;
    const ov = overrides[id];
    const mode = ov?.mode ?? (ov?.pinned ? 'full' : defaultMode);
    items.push({
      id,
      kind: 'grid',
      label: snapshot.activeGrid.title,
      mode,
      source: ov?.pinned ? 'pinned' : 'auto',
      excluded: Boolean(ov?.excluded),
      filePath: snapshot.activeGrid.filePath,
      estimatedTokens: mode === 'full' ? 400 : 0,
    });
  }

  // Auto-stage standalone Markdown/text/CSV/TSV files when no activePaper
  if (
    !snapshot.activePaper &&
    snapshot.activeTab &&
    isAutoAttachableTabFile(snapshot.activeTab)
  ) {
    const id = `file:${snapshot.activeTab.filePath}`;
    const ov = overrides[id];
    const mode = ov?.mode ?? (ov?.pinned ? 'full' : defaultMode);
    items.push({
      id,
      kind: 'file',
      label: snapshot.activeTab.title,
      mode,
      source: ov?.pinned ? 'pinned' : 'auto',
      excluded: Boolean(ov?.excluded),
      filePath: snapshot.activeTab.filePath,
      estimatedTokens: mode === 'full' ? activeFileTokenEstimate : 0,
    });
  }

  const seenIds = new Set(items.map((it) => it.id));
  for (const m of manualItems) {
    if (seenIds.has(m.id)) continue;
    seenIds.add(m.id);
    const ov = overrides[m.id];
    const mode = ov?.mode ?? 'full';
    items.push({
      id: m.id,
      kind: m.kind,
      label: m.label,
      mode,
      source: 'manual',
      excluded: Boolean(ov?.excluded),
      fileBase: m.fileBase,
      doi: m.doi,
      filePath: m.filePath,
      estimatedTokens: mode === 'full' ? (m.estimatedTokens ?? 0) : 0,
    });
  }

  return items;
}
