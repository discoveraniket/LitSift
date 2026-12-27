/**
 * Pure menu descriptor builders for all 8 LitSift menus.
 * Zero React, JSX, Lucide, Tailwind, or src/components imports.
 */

import type { LogLevel } from '../agent/telemetry/logger';
import type { PaperTriageStatus } from '../services/paperTriageService';
import type { MenuEntry } from '../types/contributions';
import type {
  PaperMetadata,
  ReaderViewFormat,
} from '../utils/paperReaderUtils';

// ---------------------------------------------------------------------------
// 1. Application Menu (ActivityBar hamburger menu)
// ---------------------------------------------------------------------------

export interface BuildAppMenuOptions {
  hasWorkspace: boolean;
  shortcutLabel: string;
  onOpenFolder?: () => void;
  onOpenWorkspacePicker?: () => void;
  onCloseWorkspace?: () => void;
  onDeleteWorkspace?: () => void;
}

export function buildAppMenuEntries({
  hasWorkspace,
  shortcutLabel,
  onOpenFolder,
  onOpenWorkspacePicker,
  onCloseWorkspace,
  onDeleteWorkspace,
}: BuildAppMenuOptions): MenuEntry[] {
  const entries: MenuEntry[] = [
    { kind: 'heading', id: 'file-heading', label: 'File' },
  ];

  if (onOpenFolder) {
    entries.push({
      kind: 'item',
      id: 'open-folder',
      label: 'Open Folder…',
      icon: 'folder-open',
      iconTone: 'muted',
      onSelect: onOpenFolder,
    });
  }

  if (onOpenWorkspacePicker) {
    entries.push({
      kind: 'item',
      id: 'open-recent',
      label: 'Open Recent…',
      icon: 'history',
      iconTone: 'muted',
      shortcut: shortcutLabel,
      onSelect: onOpenWorkspacePicker,
    });
  }

  entries.push({ kind: 'separator', id: 'sep-workspace' });

  if (onCloseWorkspace) {
    entries.push({
      kind: 'item',
      id: 'close-workspace',
      label: 'Close Workspace',
      icon: 'x',
      iconTone: 'muted',
      disabled: !hasWorkspace,
      onSelect: onCloseWorkspace,
    });
  }

  if (onDeleteWorkspace) {
    entries.push({
      kind: 'item',
      id: 'delete-workspace',
      label: 'Delete Workspace…',
      icon: 'trash',
      iconTone: 'danger',
      tone: 'danger',
      disabled: !hasWorkspace,
      onSelect: onDeleteWorkspace,
    });
  }

  return entries;
}

// ---------------------------------------------------------------------------
// 2. Primary Side Bar Header Menu
// ---------------------------------------------------------------------------

export interface BuildWorkspaceHeaderMenuOptions {
  hasWorkspace: boolean;
  onOpenFolder?: () => void;
  onOpenWorkspacePicker?: () => void;
  onRenameWorkspace?: () => void;
  onRevealInExplorer?: () => void;
  onCloseWorkspace?: () => void;
  onDeleteWorkspace?: () => void;
}

export function buildWorkspaceHeaderMenuEntries({
  hasWorkspace,
  onOpenFolder,
  onOpenWorkspacePicker,
  onRenameWorkspace,
  onRevealInExplorer,
  onCloseWorkspace,
  onDeleteWorkspace,
}: BuildWorkspaceHeaderMenuOptions): MenuEntry[] {
  const entries: MenuEntry[] = [];

  if (onOpenFolder) {
    entries.push({
      kind: 'item',
      id: 'header-open-folder',
      label: 'Open Folder…',
      icon: 'folder-open',
      iconTone: 'muted',
      onSelect: onOpenFolder,
    });
  }

  if (onOpenWorkspacePicker) {
    entries.push({
      kind: 'item',
      id: 'header-switch-workspace',
      label: 'Switch Workspace…',
      icon: 'history',
      iconTone: 'muted',
      onSelect: onOpenWorkspacePicker,
    });
  }

  if (onOpenFolder || onOpenWorkspacePicker) {
    entries.push({ kind: 'separator', id: 'header-sep-1' });
  }

  if (onRenameWorkspace) {
    entries.push({
      kind: 'item',
      id: 'header-rename',
      label: 'Rename',
      icon: 'pencil',
      iconTone: 'muted',
      onSelect: onRenameWorkspace,
    });
  }

  if (hasWorkspace && onRevealInExplorer) {
    entries.push({
      kind: 'item',
      id: 'header-reveal',
      label: 'Reveal in File Explorer',
      icon: 'folder-open',
      iconTone: 'warning',
      onSelect: onRevealInExplorer,
    });
  }

  if (onCloseWorkspace) {
    entries.push({
      kind: 'item',
      id: 'header-close',
      label: 'Close Workspace',
      icon: 'x',
      iconTone: 'muted',
      onSelect: onCloseWorkspace,
    });
  }

  if (onDeleteWorkspace) {
    entries.push({
      kind: 'item',
      id: 'header-delete',
      label: 'Delete Workspace…',
      icon: 'trash',
      iconTone: 'danger',
      tone: 'danger',
      onSelect: onDeleteWorkspace,
    });
  }

  return entries;
}

// ---------------------------------------------------------------------------
// 3. Chat Header Overflow Menu
// ---------------------------------------------------------------------------

