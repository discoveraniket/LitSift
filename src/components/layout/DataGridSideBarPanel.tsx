import type React from 'react';
import { useState, useEffect, useMemo, useCallback } from 'react';
import { FileSpreadsheet, Search, X, Target } from 'lucide-react';
import {
  loadActiveGridState,
  saveActiveGridState,
  subscribeToGridState,
} from '../../services/gridStateService';
import type { WorkspaceFolder, WorkspaceFile } from '../../types/layout';
import {
  readBlobFileHandle,
  deleteWorkspaceFileOrFolder,
  createWorkspaceFile,
  normalizeWorkspacePath,
  readOrCreateWorkspaceManifest,
  setWorkspaceExtractionTarget,
} from '../../services/fileSystemService';
import {
  getPaperStatus,
  removePaperTriageEntries,
  setPaperStatus,
} from '../../services/paperTriageService';
import { parseTabularText } from '../../utils/csvGridParser';
import { revealInSystemExplorer } from '../../services/systemExplorerService';
import {
  DataGridSideBarContextMenu,
  type DataGridSideBarContextMenuPosition,
} from './DataGridSideBarContextMenu';

interface DataGridSideBarPanelProps {
  workspaceFolder: WorkspaceFolder | null;
  onOpenTab: (tabId: string, title: string) => void;
  onOpenFile?: (file: WorkspaceFile, options?: { asText?: boolean }) => void;
  onRefreshFolder?: () => void;
}

