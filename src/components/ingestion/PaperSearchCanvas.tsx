import type React from 'react';
import { useState } from 'react';
import { Download, Check, AlertCircle, Loader2 } from 'lucide-react';
import {
  type SearchResultPaper,
  type BatchImportResult,
  detectInputKind,
  extractBatchIdentifiers,
  searchOpenAccessPapers,
  resolveBatchIdentifiers,
  downloadPaperToWorkspaceFolder,
} from '../../services/openAccessService';
import { PaperResultCard } from './PaperResultCard';
import { SearchOmnibox } from './SearchOmnibox';
import { SearchDropZone } from './SearchDropZone';

interface PaperSearchCanvasProps {
  workspaceDirHandle?: FileSystemDirectoryHandle;
  onPaperImported?: (paper: SearchResultPaper) => void;
  onRefreshFolder?: () => void;
}

export const PaperSearchCanvas: React.FC<PaperSearchCanvasProps> = ({
  workspaceDirHandle,
  onPaperImported,
  onRefreshFolder,
}) => {
  const [query, setQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [results, setResults] = useState<SearchResultPaper[]>([]);
  const [batchResult, setBatchResult] = useState<BatchImportResult | null>(
    null,
  );

  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [importingIds, setImportingIds] = useState<Set<string>>(new Set());
  const [importedIds, setImportedIds] = useState<Set<string>>(new Set());
  const [isDragOver, setIsDragOver] = useState(false);
  const [isBatchImporting, setIsBatchImporting] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{
    completed: number;
    total: number;
  } | null>(null);

  const inputKind = detectInputKind(query);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = (papers: SearchResultPaper[]) => {
    const unimported = papers.filter((p) => !importedIds.has(p.id));
    const allSelected =
      unimported.length > 0 && unimported.every((p) => selectedIds.has(p.id));

    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        for (const p of unimported) next.delete(p.id);
      } else {
        for (const p of unimported) next.add(p.id);
      }
      return next;
    });
  };

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed || isLoading) return;

    setIsLoading(true);
    setError(null);
    setResults([]);
    setBatchResult(null);
    setSelectedIds(new Set());
    setBatchProgress(null);

    try {
      if (inputKind === 'batch') {
        const identifiers = extractBatchIdentifiers(trimmed);
        const res = await resolveBatchIdentifiers(
          identifiers,
          (completed, total) => {
            setBatchProgress({ completed, total });
          },
        );
        setBatchResult(res);
        setSelectedIds(new Set(res.successful.map((p) => p.id)));
      } else {
        const res = await searchOpenAccessPapers(trimmed, 20);
        setResults(res);
        setSelectedIds(new Set(res.map((p) => p.id)));
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to search Open Access repositories',
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleImportSingle = async (paper: SearchResultPaper) => {
    if (
      !workspaceDirHandle ||
      importingIds.has(paper.id) ||
      importedIds.has(paper.id)
    )
      return;

    setImportingIds((prev) => new Set(prev).add(paper.id));
    try {
      await downloadPaperToWorkspaceFolder(workspaceDirHandle, paper);
      setImportedIds((prev) => new Set(prev).add(paper.id));
      if (onPaperImported) onPaperImported(paper);
      if (onRefreshFolder) onRefreshFolder();
    } catch (err) {
      console.error('Failed to import paper:', err);
    } finally {
      setImportingIds((prev) => {
        const next = new Set(prev);
        next.delete(paper.id);
        return next;
      });
    }
  };

  const handleImportSelected = async (papers: SearchResultPaper[]) => {
    if (!workspaceDirHandle || papers.length === 0 || isBatchImporting) return;

    const toImport = papers.filter(
      (p) => selectedIds.has(p.id) && !importedIds.has(p.id),
    );
    if (toImport.length === 0) return;

    setIsBatchImporting(true);
    try {
      for (const paper of toImport) {
        await handleImportSingle(paper);
      }
    } finally {
      setIsBatchImporting(false);
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (!workspaceDirHandle) return;

    const files = Array.from(e.dataTransfer.files);
    if (files.length === 0) return;

    try {
      const papersDir = await workspaceDirHandle.getDirectoryHandle('papers', {
        create: true,
      });
      for (const file of files) {
        const fileHandle = await papersDir.getFileHandle(file.name, {
          create: true,
        });
        const writable = await (
          fileHandle as unknown as {
            createWritable: () => Promise<{
              write: (data: File) => Promise<void>;
              close: () => Promise<void>;
            }>;
          }
        ).createWritable();
        await writable.write(file);
        await writable.close();
      }
      if (onRefreshFolder) onRefreshFolder();
    } catch (err) {
      console.error('Failed to save dropped files:', err);
    }
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={handleDrop}
      className={`h-full w-full overflow-y-auto bg-[var(--vs-bg-editor)] text-[var(--vs-fg-primary)] flex flex-col font-sans transition-colors ${
        isDragOver
          ? 'ring-2 ring-inset ring-[var(--vs-accent)] bg-[var(--vs-bg-surface)]'
          : ''
      }`}
    >
      <div className="max-w-4xl w-full mx-auto p-6 space-y-6">
        <SearchOmnibox
          query={query}
          onChangeQuery={setQuery}
          onClear={() => {
            setQuery('');
            setResults([]);
            setBatchResult(null);
            setSelectedIds(new Set());
          }}
          onSubmit={handleSearch}
          isLoading={isLoading}
          inputKind={inputKind}
        />

        {isLoading && (
          <div className="flex items-center justify-center space-x-2 py-4 text-xs text-[var(--vs-fg-muted)]">
            <Loader2 className="w-4 h-4 animate-spin text-[var(--vs-accent)]" />
            <span>
              {batchProgress
                ? `Resolving identifiers (${batchProgress.completed}/${batchProgress.total})...`
                : 'Searching repositories...'}
            </span>
          </div>
        )}

        {error && (
          <div className="flex items-center space-x-2 text-xs text-rose-400 bg-rose-950/20 border border-rose-900/40 p-3 rounded">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {batchResult &&
          (() => {
            const unimported = batchResult.successful.filter(
              (p) => !importedIds.has(p.id),
            );
            const selected = unimported.filter((p) => selectedIds.has(p.id));
            const allSelected =
              unimported.length > 0 && selected.length === unimported.length;

            return (
              <div className="space-y-6">
                <div className="space-y-2">
                  <div className="flex items-center justify-between pb-1.5 border-b border-[var(--vs-border-subtle)]">
                    <div className="flex items-center space-x-3">
                      <label className="flex items-center space-x-2 text-xs font-semibold text-emerald-400 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={allSelected}
                          onChange={() =>
                            toggleSelectAll(batchResult.successful)
                          }
                          className="w-4 h-4 rounded border-[var(--vs-border-separator)] bg-[var(--vs-bg-menu)] text-[var(--vs-fg-success)] focus:ring-1 focus:ring-[var(--vs-fg-success)] focus:ring-offset-0 cursor-pointer"
                        />
                        <Check className="w-4 h-4" />
                        <span>Success ({batchResult.successful.length})</span>
                      </label>
                      <span className="text-[11px] text-[var(--vs-fg-muted)]">
                        ({selected.length} selected)
                      </span>
                    </div>
                    {batchResult.successful.length > 0 &&
                      workspaceDirHandle && (
                        <button
                          type="button"
                          onClick={() =>
                            handleImportSelected(batchResult.successful)
                          }
                          disabled={selected.length === 0 || isBatchImporting}
                          className="px-3 py-1.5 bg-[var(--vs-fg-success)] hover:bg-[var(--vs-fg-success)] disabled:opacity-40 disabled:hover:bg-[var(--vs-fg-success)] text-[var(--vs-fg-on-accent)] rounded text-[11px] font-semibold transition-colors flex items-center space-x-1.5 cursor-pointer disabled:cursor-not-allowed"
                        >
                          {isBatchImporting ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                          <span>Import Selected ({selected.length})</span>
                        </button>
                      )}
                  </div>

                  {batchResult.successful.length === 0 ? (
                    <div className="py-2 text-xs text-[var(--vs-fg-muted)] italic">
                      No papers resolved successfully.
                    </div>
                  ) : (
                    <div className="divide-y divide-[var(--vs-border-subtle)] border border-[var(--vs-border-subtle)] rounded-md overflow-hidden bg-[var(--vs-bg-surface)]">
                      {batchResult.successful.map((paper) =>
                        renderPaperRow(paper),
                      )}
                    </div>
                  )}
                </div>

                {batchResult.failed.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center space-x-2 text-xs font-semibold text-rose-400 pb-1 border-b border-[var(--vs-border-subtle)]">
                      <AlertCircle className="w-4 h-4" />
                      <span>
                        Failed / Not Found ({batchResult.failed.length})
                      </span>
                    </div>
                    <div className="border border-rose-900/30 rounded-md overflow-hidden bg-[var(--vs-bg-surface)] divide-y divide-[var(--vs-bg-surface)]">
                      {batchResult.failed.map((f) => (
                        <div
                          key={`${f.identifier}-${f.error || 'failed'}`}
                          className="p-2.5 flex items-center justify-between text-xs"
                        >
                          <span className="font-mono text-[var(--vs-fg-active)]/90">
                            {f.identifier}
                          </span>
                          <span className="text-[var(--vs-fg-muted)] text-[11px]">
                            {f.error}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

        {!batchResult &&
          results.length > 0 &&
          (() => {
            const unimported = results.filter((p) => !importedIds.has(p.id));
            const selected = unimported.filter((p) => selectedIds.has(p.id));
            const allSelected =
              unimported.length > 0 && selected.length === unimported.length;

            return (
              <div className="space-y-2">
                <div className="flex items-center justify-between pb-1.5 border-b border-[var(--vs-border-subtle)]">
                  <div className="flex items-center space-x-3">
                    <label className="flex items-center space-x-2 text-xs font-semibold text-[var(--vs-fg-muted)] uppercase tracking-wider cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={() => toggleSelectAll(results)}
                        className="w-4 h-4 rounded border-[var(--vs-border-separator)] bg-[var(--vs-bg-menu)] text-[var(--vs-accent)] focus:ring-1 focus:ring-[var(--vs-accent)] focus:ring-offset-0 cursor-pointer"
                      />
                      <span>Results ({results.length})</span>
                    </label>
                    <span className="text-[11px] text-[var(--vs-fg-muted)] normal-case">
                      ({selected.length} selected)
                    </span>
                  </div>
                  {results.length > 0 && workspaceDirHandle && (
                    <button
                      type="button"
                      onClick={() => handleImportSelected(results)}
                      disabled={selected.length === 0 || isBatchImporting}
                      className="px-3 py-1.5 bg-[var(--vs-accent)] hover:bg-[var(--vs-accent)] disabled:opacity-40 disabled:hover:bg-[var(--vs-accent)] text-[var(--vs-fg-on-accent)] rounded text-[11px] font-semibold transition-colors flex items-center space-x-1.5 cursor-pointer disabled:cursor-not-allowed"
                    >
                      {isBatchImporting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span>Import Selected ({selected.length})</span>
                    </button>
                  )}
                </div>
                <div className="divide-y divide-[var(--vs-border-subtle)] border border-[var(--vs-border-subtle)] rounded-md overflow-hidden bg-[var(--vs-bg-surface)]">
                  {results.map((paper) => renderPaperRow(paper))}
                </div>
              </div>
            );
          })()}

        <SearchDropZone />
      </div>
    </div>
  );

  function renderPaperRow(paper: SearchResultPaper) {
    return (
      <PaperResultCard
        key={paper.id}
        paper={paper}
        isExpanded={expandedIds.has(paper.id)}
        onToggleExpand={() => toggleExpand(paper.id)}
        isImporting={importingIds.has(paper.id)}
        isImported={importedIds.has(paper.id)}
        onImport={handleImportSingle}
        hasWorkspace={!!workspaceDirHandle}
        isSelected={selectedIds.has(paper.id)}
        onToggleSelect={() => toggleSelect(paper.id)}
      />
    );
  }
};

export default PaperSearchCanvas;