export interface BuildChatHeaderMenuOptions {
  onRenameThread: () => void;
  onExportMarkdown?: () => void;
  onClearThread?: () => void;
}

export function buildChatHeaderMenuEntries({
  onRenameThread,
  onExportMarkdown,
  onClearThread,
}: BuildChatHeaderMenuOptions): MenuEntry[] {
  const entries: MenuEntry[] = [
    {
      kind: 'item',
      id: 'chat-rename',
      label: 'Rename Thread',
      icon: 'pencil',
      iconTone: 'muted',
      onSelect: onRenameThread,
    },
  ];

  if (onExportMarkdown) {
    entries.push({
      kind: 'item',
      id: 'chat-export-md',
      label: 'Export as Markdown',
      onSelect: onExportMarkdown,
    });
  }

  if (onClearThread) {
    entries.push(
      { kind: 'separator', id: 'chat-sep-clear' },
      {
        kind: 'item',
        id: 'chat-clear',
        label: 'Clear Messages',
        tone: 'danger',
        hoverTone: 'danger',
        onSelect: onClearThread,
      },
    );
  }

  return entries;
}

// ---------------------------------------------------------------------------
// 4. Bottom Panel Overflow Menu (Output / Data Grid tabs)
// ---------------------------------------------------------------------------

const OUTPUT_LOG_LEVELS: ReadonlyArray<LogLevel | 'ALL'> = [
  'ALL',
  'INFO',
  'API',
  'TOOL',
  'WARN',
  'ERROR',
];

export interface BuildBottomPanelMenuOptions {
  activeTab: 'output' | 'grid';
  filterLevel: LogLevel | 'ALL';
  copied: boolean;
  gridActionState: {
    hasColumns: boolean;
    canExtract: boolean;
    canBackfill: boolean;
    isExtracting: boolean;
    disabledReason?: string;
  };
  canUndo: boolean;
  canRedo: boolean;
  undoDescription?: string | null;
  redoDescription?: string | null;
  onExtractOrStop: () => void;
  onBackfillMetadata: () => void;
  onAddRow: () => void;
  onAddColumn: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onOpenFullDataGrid: () => void;
  onSetFilterLevel: (level: LogLevel | 'ALL') => void;
  onCopyAllLogs: () => void;
  onClearLogs: () => void;
}

export function buildBottomPanelMenuEntries({
  activeTab,
  filterLevel,
  copied,
  gridActionState,
  canUndo,
  canRedo,
  undoDescription,
  redoDescription,
  onExtractOrStop,
  onBackfillMetadata,
  onAddRow,
  onAddColumn,
  onUndo,
  onRedo,
  onOpenFullDataGrid,
  onSetFilterLevel,
  onCopyAllLogs,
  onClearLogs,
}: BuildBottomPanelMenuOptions): MenuEntry[] {
  if (activeTab === 'grid') {
    return [
      {
        kind: 'item',
        id: 'bp-extract-or-stop',
        label: gridActionState.isExtracting
          ? 'Stop Extraction'
          : 'Extract Paper Data',
        icon: gridActionState.isExtracting ? 'x' : 'sparkles',
        iconTone: gridActionState.isExtracting ? 'danger' : 'accent',
        tone: gridActionState.isExtracting ? 'danger' : 'default',
        disabled: !gridActionState.isExtracting && !gridActionState.canExtract,
        tooltip: gridActionState.isExtracting
          ? 'Stop running extraction'
          : gridActionState.canExtract
            ? 'Extract structured rows from the active paper'
            : gridActionState.disabledReason,
        onSelect: onExtractOrStop,
      },
      {
        kind: 'item',
        id: 'bp-backfill',
        label: 'Backfill Missing Metadata',
        icon: 'refresh',
        iconTone: 'info',
        disabled: !gridActionState.canBackfill,
        tooltip: gridActionState.canBackfill
          ? 'Fill missing author/journal metadata on existing rows'
          : 'Open a workspace with grid rows first',
        onSelect: onBackfillMetadata,
      },
      {
        kind: 'item',
        id: 'bp-add-row',
        label: 'Add Row',
        icon: 'plus',
        iconTone: 'muted',
        disabled: !gridActionState.hasColumns,
        onSelect: onAddRow,
      },
      {
        kind: 'item',
        id: 'bp-add-column',
        label: 'Add Column',
        icon: 'plus',
        iconTone: 'muted',
        disabled: !gridActionState.hasColumns,
        onSelect: onAddColumn,
      },
      { kind: 'separator', id: 'bp-sep-history' },
      {
        kind: 'item',
        id: 'bp-undo',
        label: 'Undo',
        icon: 'undo',
        shortcut: 'Ctrl+Z',
        disabled: !canUndo,
        tooltip: canUndo
          ? `Undo: ${undoDescription || 'action'}`
          : 'Nothing to undo',
        onSelect: onUndo,
      },
      {
        kind: 'item',
        id: 'bp-redo',
        label: 'Redo',
        icon: 'redo',
        shortcut: 'Ctrl+Y',
        disabled: !canRedo,
        tooltip: canRedo
          ? `Redo: ${redoDescription || 'action'}`
          : 'Nothing to redo',
        onSelect: onRedo,
      },
      { kind: 'separator', id: 'bp-sep-open' },
      {
        kind: 'item',
        id: 'bp-open-full-grid',
        label: 'Open Full Data Grid',
        icon: 'table-2',
        iconTone: 'muted',
        onSelect: onOpenFullDataGrid,
      },
    ];
  }

  return [
    { kind: 'heading', id: 'bp-filter-heading', label: 'Filter Level' },
    ...OUTPUT_LOG_LEVELS.map<MenuEntry>((level) => ({
      kind: 'item',
      id: `bp-filter-${level}`,
      label: level,
      checked: filterLevel === level,
      tone: filterLevel === level ? 'info' : 'default',
      onSelect: () => onSetFilterLevel(level),
    })),
    { kind: 'separator', id: 'bp-sep-logs' },
    {
      kind: 'item',
      id: 'bp-copy-logs',
      label: copied ? 'Copied' : 'Copy All Logs',
      icon: 'copy',
      iconTone: 'muted',
      onSelect: onCopyAllLogs,
    },
    {
      kind: 'item',
      id: 'bp-clear-logs',
      label: 'Clear Logs',
      icon: 'trash',
      iconTone: 'danger',
      tone: 'danger',
      onSelect: onClearLogs,
    },
  ];
}

