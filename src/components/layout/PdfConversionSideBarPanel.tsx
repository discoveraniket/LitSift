import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link2, Search, X } from 'lucide-react';
import { WorkspaceFile, WorkspaceFolder } from '../../types/layout';
import { groupWorkspaceFilesIntoPapers, UnifiedPaperItem } from '../../utils/paperReaderUtils';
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

export const PdfConversionSideBarPanel: React.FC<PdfConversionSideBarPanelProps> = ({
  workspaceFolder,
  onOpenFile,
  onRefreshFolder,
}) => {
  const [filterQuery, setFilterQuery] = useState('');
  const [pendingBundles, setPendingBundles] = useState<StagedMinerUBundle[]>([]);
  const [targetMap, setTargetMap] = useState<Record<string, string>>({});
  const [manifestPapers, setManifestPapers] = useState<Record<string, ManifestPaperEntry>>({});
  const [removeZipAfterImport, setRemoveZipAfterImport] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const directTargetBaseRef = useRef<string | null>(null);

  const paperItems = useMemo(() => {
    if (!workspaceFolder?.files) return [];
    return groupWorkspaceFilesIntoPapers(workspaceFolder.files).filter((item) => !item.isOther);
  }, [workspaceFolder?.files]);

  const filteredPapers = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return paperItems;
    return paperItems.filter(
      (p) => p.fileBase.toLowerCase().includes(q) || p.title.toLowerCase().includes(q)
    );
  }, [paperItems, filterQuery]);

  const loadManifestAndScanZips = useCallback(async () => {
    if (!workspaceFolder?.handle) {
      setManifestPapers({});
      setPendingBundles([]);
      return;
    }

    try {
      const manifest = await readOrCreateWorkspaceManifest(workspaceFolder.handle);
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
        await importMinerUBundle(workspaceFolder.handle, bundles[0], forcedBase, {
          removeSourceZip: false,
        });
        onRefreshFolder?.();
        setStatusNote(`Linked ${forcedBase}`);
        return;
      }

      const manifest = await readOrCreateWorkspaceManifest(workspaceFolder.handle);
      const toStage: StagedMinerUBundle[] = [];
      const nextTargets: Record<string, string> = {};
      let autoImported = 0;

      for (const bundle of bundles) {
        const match = matchBundleToWorkspace(bundle, manifest, paperItems);
        if (match.matchedFileBase && !match.hasExistingMd) {
          await importMinerUBundle(workspaceFolder.handle, bundle, match.matchedFileBase, {
            removeSourceZip: false,
          });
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
        setStatusNote(`Linked ${autoImported} paper${autoImported > 1 ? 's' : ''}`);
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
    try {
      const chosenBase = targetMap[bundle.id] || undefined;
      await importMinerUBundle(workspaceFolder.handle, bundle, chosenBase, {
        removeSourceZip: removeZipAfterImport,
      });
      setPendingBundles((prev) => prev.filter((b) => b.id !== bundle.id));
      onRefreshFolder?.();
      setStatusNote(`Linked ${chosenBase || bundle.stem}`);
    } catch (err) {
      setStatusNote(err instanceof Error ? err.message : 'Link failed');
    } finally {
      setIsBusy(false);
    }
  };

  const getPaperStatusLabel = (item: UnifiedPaperItem): string => {
    const entry = Object.values(manifestPapers).find(
      (p) => p.pdfPath === item.pdfFile?.path || p.mdPath === item.mdFile?.path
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
        <div className="px-1 text-[11px] text-[#8b949e] truncate">{statusNote}</div>
      )}

      {/* Pending / Unlinked Bundles */}
      {pendingBundles.length > 0 && (
        <div className="border-b border-[#2b2b2b] pb-2 space-y-1.5">
          <div className="flex items-center justify-between px-1 text-[10px] uppercase tracking-wider text-[#6e7681]">
            <span>Pending ({pendingBundles.length})</span>
            <label className="flex items-center space-x-1 normal-case tracking-normal text-[10.5px] text-[#858585] cursor-pointer">
              <input
                type="checkbox"
                checked={removeZipAfterImport}
                onChange={(e) => setRemoveZipAfterImport(e.target.checked)}
                className="accent-[#007acc] w-3 h-3"
              />
              <span>Remove .zip</span>
            </label>
          </div>

          <div className="space-y-1 max-h-44 overflow-y-auto">
            {pendingBundles.map((bundle) => {
              const selectedTarget = targetMap[bundle.id] ?? '';
              return (
                <div
                  key={bundle.id}
                  className="px-1.5 py-1 rounded bg-[#202021] border border-[#2d2d2d] space-y-1"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate text-[11px] text-[#cccccc]" title={bundle.sourceName}>
                      {bundle.sourceName}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setPendingBundles((prev) => prev.filter((b) => b.id !== bundle.id))
                      }
                      className="text-[#6e7681] hover:text-[#cccccc] cursor-pointer"
                      title="Dismiss"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <select
                      value={selectedTarget}
                      onChange={(e) =>
                        setTargetMap((prev) => ({ ...prev, [bundle.id]: e.target.value }))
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
                      {bundle.hasExistingMd && selectedTarget ? 'Overwrite' : 'Link'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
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
                onClick={() => {
                  if (targetFile && onOpenFile) onOpenFile(targetFile);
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