export const DataGridSideBarPanel: React.FC<DataGridSideBarPanelProps> = ({
  workspaceFolder,
  onOpenTab,
  onOpenFile,
  onRefreshFolder,
}) => {
  const [gridTitle, setGridTitle] = useState(() => loadActiveGridState().title);
  const [filterQuery, setFilterQuery] = useState('');
  const [contextMenuPos, setContextMenuPos] =
    useState<DataGridSideBarContextMenuPosition | null>(null);
  const [extractionTarget, setExtractionTarget] = useState<string | null>(null);

  const loadTarget = useCallback(async () => {
    if (workspaceFolder?.handle) {
      try {
        const m = await readOrCreateWorkspaceManifest(workspaceFolder.handle);
        setExtractionTarget(m.activeExtractionTarget || null);
      } catch (err) {
        console.warn('Failed to load manifest extraction target:', err);
      }
    }
  }, [workspaceFolder?.handle]);

  useEffect(() => {
    loadTarget();
    const handleWorkspaceChange = () => {
      loadTarget();
    };
    window.addEventListener(
      'litsift-workspace-file-changed',
      handleWorkspaceChange,
    );
    return () =>
      window.removeEventListener(
        'litsift-workspace-file-changed',
        handleWorkspaceChange,
      );
  }, [loadTarget]);

  useEffect(() => {
    setGridTitle(loadActiveGridState().title);
    return subscribeToGridState((state) => {
      setGridTitle(state.title);
    });
  }, []);

  const handleSetExtractionTarget = useCallback(
    async (file: WorkspaceFile) => {
      if (!workspaceFolder?.handle) return;
      try {
        const cleanName = file.name;
        await setWorkspaceExtractionTarget(workspaceFolder.handle, cleanName);
        setExtractionTarget(cleanName);
      } catch (err) {
        console.error('Failed to set extraction target:', err);
      }
    },
    [workspaceFolder?.handle],
  );

  const handleFilterChange = (val: string) => {
    setFilterQuery(val);
    window.dispatchEvent(
      new CustomEvent('litsift-grid-filter', { detail: { filter: val } }),
    );
  };

  useEffect(() => {
    const handleSync = (e: Event) => {
      const customEvent = e as CustomEvent<{ filter: string }>;
      if (customEvent.detail && customEvent.detail.filter !== undefined) {
        setFilterQuery(customEvent.detail.filter);
      }
    };
    window.addEventListener('litsift-grid-filter-sync', handleSync);
    return () =>
      window.removeEventListener('litsift-grid-filter-sync', handleSync);
  }, []);

  // Discover all workspace CSV and TSV files
  const workspaceCsvFiles = useMemo(() => {
    if (!workspaceFolder?.files) return [];
    return workspaceFolder.files.filter(
      (f) =>
        !f.isDir &&
        (f.name.toLowerCase().endsWith('.csv') ||
          f.name.toLowerCase().endsWith('.tsv')),
    );
  }, [workspaceFolder?.files]);

  // Load a workspace CSV into active grid
  const handleLoadWorkspaceCsv = useCallback(
    async (file: WorkspaceFile) => {
      if (!file.handle || file.handle.kind !== 'file') return;
      try {
        const blob = await readBlobFileHandle(
          file.handle as FileSystemFileHandle,
        );
        const text = await blob.text();
        const parsed = parseTabularText(text, file.name);
        if (parsed.columns.length === 0) return;

        saveActiveGridState(
          {
            title: file.name,
            filePath: file.path || file.name,
            columns: parsed.columns,
            rows: parsed.gridRows,
          },
          { description: `Load ${file.name}` },
        );
        onOpenTab('data-grid', 'Data Grid');
      } catch (err) {
        console.error('Failed to load workspace CSV:', err);
      }
    },
    [onOpenTab],
  );

  // Create a brand new blank matrix
  const handleCreateNewMatrix = useCallback(() => {
    saveActiveGridState(
      { title: 'Untitled Matrix.csv', columns: [], rows: [] },
      { description: 'New Matrix' },
    );
    onOpenTab('data-grid', 'Data Grid');
  }, [onOpenTab]);

  // Listen to external create-new-matrix triggers (e.g. sidebar header + button)
  useEffect(() => {
    const handleTrigger = () => {
      handleCreateNewMatrix();
    };
    window.addEventListener('litsift-create-new-matrix', handleTrigger);
    return () =>
      window.removeEventListener('litsift-create-new-matrix', handleTrigger);
  }, [handleCreateNewMatrix]);

  // Delete a workspace CSV file (two-stage VS Code model: DELETED first, permanent from DELETED)
  const handleDeleteCsv = useCallback(
    async (e: React.MouseEvent | undefined, file: WorkspaceFile) => {
      e?.stopPropagation();
      if (!workspaceFolder?.handle) return;
      const targetPath = normalizeWorkspacePath(file.path || file.name);
      const wsId = workspaceFolder.id || 'default_ws';
      const status = getPaperStatus(wsId, targetPath);

      if (status !== 'deleted') {
        await setPaperStatus(
          wsId,
          targetPath,
          'deleted',
          workspaceFolder.handle,
        );
        return;
      }

      const confirmed = window.confirm(
        `Permanently delete "${file.name}" from disk? Extracted rows currently open in the Data Grid are preserved.`,
      );
      if (!confirmed) return;

      try {
        await deleteWorkspaceFileOrFolder(workspaceFolder.handle, targetPath, {
          requestPermission: true,
          isDir: false,
          source: 'user',
        });
        await removePaperTriageEntries(
          wsId,
          [targetPath, file.name],
          workspaceFolder.handle,
        );
        onRefreshFolder?.();
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error('Failed to delete CSV file:', err);
        window.alert(`Could not delete "${file.name}": ${message}`);
      }
    },
    [workspaceFolder?.handle, workspaceFolder?.id, onRefreshFolder],
  );

  // Reveal in explorer
  const handleRevealInExplorer = useCallback(
    (file: WorkspaceFile | null) => {
      if (!workspaceFolder) return;
      revealInSystemExplorer({
        folderName: workspaceFolder.name,
        relativePath: file?.path || file?.name,
        cachedPath: workspaceFolder.path,
      });
    },
    [workspaceFolder],
  );

  // Rename table file
  const handleRenameTable = useCallback(
    async (file: WorkspaceFile) => {
      if (!workspaceFolder?.handle) return;
      const currentName = file.name;
      const newName = window.prompt(`Rename "${currentName}" to:`, currentName);
      if (!newName || newName.trim() === '' || newName.trim() === currentName)
        return;

      const trimmed =
        newName.trim().endsWith('.csv') || newName.trim().endsWith('.tsv')
          ? newName.trim()
          : `${newName.trim()}.csv`;

      try {
        if (file.handle && file.handle.kind === 'file') {
          const blob = await readBlobFileHandle(
            file.handle as FileSystemFileHandle,
          );
          const text = await blob.text();
          await createWorkspaceFile(workspaceFolder.handle, trimmed, text);
          await deleteWorkspaceFileOrFolder(
            workspaceFolder.handle,
            file.path || file.name,
          );
          onRefreshFolder?.();
          if (gridTitle === currentName) {
            saveActiveGridState({ ...loadActiveGridState(), title: trimmed });
          }
        }
      } catch (err) {
        console.error('Failed to rename CSV table:', err);
      }
    },
    [workspaceFolder?.handle, onRefreshFolder, gridTitle],
  );

  // Duplicate table file
  const handleDuplicateTable = useCallback(
    async (file: WorkspaceFile) => {
      if (
        !workspaceFolder?.handle ||
        !file.handle ||
        file.handle.kind !== 'file'
      )
        return;
      try {
        const blob = await readBlobFileHandle(
          file.handle as FileSystemFileHandle,
        );
        const text = await blob.text();
        const dotIdx = file.name.lastIndexOf('.');
        const baseName = dotIdx !== -1 ? file.name.slice(0, dotIdx) : file.name;
        const ext = dotIdx !== -1 ? file.name.slice(dotIdx) : '.csv';
        const duplicateName = `${baseName}_copy${ext}`;

        await createWorkspaceFile(workspaceFolder.handle, duplicateName, text);
        onRefreshFolder?.();
      } catch (err) {
        console.error('Failed to duplicate table file:', err);
      }
    },
    [workspaceFolder?.handle, onRefreshFolder],
  );

  // Copy path
  const handleCopyPath = useCallback((file: WorkspaceFile) => {
    navigator.clipboard.writeText(file.path || file.name);
  }, []);

  return (
    <div
      onContextMenu={(e) => {
        e.preventDefault();
        setContextMenuPos({ x: e.clientX, y: e.clientY, targetFile: null });
      }}
      className="flex-1 flex flex-col h-full bg-[var(--vs-bg-surface)] overflow-y-auto overflow-x-hidden text-xs text-[var(--vs-fg-primary)] font-sans select-none p-2 space-y-2"
    >
      {/* Table Row Filter Input */}
      <div className="flex items-center bg-[var(--vs-bg-menu)] border border-[var(--vs-border-separator)] focus-within:border-[var(--vs-accent)] rounded px-2 py-1 space-x-1.5 transition-all">
        <Search className="w-3.5 h-3.5 text-[var(--vs-fg-muted)] flex-shrink-0" />
        <input
          type="text"
          placeholder="Filter rows..."
          value={filterQuery}
          onChange={(e) => handleFilterChange(e.target.value)}
          className="bg-transparent text-xs text-[var(--vs-fg-active)] placeholder-[var(--vs-fg-muted)] outline-none flex-1 min-w-0"
        />
        {filterQuery && (
          <button
            type="button"
            onClick={() => handleFilterChange('')}
            className="text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)]"
            title="Clear filter"
            aria-label="Clear filter"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>

      {/* List of CSV/TSV Tables */}
      <div className="space-y-0.5 flex-1 overflow-y-auto">
        {workspaceCsvFiles.length === 0 ? (
          <div className="px-2 py-4 text-center space-y-2">
            <p className="text-[11px] text-[var(--vs-fg-muted)] italic leading-relaxed">
              No .csv or .tsv tables found in this workspace.
            </p>
            <button
              type="button"
              onClick={handleCreateNewMatrix}
              className="px-2.5 py-1 bg-[var(--vs-accent)] hover:bg-[var(--vs-accent)] text-[var(--vs-fg-on-accent)] rounded text-xs transition-colors cursor-pointer shadow-sm"
            >
              + Create Matrix
            </button>
          </div>
        ) : (
          workspaceCsvFiles.map((file) => {
            const isCurrent = file.name === gridTitle;
            const isTarget = file.name === extractionTarget;
            return (
              <div
                key={file.path || file.name}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setContextMenuPos({
                    x: e.clientX,
                    y: e.clientY,
                    targetFile: file,
                  });
                }}
                className={`flex items-center justify-between rounded transition-colors group ${
                  isCurrent
                    ? 'bg-[var(--vs-accent)]/20 text-[var(--vs-fg-info)] font-medium'
                    : 'hover:bg-[var(--vs-bg-menu)] text-[var(--vs-fg-primary)]'
                }`}
                title={`Click to open "${file.name}" (Right-click for options)`}
              >
                <button
                  type="button"
                  aria-current={isCurrent ? 'true' : undefined}
                  onClick={() => handleLoadWorkspaceCsv(file)}
                  className="flex items-center space-x-2 truncate min-w-0 flex-1 px-2 py-1.5 text-left"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--vs-fg-success)] flex-shrink-0" />
                  <span className="truncate text-xs">{file.name}</span>
                </button>

                <div className="flex items-center space-x-1 flex-shrink-0">
                  {/* Icon-only target indicator / selector */}
                  {isTarget ? (
                    <span
                      title="Active Extraction Target for AI Agent"
                      className="p-0.5 text-[var(--vs-fg-success)] flex items-center justify-center cursor-default"
                    >
                      <Target className="w-3.5 h-3.5" />
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSetExtractionTarget(file);
                      }}
                      title="Set as AI Agent Extraction Target"
                      className="opacity-0 group-hover:opacity-100 p-0.5 text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-success)] transition-opacity cursor-pointer flex items-center justify-center"
                    >
                      <Target className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Context Menu */}
      {contextMenuPos && (
        <DataGridSideBarContextMenu
          position={contextMenuPos}
          onClose={() => setContextMenuPos(null)}
          onOpenTable={handleLoadWorkspaceCsv}
          onOpenAsText={(file) => {
            if (onOpenFile) {
              onOpenFile(file, { asText: true });
            }
          }}
          onSetExtractionTarget={handleSetExtractionTarget}
          onRevealInExplorer={handleRevealInExplorer}
          onRenameTable={handleRenameTable}
          onDuplicateTable={handleDuplicateTable}
          onCopyPath={handleCopyPath}
          onDeleteTable={(file) => {
            handleDeleteCsv(undefined, file);
          }}
          onCreateNewTable={handleCreateNewMatrix}
        />
      )}
    </div>
  );
};