// ---------------------------------------------------------------------------
// 5. Editor Area Overflow Menu (Data Grid / Document / Paper)
// ---------------------------------------------------------------------------

export interface EditorTemplateOption {
  id: string;
  name: string;
}

export interface BuildEditorMenuOptions {
  isDataGridActive: boolean;
  isDocumentEditorTab: boolean;
  isPaperDoc: boolean;
  currentDocViewMode: 'edit' | 'preview' | 'split';
  currentFormat: ReaderViewFormat;
  metadata?: PaperMetadata;
  templates: ReadonlyArray<EditorTemplateOption>;
  onGridAction: (action: string, templateId?: string) => void;
  onConfigureSchemaKey: () => void;
  onToggleSplitView: () => void;
  onSetFormat: (format: ReaderViewFormat) => void;
  onToggleNativePdf: () => void;
  onOpenPdfWindow: () => void;
  onOpenPdfModal: () => void;
  onOpenSettings: () => void;
  onDeletePaper: () => void;
  onForkPaper?: () => void;
}

export function buildEditorMenuEntries({
  isDataGridActive,
  isDocumentEditorTab,
  isPaperDoc,
  currentDocViewMode,
  currentFormat,
  metadata,
  templates,
  onGridAction,
  onConfigureSchemaKey,
  onToggleSplitView,
  onSetFormat,
  onToggleNativePdf,
  onOpenPdfWindow,
  onOpenPdfModal,
  onOpenSettings,
  onDeletePaper,
  onForkPaper,
}: BuildEditorMenuOptions): MenuEntry[] {
  const entries: MenuEntry[] = [];

  if (isDataGridActive) {
    entries.push(
      { kind: 'heading', id: 'ed-grid-heading', label: 'Table Actions' },
      {
        kind: 'item',
        id: 'ed-grid-save',
        label: 'Save to Workspace (.csv)',
        icon: 'save',
        iconTone: 'info',
        onSelect: () => onGridAction('save_workspace'),
      },
      {
        kind: 'item',
        id: 'ed-grid-backfill',
        label: 'Backfill Missing Metadata',
        icon: 'refresh',
        iconTone: 'accent',
        onSelect: () => onGridAction('backfill_metadata'),
      },
      {
        kind: 'item',
        id: 'ed-grid-schema-key',
        label: 'Configure Schema Row Key...',
        icon: 'key-round',
        iconTone: 'accent',
        onSelect: onConfigureSchemaKey,
      },
      {
        kind: 'item',
        id: 'ed-grid-reset-dims',
        label: 'Restore Default Dimensions',
        icon: 'rotate-ccw',
        iconTone: 'muted',
        onSelect: () => onGridAction('reset_dimensions'),
      },
      { kind: 'separator', id: 'ed-sep-templates' },
      { kind: 'heading', id: 'ed-templates-heading', label: 'Apply Template' },
      ...templates.map<MenuEntry>((template) => ({
        kind: 'item',
        id: `ed-template-${template.id}`,
        label: template.name,
        onSelect: () => onGridAction('apply_template', template.id),
      })),
      { kind: 'separator', id: 'ed-sep-import' },
      { kind: 'heading', id: 'ed-import-heading', label: 'Import' },
      {
        kind: 'item',
        id: 'ed-import-csv',
        label: 'Import CSV File...',
        icon: 'upload',
        iconTone: 'muted',
        onSelect: () => onGridAction('import_csv'),
      },
      {
        kind: 'item',
        id: 'ed-import-schema',
        label: 'Import Schema JSON...',
        icon: 'file-code',
        iconTone: 'muted',
        onSelect: () => onGridAction('import_schema'),
      },
      { kind: 'separator', id: 'ed-sep-export' },
      { kind: 'heading', id: 'ed-export-heading', label: 'Export' },
      {
        kind: 'item',
        id: 'ed-export-csv',
        label: 'Export CSV (.csv)',
        icon: 'download',
        iconTone: 'success',
        onSelect: () => onGridAction('export_csv'),
      },
      {
        kind: 'item',
        id: 'ed-export-bib',
        label: 'Export BibTeX (.bib)',
        icon: 'download',
        iconTone: 'info',
        onSelect: () => onGridAction('export_bibtex'),
      },
      {
        kind: 'item',
        id: 'ed-export-ris',
        label: 'Export RIS (.ris)',
        icon: 'download',
        iconTone: 'warning',
        onSelect: () => onGridAction('export_ris'),
      },
      {
        kind: 'item',
        id: 'ed-export-schema',
        label: 'Export Schema (.json)',
        icon: 'file-code',
        iconTone: 'accent',
        onSelect: () => onGridAction('export_schema'),
      },
      { kind: 'separator', id: 'ed-sep-clear' },
      {
        kind: 'item',
        id: 'ed-clear-table',
        label: 'Clear Table',
        icon: 'trash',
        iconTone: 'danger',
        tone: 'danger',
        onSelect: () => onGridAction('clear_table'),
      },
    );
  }

  if (isDocumentEditorTab) {
    entries.push(
      { kind: 'heading', id: 'ed-doc-heading', label: 'Editor View' },
      {
        kind: 'item',
        id: 'ed-doc-split',
        label: 'Split View (Side-by-Side)',
        icon: 'split',
        iconTone: 'muted',
        checked: currentDocViewMode === 'split',
        onSelect: onToggleSplitView,
      },
      { kind: 'separator', id: 'ed-sep-doc' },
    );
  }

  if (isPaperDoc) {
    entries.push(
      { kind: 'heading', id: 'ed-format-heading', label: 'Companion Formats' },
      {
        kind: 'item',
        id: 'ed-format-llm',
        label: 'LLM Context (.llm.txt)',
        icon: 'cpu',
        iconTone: 'info',
        checked: currentFormat === 'llm',
        tone: currentFormat === 'llm' ? 'info' : 'default',
        onSelect: () => onSetFormat('llm'),
      },
      {
        kind: 'item',
        id: 'ed-format-json',
        label: 'BioC JSON (.json)',
        icon: 'database',
        iconTone: 'success',
        checked: currentFormat === 'json',
        tone: currentFormat === 'json' ? 'info' : 'default',
        onSelect: () => onSetFormat('json'),
      },
      {
        kind: 'item',
        id: 'ed-format-source',
        label: 'Raw Markdown (.md)',
        icon: 'code',
        iconTone: 'warning',
        checked: currentFormat === 'source',
        tone: currentFormat === 'source' ? 'info' : 'default',
        onSelect: () => onSetFormat('source'),
      },
    );

    // Add "Edit Copy (Standalone)" if onForkPaper is provided
    if (onForkPaper) {
      entries.push(
        { kind: 'separator', id: 'ed-sep-fork' },
        {
          kind: 'item',
          id: 'ed-fork-edit',
          label: 'Edit Copy (Standalone)…',
          icon: 'pencil',
          iconTone: 'info',
          tone: 'info',
          onSelect: onForkPaper,
        },
      );
    }

    const publisherUrl =
      metadata?.publisherUrl ||
      (metadata?.doi ? `https://doi.org/${metadata.doi}` : metadata?.oaUrl);

    if (publisherUrl || metadata?.doi || metadata?.pmcid || metadata?.pmid) {
      entries.push(
        { kind: 'separator', id: 'ed-sep-links' },
        { kind: 'heading', id: 'ed-links-heading', label: 'Publication Links' },
      );

      if (publisherUrl) {
        entries.push({
          kind: 'link',
          id: 'ed-link-publisher',
          label: 'Publisher Webpage',
          href: publisherUrl,
          icon: 'globe',
          iconTone: 'info',
          tone: 'info',
          tooltip: 'Open original publisher webpage',
        });
      }

      if (metadata?.doi) {
        entries.push({
          kind: 'link',
          id: 'ed-link-doi',
          label: metadata.doi,
          href: `https://doi.org/${metadata.doi}`,
          badge: 'DOI',
          monospace: true,
          tooltip: `Open DOI: ${metadata.doi}`,
        });
      }

      if (metadata?.pmid) {
        entries.push({
          kind: 'link',
          id: 'ed-link-pmid',
          label: metadata.pmid,
          href: `https://pubmed.ncbi.nlm.nih.gov/${metadata.pmid}`,
          badge: 'PMID',
          tone: 'warning',
          monospace: true,
          tooltip: `View on PubMed: ${metadata.pmid}`,
        });
      }

      if (metadata?.pmcid) {
        entries.push({
          kind: 'link',
          id: 'ed-link-pmc',
          label: metadata.pmcid,
          href: `https://europepmc.org/article/PMC/${metadata.pmcid.replace(/^PMC/i, '')}`,
          badge: 'PMC',
          tone: 'success',
          monospace: true,
          tooltip: `View on Europe PMC: ${metadata.pmcid}`,
        });
      }
    }

    entries.push(
      { kind: 'separator', id: 'ed-sep-actions' },
      { kind: 'heading', id: 'ed-actions-heading', label: 'Actions' },
    );

    if (currentFormat === 'pdf') {
      entries.push(
        {
          kind: 'item',
          id: 'ed-toggle-native-pdf',
          label: 'Toggle Native PDF Viewer',
          icon: 'file-code',
          iconTone: 'info',
          tooltip: 'Toggle between Canvas view and Native browser PDF viewer',
          onSelect: onToggleNativePdf,
        },
        {
          kind: 'item',
          id: 'ed-open-pdf-window',
          label: 'Open PDF in New Window',
          icon: 'external-link',
          iconTone: 'info',
          tone: 'info',
          tooltip: 'Open PDF in external browser tab',
          onSelect: onOpenPdfWindow,
        },
      );
    }

    entries.push({
      kind: 'item',
      id: 'ed-attach-pdf',
      label: 'Attach or Download PDF...',
      icon: 'paperclip',
      iconTone: 'info',
      tooltip: 'Attach or download PDF',
      onSelect: onOpenPdfModal,
    });
  }

  entries.push({
    kind: 'item',
    id: 'ed-reader-settings',
    label: 'Reader Settings...',
    icon: 'settings',
    iconTone: 'muted',
    onSelect: onOpenSettings,
  });

  if (isPaperDoc) {
    entries.push(
      { kind: 'separator', id: 'ed-sep-delete' },
      {
        kind: 'item',
        id: 'ed-delete-paper',
        label: 'Delete Paper from Workspace...',
        icon: 'trash',
        iconTone: 'danger',
        tone: 'danger',
        hoverTone: 'danger',
        tooltip: 'Permanently remove paper and companion files from workspace',
        onSelect: onDeletePaper,
      },
    );
  }

  return entries;
}

