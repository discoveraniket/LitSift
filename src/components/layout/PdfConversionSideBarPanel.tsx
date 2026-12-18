import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Link2,
  Pencil,
  Search,
  X,
} from 'lucide-react';
import type { WorkspaceFile, WorkspaceFolder } from '../../types/layout';
import {
  groupWorkspaceFilesIntoPapers,
  type UnifiedPaperItem,
} from '../../utils/paperReaderUtils';
import {
  readOrCreateWorkspaceManifest,
  WORKSPACE_FILE_CHANGED_EVENT,
  type ManifestPaperEntry,
} from '../../services/fileSystemService';
import {
  importMinerUBundle,
  inspectMinerUFiles,
  matchBundleToWorkspace,
  scanWorkspaceMinerUZips,
  type StagedMinerUBundle,
} from '../../services/mineruImportService';

interface PdfConversionSideBarPanelProps {
  workspaceFolder: WorkspaceFolder | null;
  onOpenFile?: (file: WorkspaceFile, options?: { asText?: boolean }) => void;
  onRefreshFolder?: () => void;
}

export const PdfConversionSideBarPanel: React.FC<
  PdfConversionSideBarPanelProps
> = ({ workspaceFolder, onOpenFile, onRefreshFolder }) => {
  const [filterQuery, setFilterQuery] = useState('');
  const [pendingBundles, setPendingBundles] = useState<StagedMinerUBundle[]>(
    [],
  );
  const [targetMap, setTargetMap] = useState<Record<string, string>>({});
  const [manifestPapers, setManifestPapers] = useState<
    Record<string, ManifestPaperEntry>
  >({});
  const [removeZipAfterImport, setRemoveZipAfterImport] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [isPendingCollapsed, setIsPendingCollapsed] = useState(false);
  const [editingBundleId, setEditingBundleId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const directTargetBaseRef = useRef<string | null>(null);
  const isBatchImportingRef = useRef<boolean>(false);

  const paperItems = useMemo(() => {
    if (!workspaceFolder?.files) return [];
    return groupWorkspaceFilesIntoPapers(workspaceFolder.files).filter(
      (item) => !item.isOther,
    );
  }, [workspaceFolder?.files]);

  const filteredPapers = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return paperItems;
    return paperItems.filter(
      (p) =>
        p.fileBase.toLowerCase().includes(q) ||
        p.title.toLowerCase().includes(q),
    );
  }, [paperItems, filterQuery]);

  const filteredPending = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return pendingBundles;
    return pendingBundles.filter((b) => {
      const target = (targetMap[b.id] || '').toLowerCase();
      return (
        b.sourceName.toLowerCase().includes(q) ||
        b.title.toLowerCase().includes(q) ||
        target.includes(q)
      );
    });
  }, [pendingBundles, targetMap, filterQuery]);

  const matchedPendingCount = useMemo(
    () => pendingBundles.filter((b) => Boolean(targetMap[b.id])).length,
    [pendingBundles, targetMap],
  );

  const loadManifestAndScanZips = useCallback(async () => {
    if (isBatchImportingRef.current) return;
    if (!workspaceFolder?.handle) {
      setManifestPapers({});
      setPendingBundles([]);
      return;
    }

    try {
      const manifest = await readOrCreateWorkspaceManifest(
        workspaceFolder.handle,
      );
      setManifestPapers(manifest.papers || {});

      const zipInputs = await scanWorkspaceMinerUZips(workspaceFolder.handle);
      if (zipInputs.length === 0) {
        setPendingBundles((prev) => prev.filter((b) => !b.workspaceRelPath));
        return;
      }

      const bundles = await inspectMinerUFiles(zipInputs);
      const nextTargets: Record<string, string> = {};
      const staged = bundles.map((b) => {
        const match = matchBundleToWorkspace(b, manifest, paperItems);
        nextTargets[b.id] = match.matchedFileBase || '';
        return {
          ...b,
          matchedFileBase: match.matchedFileBase,
          hasExistingMd: match.hasExistingMd,
        };
      });

      setPendingBundles((prev) => {
        const manual = prev.filter((b) => !b.workspaceRelPath);
        return [...staged, ...manual];
      });
      setTargetMap((prev) => ({ ...nextTargets, ...prev }));
    } catch (err) {
      console.warn('Failed scanning workspace MinerU zips:', err);
    }
  }, [workspaceFolder?.handle, paperItems]);

  useEffect(() => {
    void loadManifestAndScanZips();
  }, [loadManifestAndScanZips]);

  useEffect(() => {
    const handleRefresh = () => void loadManifestAndScanZips();
    const handlePick = () => {
      directTargetBaseRef.current = null;
      fileInputRef.current?.click();
    };

    window.addEventListener(WORKSPACE_FILE_CHANGED_EVENT, handleRefresh);
    window.addEventListener('litsift-pdf-sync-scan', handleRefresh);
    window.addEventListener('litsift-pdf-sync-pick', handlePick);
    return () => {
      window.removeEventListener(WORKSPACE_FILE_CHANGED_EVENT, handleRefresh);
      window.removeEventListener('litsift-pdf-sync-scan', handleRefresh);
      window.removeEventListener('litsift-pdf-sync-pick', handlePick);
    };
  }, [loadManifestAndScanZips]);

  const handleIncomingFiles = async (files: FileList | File[]) => {
    if (!workspaceFolder?.handle || files.length === 0) return;
    setIsBusy(true);
    setStatusNote(null);

    try {
      const inputs = Array.from(files).map((file) => ({ file }));
      const bundles = await inspectMinerUFiles(inputs);
      if (bundles.length === 0) {
        setStatusNote('No valid .zip or .md found.');
        return;
      }

      const forcedBase = directTargetBaseRef.current;
      directTargetBaseRef.current = null;

      if (forcedBase && bundles.length === 1) {
        await importMinerUBundle(
          workspaceFolder.handle,
          bundles[0],
          forcedBase,
          {
            removeSourceZip: false,
          },
        );
        onRefreshFolder?.();
        setStatusNote(`Linked ${forcedBase}`);
        return;
      }

      const manifest = await readOrCreateWorkspaceManifest(
        workspaceFolder.handle,
      );
      const toStage: StagedMinerUBundle[] = [];
      const nextTargets: Record<string, string> = {};
      let autoImported = 0;

      for (const bundle of bundles) {
        const match = matchBundleToWorkspace(bundle, manifest, paperItems);
        if (match.matchedFileBase && !match.hasExistingMd) {
          await importMinerUBundle(
            workspaceFolder.handle,
            bundle,
            match.matchedFileBase,
            {
              removeSourceZip: false,
            },
          );
          autoImported += 1;
        } else {
          nextTargets[bundle.id] = match.matchedFileBase || '';
          toStage.push({
            ...bundle,
            matchedFileBase: match.matchedFileBase,
            hasExistingMd: match.hasExistingMd,
          });
        }
      }

      if (autoImported > 0) {
        onRefreshFolder?.();
        setStatusNote(
          `Linked ${autoImported} paper${autoImported > 1 ? 's' : ''}`,
        );
      }
      if (toStage.length > 0) {
        setPendingBundles((prev) => [...prev, ...toStage]);
        setTargetMap((prev) => ({ ...prev, ...nextTargets }));
      }
    } catch (err) {
      setStatusNote(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setIsBusy(false);
    }
  };

  const handleConfirmLink = async (bundle: StagedMinerUBundle) => {
    if (!workspaceFolder?.handle) return;
    setIsBusy(true);
    setStatusNote(null);
    isBatchImportingRef.current = true;
    try {
      const chosenBase = targetMap[bundle.id] || undefined;
      await importMinerUBundle(workspaceFolder.handle, bundle, chosenBase, {
        removeSourceZip: removeZipAfterImport,
      });
      setPendingBundles((prev) => prev.filter((b) => b.id !== bundle.id));
      if (editingBundleId === bundle.id) setEditingBundleId(null);
      onRefreshFolder?.();
      setStatusNote(`Linked ${chosenBase || bundle.stem}`);
    } catch (err) {
      setStatusNote(err instanceof Error ? err.message : 'Link failed');
    } finally {
      isBatchImportingRef.current = false;
      setIsBusy(false);
      void loadManifestAndScanZips();
    }
  };

  const handleLinkAllMatched = async () => {
    if (!workspaceFolder?.handle || isBusy) return;
    const toLink = pendingBundles.filter((b) => Boolean(targetMap[b.id]));
    if (toLink.length === 0) return;

    setIsBusy(true);
    isBatchImportingRef.current = true;
    let completed = 0;

    try {
      for (const bundle of toLink) {
        const chosenBase = targetMap[bundle.id];
        if (!chosenBase) continue;
        setStatusNote(`Linking ${completed + 1} / ${toLink.length}...`);
        await importMinerUBundle(workspaceFolder.handle, bundle, chosenBase, {
          removeSourceZip: removeZipAfterImport,
        });
        completed += 1;
        setPendingBundles((prev) => prev.filter((b) => b.id !== bundle.id));
        // Yield to UI thread so progress text paints smoothly on large batches
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      onRefreshFolder?.();
      setStatusNote(`Linked ${completed} paper${completed === 1 ? '' : 's'}`);
    } catch (err) {
      setStatusNote(
        `Linked ${completed}/${toLink.length}: ${err instanceof Error ? err.message : 'Failed'}`,
      );
    } finally {
      isBatchImportingRef.current = false;
      setIsBusy(false);
      void loadManifestAndScanZips();
    }
  };

  const getPaperStatusLabel = (item: UnifiedPaperItem): string => {
    const entry = Object.values(manifestPapers).find(
      (p) => p.pdfPath === item.pdfFile?.path || p.mdPath === item.mdFile?.path,
    );
    if (item.hasMd && entry?.mineruJsonPath) return 'md·json';
    if (item.hasMd) return 'md';
    return 'pdf';
  };

  if (!workspaceFolder) {
    return (
      <div className="p-3 text-[11px] text-[#6e7681]">
        Open a workspace folder to manage conversions.
      </div>
    );
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        if (e.dataTransfer.files?.length) {
          void handleIncomingFiles(e.dataTransfer.files);
        }
      }}
      className={`flex-1 flex flex-col h-full bg-[#181818] overflow-hidden text-xs text-[#cccccc] select-none p-2 space-y-2 transition-colors ${
        isDragging ? 'ring-1 ring-inset ring-[#007acc] bg-[#1c222b]' : ''
      }`}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".zip,.md"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            void handleIncomingFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />

      {/* Filter Input */}
      <div className="flex items-center bg-[#252526] border border-[#333333] focus-within:border-[#007acc] rounded px-2 py-1 space-x-1.5">
        <Search className="w-3.5 h-3.5 text-[#858585] flex-shrink-0" />
        <input
          type="text"
          placeholder="Filter papers..."
          value={filterQuery}
          onChange={(e) => setFilterQuery(e.target.value)}
          className="bg-transparent text-xs text-white placeholder-[#6e7681] outline-none flex-1 min-w-0"
        />
        {filterQuery && (
          <button
            type="button"
            onClick={() => setFilterQuery('')}
            className="text-[#858585] hover:text-white cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>

      {/* Minimal Status Line */}
      {statusNote && (
        <div className="px-1 text-[11px] text-[#8b949e] truncate">
          {statusNote}
        </div>
      )}

      {/* Pending / Unlinked Bundles */}
      {pendingBundles.length > 0 && (
        <div className="border-b border-[#2b2b2b] pb-2 space-y-1.5 flex flex-col max-h-[45%] min-h-0">
          <div className="flex items-center justify-between gap-1 px-1 shrink-0">
            <button
              type="button"
              onClick={() => setIsPendingCollapsed((prev) => !prev)}
              className="flex items-center space-x-1 text-[10px] uppercase tracking-wider text-[#858585] hover:text-[#cccccc] cursor-pointer"
            >
              {isPendingCollapsed ? (
                <ChevronRight className="w-3 h-3" />
              ) : (
                <ChevronDown className="w-3 h-3" />
              )}
              <span>Pending ({pendingBundles.length})</span>
            </button>

            <div className="flex items-center space-x-2">
              <label
                className="flex items-center space-x-1 text-[10.5px] text-[#858585] cursor-pointer"
                title="Delete workspace .zip after linking"
              >
                <input
                  type="checkbox"
                  checked={removeZipAfterImport}
                  onChange={(e) => setRemoveZipAfterImport(e.target.checked)}
                  className="accent-[#007acc] w-3 h-3"
                />
                <span>Remove .zip</span>
              </label>

              {matchedPendingCount > 0 && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleLinkAllMatched()}
                  className="px-1.5 py-0.5 rounded bg-[#2a2d2e] hover:bg-[#007acc] text-[10.5px] text-[#cccccc] hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                  title="Link all matched bundles"
                >
                  Link All ({matchedPendingCount})
                </button>
              )}
            </div>
          </div>

          {!isPendingCollapsed && (
            <div className="space-y-0.5 flex-1 min-h-0 overflow-y-auto">
              {filteredPending.map((bundle) => {
                const selectedTarget = targetMap[bundle.id] ?? '';
                const isEditing =
                  editingBundleId === bundle.id || !selectedTarget;

                if (!isEditing) {
                  return (
                    <div
                      key={bundle.id}
                      className="flex items-center justify-between px-1.5 py-1 rounded hover:bg-[#252526] group"
                    >
                      <div className="flex items-center space-x-1.5 min-w-0 flex-1 pr-1">
                        <span
                          className="truncate text-[11px] text-[#cccccc]"
                          title={bundle.sourceName}
                        >
                          {bundle.sourceName}
                        </span>
                        <span className="text-[10px] text-[#6e7681] shrink-0">
                          →
                        </span>
                        <span
                          className="truncate text-[11px] text-[#8b949e] font-mono"
                          title={selectedTarget}
                        >
                          {selectedTarget}
                        </span>
                      </div>

                      <div className="flex items-center space-x-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => setEditingBundleId(bundle.id)}
                          className="opacity-0 group-hover:opacity-100 text-[#6e7681] hover:text-white p-0.5 cursor-pointer transition-opacity"
                          title="Change target paper"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleConfirmLink(bundle)}
                          className="px-1.5 py-0.5 rounded bg-[#2a2d2e] hover:bg-[#007acc] text-[10.5px] text-[#cccccc] hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {bundle.hasExistingMd ? 'Overwrite' : 'Link'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingBundles((prev) =>
                              prev.filter((b) => b.id !== bundle.id),
                            )
                          }
                          className="opacity-0 group-hover:opacity-100 text-[#6e7681] hover:text-[#cccccc] cursor-pointer transition-opacity"
                          title="Dismiss"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={bundle.id}
                    className="px-1.5 py-1 rounded bg-[#202021] border border-[#2d2d2d] space-y-1"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className="truncate text-[11px] text-[#cccccc]"
                        title={bundle.sourceName}
                      >
                        {bundle.sourceName}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (editingBundleId === bundle.id)
                            setEditingBundleId(null);
                          else
                            setPendingBundles((prev) =>
                              prev.filter((b) => b.id !== bundle.id),
                            );
                        }}
                        className="text-[#6e7681] hover:text-[#cccccc] cursor-pointer"
                        title={
                          editingBundleId === bundle.id
                            ? 'Done editing'
                            : 'Dismiss'
                        }
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1">
                      <select
                        value={selectedTarget}
                        onChange={(e) =>
                          setTargetMap((prev) => ({
                            ...prev,
                            [bundle.id]: e.target.value,
                          }))
                        }
                        className="flex-1 min-w-0 bg-[#181818] border border-[#333333] rounded px-1 py-0.5 text-[11px] text-[#cccccc] outline-none"
                      >
                        <option value="">Standalone .md</option>
                        {paperItems.map((p) => (
                          <option key={p.fileBase} value={p.fileBase}>
                            {p.fileBase}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleConfirmLink(bundle)}
                        className="px-2 py-0.5 rounded bg-[#2a2d2e] hover:bg-[#007acc] text-[11px] text-[#cccccc] hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {bundle.hasExistingMd && selectedTarget
                          ? 'Overwrite'
                          : 'Link'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Workspace Paper List */}
      <div className="flex-1 overflow-y-auto space-y-0.5">
        {filteredPapers.length === 0 ? (
          <div className="px-2 py-4 text-center text-[11px] text-[#6e7681]">
            Drop MinerU .zip or .md files here.
          </div>
        ) : (
          filteredPapers.map((item) => {
            const targetFile = item.mdFile || item.pdfFile;
            const statusLabel = getPaperStatusLabel(item);
            return (
              <div
                key={item.fileBase}
                role="button"
                tabIndex={0}
                onClick={() => {
                  if (targetFile && onOpenFile) onOpenFile(targetFile);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    if (targetFile && onOpenFile) onOpenFile(targetFile);
                  }
                }}
                className="flex items-center justify-between px-2 py-1 rounded hover:bg-[#252526] cursor-pointer group"
                title={item.fileBase}
              >
                <span className="truncate text-xs text-[#cccccc] min-w-0 pr-2">
                  {item.fileBase}
                </span>

                <div className="flex items-center space-x-1.5 flex-shrink-0">
                  <span className="text-[10px] font-mono text-[#6e7681]">
                    {statusLabel}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      directTargetBaseRef.current = item.fileBase;
                      fileInputRef.current?.click();
                    }}
                    title={`Link .zip or .md to ${item.fileBase}`}
                    className="opacity-0 group-hover:opacity-100 text-[#6e7681] hover:text-white transition-opacity cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default PdfConversionSideBarPanel;