// ---------------------------------------------------------------------------
// 6. Explorer Right-Click Context Menu
// ---------------------------------------------------------------------------

export interface BuildExplorerContextMenuOptions {
  hasTarget: boolean;
  isPaper: boolean;
  isOther: boolean;
  isTabular: boolean;
  hasClipboard: boolean;
  currentStatus?: PaperTriageStatus;
  onOpenInDataGrid?: () => void;
  onOpenAsText?: () => void;
  onMoveToStatus?: (status: PaperTriageStatus) => void;
  onRevealInExplorer?: () => void;
  onNewFile: () => void;
  onNewFolder: () => void;
  onCut: () => void;
  onCopy: () => void;
  onPaste: () => void;
  onRename: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onCopyPath: () => void;
  onAskAgent: () => void;
}

export function buildExplorerContextMenuEntries({
  hasTarget,
  isPaper,
  isOther,
  isTabular,
  hasClipboard,
  currentStatus,
  onOpenInDataGrid,
  onOpenAsText,
  onMoveToStatus,
  onRevealInExplorer,
  onNewFile,
  onNewFolder,
  onCut,
  onCopy,
  onPaste,
  onRename,
  onDuplicate,
  onDelete,
  onCopyPath,
  onAskAgent,
}: BuildExplorerContextMenuOptions): MenuEntry[] {
  const entries: MenuEntry[] = [];

  if (hasTarget && isTabular) {
    if (onOpenInDataGrid) {
      entries.push({
        kind: 'item',
        id: 'exp-open-grid',
        label: 'Open in Data Grid',
        icon: 'file-spreadsheet',
        iconTone: 'success',
        onSelect: onOpenInDataGrid,
      });
    }
    if (onOpenAsText) {
      entries.push({
        kind: 'item',
        id: 'exp-open-text',
        label: 'Open as Text',
        icon: 'file-text',
        iconTone: 'muted',
        onSelect: onOpenAsText,
      });
    }
    entries.push({ kind: 'separator', id: 'exp-sep-tabular' });
  }

  if (hasTarget && onMoveToStatus) {
    if (isPaper && currentStatus !== 'done') {
      entries.push({
        kind: 'item',
        id: 'exp-mark-done',
        label: 'Mark as Done',
        icon: 'check',
        iconTone: 'success',
        tone: 'success',
        shortcut: 'D',
        onSelect: () => onMoveToStatus('done'),
      });
    }
    if (isPaper && currentStatus !== 'review') {
      entries.push({
        kind: 'item',
        id: 'exp-mark-review',
        label: 'Mark for Review',
        icon: 'clock',
        iconTone: 'warning',
        tone: 'warning',
        shortcut: 'R',
        onSelect: () => onMoveToStatus('review'),
      });
    }
    if (currentStatus !== 'pending') {
      entries.push({
        kind: 'item',
        id: 'exp-move-pending',
        label:
          currentStatus === 'deleted'
            ? 'Restore to Pending'
            : 'Move to Pending',
        icon: 'inbox',
        iconTone: 'info',
        tone: 'info',
        shortcut: 'P',
        onSelect: () => onMoveToStatus('pending'),
      });
    }
    if (currentStatus !== 'deleted') {
      entries.push({
        kind: 'item',
        id: 'exp-move-deleted',
        label: 'Move to Deleted',
        icon: 'trash',
        iconTone: 'danger',
        tone: 'danger',
        shortcut: 'Del',
        onSelect: () => onMoveToStatus('deleted'),
      });
    }
    entries.push({ kind: 'separator', id: 'exp-sep-triage' });
  }

  if (onRevealInExplorer) {
    entries.push({
      kind: 'item',
      id: 'exp-reveal',
      label: 'Reveal in File Explorer',
      icon: 'folder-open',
      iconTone: 'warning',
      shortcut: 'Shift+Alt+R',
      onSelect: onRevealInExplorer,
    });
  }

  entries.push(
    {
      kind: 'item',
      id: 'exp-new-file',
      label: 'New File',
      icon: 'file-plus',
      iconTone: 'info',
      shortcut: '.txt',
      onSelect: onNewFile,
    },
    {
      kind: 'item',
      id: 'exp-new-folder',
      label: 'New Folder',
      icon: 'folder-plus',
      iconTone: 'warning',
      onSelect: onNewFolder,
    },
    { kind: 'separator', id: 'exp-sep-clip' },
  );

  if (hasTarget) {
    entries.push(
      {
        kind: 'item',
        id: 'exp-cut',
        label: 'Cut',
        icon: 'scissors',
        iconTone: 'muted',
        shortcut: 'Ctrl+X',
        onSelect: onCut,
      },
      {
        kind: 'item',
        id: 'exp-copy',
        label: 'Copy',
        icon: 'copy',
        iconTone: 'muted',
        shortcut: 'Ctrl+C',
        onSelect: onCopy,
      },
    );
  }

  entries.push({
    kind: 'item',
    id: 'exp-paste',
    label: 'Paste',
    icon: 'clipboard-paste',
    iconTone: 'success',
    shortcut: 'Ctrl+V',
    disabled: !hasClipboard,
    onSelect: onPaste,
  });

  if (hasTarget) {
    entries.push(
      { kind: 'separator', id: 'exp-sep-manage' },
      {
        kind: 'item',
        id: 'exp-rename',
        label: 'Rename',
        icon: 'pencil',
        iconTone: 'muted',
        shortcut: 'F2',
        onSelect: onRename,
      },
    );

    if (isOther) {
      entries.push({
        kind: 'item',
        id: 'exp-duplicate',
        label: 'Duplicate',
        icon: 'copy',
        iconTone: 'muted',
        onSelect: onDuplicate,
      });
    }

    if (currentStatus === 'deleted') {
      entries.push({
        kind: 'item',
        id: 'exp-perm-delete',
        label: 'Permanently Delete from Disk',
        icon: 'trash',
        iconTone: 'danger',
        tone: 'danger',
        hoverTone: 'danger',
        shortcut: 'Del',
        onSelect: onDelete,
      });
    }

    entries.push(
      {
        kind: 'item',
        id: 'exp-copy-path',
        label: 'Copy Relative Path',
        icon: 'link',
        iconTone: 'muted',
        onSelect: onCopyPath,
      },
      {
        kind: 'item',
        id: 'exp-ask-agent',
        label: 'Ask Agent about File',
        icon: 'sparkles',
        iconTone: 'accent',
        tone: 'accent',
        onSelect: onAskAgent,
      },
    );
  }

  return entries;
}

// ---------------------------------------------------------------------------
// 7. Data Grid Sidebar Right-Click Context Menu
// ---------------------------------------------------------------------------

export interface BuildDataGridSideBarContextMenuOptions {
  hasTargetFile: boolean;
  onOpenTable?: () => void;
  onOpenAsText?: () => void;
  onSetExtractionTarget?: () => void;
  onRevealInExplorer?: () => void;
  onRenameTable?: () => void;
  onDuplicateTable?: () => void;
  onCopyPath?: () => void;
  onDeleteTable?: () => void;
  onCreateNewTable: () => void;
}

export function buildDataGridSideBarContextMenuEntries({
  hasTargetFile,
  onOpenTable,
  onOpenAsText,
  onSetExtractionTarget,
  onRevealInExplorer,
  onRenameTable,
  onDuplicateTable,
  onCopyPath,
  onDeleteTable,
  onCreateNewTable,
}: BuildDataGridSideBarContextMenuOptions): MenuEntry[] {
  if (!hasTargetFile) {
    const entries: MenuEntry[] = [
      {
        kind: 'item',
        id: 'dg-empty-new',
        label: 'New Table',
        icon: 'plus',
        iconTone: 'muted',
        onSelect: onCreateNewTable,
      },
    ];
    if (onRevealInExplorer) {
      entries.push({
        kind: 'item',
        id: 'dg-empty-reveal',
        label: 'Reveal in File Explorer',
        icon: 'folder-open',
        iconTone: 'warning',
        onSelect: onRevealInExplorer,
      });
    }
    return entries;
  }

  const entries: MenuEntry[] = [];

  if (onOpenTable) {
    entries.push({
      kind: 'item',
      id: 'dg-open',
      label: 'Open Table',
      icon: 'file-spreadsheet',
      iconTone: 'success',
      onSelect: onOpenTable,
    });
  }
  if (onOpenAsText) {
    entries.push({
      kind: 'item',
      id: 'dg-open-text',
      label: 'Open as Text',
      icon: 'file-text',
      iconTone: 'muted',
      onSelect: onOpenAsText,
    });
  }
  if (onSetExtractionTarget) {
    entries.push({
      kind: 'item',
      id: 'dg-set-target',
      label: 'Set as Extraction Target',
      icon: 'target',
      iconTone: 'accent',
      onSelect: onSetExtractionTarget,
    });
  }
  if (onRevealInExplorer) {
    entries.push({
      kind: 'item',
      id: 'dg-reveal',
      label: 'Reveal in File Explorer',
      icon: 'folder-open',
      iconTone: 'warning',
      onSelect: onRevealInExplorer,
    });
  }

  entries.push({ kind: 'separator', id: 'dg-sep-1' });

  if (onRenameTable) {
    entries.push({
      kind: 'item',
      id: 'dg-rename',
      label: 'Rename',
      icon: 'pencil',
      iconTone: 'muted',
      shortcut: 'F2',
      onSelect: onRenameTable,
    });
  }
  if (onDuplicateTable) {
    entries.push({
      kind: 'item',
      id: 'dg-duplicate',
      label: 'Duplicate',
      icon: 'files',
      iconTone: 'muted',
      onSelect: onDuplicateTable,
    });
  }
  if (onCopyPath) {
    entries.push({
      kind: 'item',
      id: 'dg-copy-path',
      label: 'Copy Path',
      icon: 'copy',
      iconTone: 'muted',
      onSelect: onCopyPath,
    });
  }

  entries.push(
    { kind: 'separator', id: 'dg-sep-2' },
    {
      kind: 'item',
      id: 'dg-new',
      label: 'New Table',
      icon: 'plus',
      iconTone: 'muted',
      onSelect: onCreateNewTable,
    },
  );

  if (onDeleteTable) {
    entries.push(
      { kind: 'separator', id: 'dg-sep-delete' },
      {
        kind: 'item',
        id: 'dg-delete',
        label: 'Delete Table',
        icon: 'trash',
        iconTone: 'danger',
        tone: 'danger',
        shortcut: 'Del',
        onSelect: onDeleteTable,
      },
    );
  }

  return entries;
}

// ---------------------------------------------------------------------------
// 8. Grid Canvas Right-Click Context Menu (row / column / cell)
// ---------------------------------------------------------------------------

export interface BuildGridCanvasContextMenuOptions {
  type: 'row' | 'column' | 'cell';
  hasRow: boolean;
  hasColumn: boolean;
  targetRowsCount: number;
  selectedRowCount: number;
  selectedColCount: number;
  isPinned: boolean;
  isFirstCol: boolean;
  isLastCol: boolean;
  isEssentialCol: boolean;
  // Row actions
  onInsertRowAbove?: () => void;
  onInsertRowBelow?: () => void;
  onSplitRow?: () => void;
  onMergeRows?: () => void;
  onCopyRowValues?: () => void;
  onDeleteRowOrSelection?: () => void;
  // Column actions
  onTogglePinColumn?: () => void;
  onStartRenameColumn?: () => void;
  onSortAsc?: () => void;
  onSortDesc?: () => void;
  onMoveColumnLeft?: () => void;
  onMoveColumnRight?: () => void;
  onMergeColumns?: () => void;
  onHideColumn?: () => void;
  onDeleteColumn?: () => void;
  // Cell actions
  onCopyCell?: () => void;
  onPasteCell?: () => void;
  onDeleteSingleRow?: () => void;
}

export function buildGridCanvasContextMenuEntries({
  type,
  hasRow,
  hasColumn,
  targetRowsCount,
  selectedRowCount,
  selectedColCount,
  isPinned,
  isFirstCol,
  isLastCol,
  isEssentialCol,
  onInsertRowAbove,
  onInsertRowBelow,
  onSplitRow,
  onMergeRows,
  onCopyRowValues,
  onDeleteRowOrSelection,
  onTogglePinColumn,
  onStartRenameColumn,
  onSortAsc,
  onSortDesc,
  onMoveColumnLeft,
  onMoveColumnRight,
  onMergeColumns,
  onHideColumn,
  onDeleteColumn,
  onCopyCell,
  onPasteCell,
  onDeleteSingleRow,
}: BuildGridCanvasContextMenuOptions): MenuEntry[] {
  if (type === 'row' && hasRow) {
    const entries: MenuEntry[] = [];
    if (onInsertRowAbove) {
      entries.push({
        kind: 'item',
        id: 'gc-row-above',
        label: 'Insert Row Above',
        icon: 'plus',
        iconTone: 'muted',
        onSelect: onInsertRowAbove,
      });
    }
    if (onInsertRowBelow) {
      entries.push({
        kind: 'item',
        id: 'gc-row-below',
        label: 'Insert Row Below',
        icon: 'plus',
        iconTone: 'muted',
        onSelect: onInsertRowBelow,
      });
    }
    entries.push({ kind: 'separator', id: 'gc-row-sep-1' });
    if (onSplitRow) {
      entries.push({
        kind: 'item',
        id: 'gc-row-split',
        label: 'Split Row (Clone Meta)',
        icon: 'split',
        iconTone: 'info',
        onSelect: onSplitRow,
      });
    }
    if (selectedRowCount >= 2 && onMergeRows) {
      entries.push({
        kind: 'item',
        id: 'gc-row-merge',
        label: `Merge ${selectedRowCount} Selected Rows`,
        icon: 'columns',
        iconTone: 'accent',
        tone: 'accent',
        onSelect: onMergeRows,
      });
    }
    if (onCopyRowValues) {
      entries.push({
        kind: 'item',
        id: 'gc-row-copy',
        label: 'Copy Row',
        icon: 'copy',
        iconTone: 'muted',
        shortcut: 'Ctrl+C',
        onSelect: onCopyRowValues,
      });
    }
    if (onDeleteRowOrSelection) {
      entries.push(
        { kind: 'separator', id: 'gc-row-sep-2' },
        {
          kind: 'item',
          id: 'gc-row-delete',
          label: `Delete ${targetRowsCount > 1 ? `${targetRowsCount} Rows` : 'Row'}`,
          icon: 'trash',
          iconTone: 'danger',
          tone: 'danger',
          shortcut: 'Del',
          onSelect: onDeleteRowOrSelection,
        },
      );
    }
    return entries;
  }

  if (type === 'column' && hasColumn) {
    const entries: MenuEntry[] = [];
    if (onTogglePinColumn) {
      entries.push({
        kind: 'item',
        id: 'gc-col-pin',
        label: isPinned ? 'Unpin from Left' : 'Pin to Left',
        icon: isPinned ? 'pin-off' : 'pin',
        iconTone: isPinned ? 'info' : 'muted',
        onSelect: onTogglePinColumn,
      });
    }
    if (onStartRenameColumn) {
      entries.push({
        kind: 'item',
        id: 'gc-col-rename',
        label: 'Rename Column',
        icon: 'pencil',
        iconTone: 'muted',
        shortcut: 'Enter',
        onSelect: onStartRenameColumn,
      });
    }
    if (onSortAsc || onSortDesc) {
      entries.push({ kind: 'separator', id: 'gc-col-sep-sort' });
      if (onSortAsc) {
        entries.push({
          kind: 'item',
          id: 'gc-col-sort-asc',
          label: 'Sort Ascending',
          icon: 'arrow-up',
          iconTone: 'muted',
          onSelect: onSortAsc,
        });
      }
      if (onSortDesc) {
        entries.push({
          kind: 'item',
          id: 'gc-col-sort-desc',
          label: 'Sort Descending',
          icon: 'arrow-down',
          iconTone: 'muted',
          onSelect: onSortDesc,
        });
      }
    }
    if (onMoveColumnLeft || onMoveColumnRight) {
      entries.push(
        { kind: 'separator', id: 'gc-col-sep-move' },
        {
          kind: 'item',
          id: 'gc-col-move-left',
          label: 'Move Left',
          icon: 'arrow-left',
          disabled: isFirstCol || !onMoveColumnLeft,
          onSelect: () => onMoveColumnLeft?.(),
        },
        {
          kind: 'item',
          id: 'gc-col-move-right',
          label: 'Move Right',
          icon: 'arrow-right',
          disabled: isLastCol || !onMoveColumnRight,
          onSelect: () => onMoveColumnRight?.(),
        },
      );
    }
    if (selectedColCount >= 2 && onMergeColumns) {
      entries.push(
        { kind: 'separator', id: 'gc-col-sep-merge' },
        {
          kind: 'item',
          id: 'gc-col-merge',
          label: `Merge ${selectedColCount} Selected Columns...`,
          icon: 'columns',
          iconTone: 'accent',
          tone: 'accent',
          onSelect: onMergeColumns,
        },
      );
    }
    if (onHideColumn) {
      entries.push(
        { kind: 'separator', id: 'gc-col-sep-hide' },
        {
          kind: 'item',
          id: 'gc-col-hide',
          label: 'Hide Column',
          icon: 'eye-off',
          iconTone: 'muted',
          onSelect: onHideColumn,
        },
      );
    }
    if (onDeleteColumn) {
      entries.push(
        { kind: 'separator', id: 'gc-col-sep-delete' },
        isEssentialCol
          ? {
              kind: 'item',
              id: 'gc-col-delete-locked',
              label: 'Delete Column',
              icon: 'trash',
              trailingIcon: 'lock',
              trailingIconTone: 'warning',
              disabled: true,
              tooltip:
                'Essential column cannot be deleted. Clear table to remove.',
              onSelect: () => {},
            }
          : {
              kind: 'item',
              id: 'gc-col-delete',
              label: 'Delete Column',
              icon: 'trash',
              iconTone: 'danger',
              tone: 'danger',
              onSelect: onDeleteColumn,
            },
      );
    }
    return entries;
  }

  if (type === 'cell' && hasRow && hasColumn) {
    const entries: MenuEntry[] = [];
    if (onCopyCell) {
      entries.push({
        kind: 'item',
        id: 'gc-cell-copy',
        label: 'Copy Cell',
        icon: 'copy',
        iconTone: 'muted',
        shortcut: 'Ctrl+C',
        onSelect: onCopyCell,
      });
    }
    if (onPasteCell) {
      entries.push({
        kind: 'item',
        id: 'gc-cell-paste',
        label: 'Paste',
        icon: 'clipboard-paste',
        iconTone: 'muted',
        shortcut: 'Ctrl+V',
        onSelect: onPasteCell,
      });
    }
    entries.push({ kind: 'separator', id: 'gc-cell-sep' });
    if (onInsertRowBelow) {
      entries.push({
        kind: 'item',
        id: 'gc-cell-insert-below',
        label: 'Insert Row Below',
        icon: 'plus',
        iconTone: 'muted',
        onSelect: onInsertRowBelow,
      });
    }
    if (onDeleteSingleRow) {
      entries.push({
        kind: 'item',
        id: 'gc-cell-delete-row',
        label: 'Delete Row',
        icon: 'trash',
        iconTone: 'danger',
        tone: 'danger',
        onSelect: onDeleteSingleRow,
      });
    }
    return entries;
  }

  return [];
}
