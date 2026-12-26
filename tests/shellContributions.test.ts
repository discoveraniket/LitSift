import { describe, expect, it, vi } from 'vitest';
import {
  buildPaperFormatAction,
  buildPaperSplitAction,
  buildPmcStatusBadge,
} from '../src/shell/badges';
import {
  buildAppMenuEntries,
  buildBottomPanelMenuEntries,
  buildDataGridSideBarContextMenuEntries,
  buildEditorMenuEntries,
  buildExplorerContextMenuEntries,
  buildGridCanvasContextMenuEntries,
} from '../src/shell/menus';
import { buildActivityBarItems } from '../src/shell/navigation';
import { buildStatusBarItems } from '../src/shell/statusBar';
import { buildBottomPanelTabs } from '../src/shell/tabs';

const noop = () => {};

describe('shell navigation & tabs', () => {
  it('builds activity bar top/bottom descriptors with active state', () => {
    const result = buildActivityBarItems({
      activeItem: 'data-grid',
      onSelectItem: noop,
      onOpenSettings: noop,
    });
    expect(result.top.map((item) => item.id)).toEqual([
      'explorer',
      'paper-search',
      'data-grid',
      'pdf-sync',
    ]);
    expect(result.top.find((item) => item.id === 'data-grid')?.active).toBe(
      true,
    );
    expect(result.bottom.map((item) => item.id)).toEqual([
      'accounts',
      'settings',
    ]);
  });

  it('builds bottom panel tabs matching surface contract', () => {
    expect(buildBottomPanelTabs()).toEqual([
      { id: 'output', label: 'Output', activeSurface: 'panel' },
      { id: 'grid', label: 'Data Grid', activeSurface: 'editor' },
    ]);
  });
});

describe('shell menu builders', () => {
  it('disables Close and Delete workspace in app menu when no workspace is open', () => {
    const entries = buildAppMenuEntries({
      hasWorkspace: false,
      shortcutLabel: 'Ctrl+R',
      onOpenFolder: noop,
      onOpenWorkspacePicker: noop,
      onCloseWorkspace: noop,
      onDeleteWorkspace: noop,
    });
    const closeItem = entries.find((e) => e.id === 'close-workspace');
    const deleteItem = entries.find((e) => e.id === 'delete-workspace');
    const recentItem = entries.find((e) => e.id === 'open-recent');

    expect(closeItem?.kind === 'item' && closeItem.disabled).toBe(true);
    expect(
      deleteItem?.kind === 'item' &&
        deleteItem.disabled &&
        deleteItem.tone === 'danger',
    ).toBe(true);
    expect(recentItem?.kind === 'item' && recentItem.shortcut).toBe('Ctrl+R');
  });

  it('builds bottom panel menu entries for both grid and output tabs', () => {
    const gridEntries = buildBottomPanelMenuEntries({
      activeTab: 'grid',
      filterLevel: 'ALL',
      copied: false,
      gridActionState: {
        hasColumns: true,
        canExtract: false,
        canBackfill: true,
        isExtracting: true,
      },
      canUndo: false,
      canRedo: true,
      redoDescription: 'Edit cell',
      onExtractOrStop: noop,
      onBackfillMetadata: noop,
      onAddRow: noop,
      onAddColumn: noop,
      onUndo: noop,
      onRedo: noop,
      onOpenFullDataGrid: noop,
      onSetFilterLevel: noop,
      onCopyAllLogs: noop,
      onClearLogs: noop,
    });
    const extractItem = gridEntries.find((e) => e.id === 'bp-extract-or-stop');
    const redoItem = gridEntries.find((e) => e.id === 'bp-redo');
    expect(extractItem?.kind === 'item' && extractItem.label).toBe(
      'Stop Extraction',
    );
    expect(redoItem?.kind === 'item' && redoItem.shortcut).toBe('Ctrl+Y');
    expect(redoItem?.kind === 'item' && redoItem.tooltip).toBe(
      'Redo: Edit cell',
    );

    const outputEntries = buildBottomPanelMenuEntries({
      activeTab: 'output',
      filterLevel: 'ERROR',
      copied: true,
      gridActionState: {
        hasColumns: false,
        canExtract: false,
        canBackfill: false,
        isExtracting: false,
      },
      canUndo: false,
      canRedo: false,
      onExtractOrStop: noop,
      onBackfillMetadata: noop,
      onAddRow: noop,
      onAddColumn: noop,
      onUndo: noop,
      onRedo: noop,
      onOpenFullDataGrid: noop,
      onSetFilterLevel: noop,
      onCopyAllLogs: noop,
      onClearLogs: noop,
    });
    const errFilter = outputEntries.find((e) => e.id === 'bp-filter-ERROR');
    const copyItem = outputEntries.find((e) => e.id === 'bp-copy-logs');
    expect(errFilter?.kind === 'item' && errFilter.checked).toBe(true);
    expect(copyItem?.kind === 'item' && copyItem.label).toBe('Copied');
  });

  it('builds editor menu entries with templates and publication link items', () => {
    const entries = buildEditorMenuEntries({
      isDataGridActive: false,
      isDocumentEditorTab: false,
      isPaperDoc: true,
      currentDocViewMode: 'edit',
      currentFormat: 'pdf',
      metadata: {
        doi: '10.1000/xyz',
        pmid: '123456',
        pmcid: 'PMC987654',
      },
      templates: [{ id: 'pico', name: 'Systematic Review (PICO)' }],
      onGridAction: noop,
      onConfigureSchemaKey: noop,
      onToggleSplitView: noop,
      onSetFormat: noop,
      onToggleNativePdf: noop,
      onOpenPdfWindow: noop,
      onOpenPdfModal: noop,
      onOpenSettings: noop,
      onDeletePaper: noop,
    });

    const doiLink = entries.find((e) => e.id === 'ed-link-doi');
    const pmcLink = entries.find((e) => e.id === 'ed-link-pmc');
    expect(doiLink?.kind === 'link' && doiLink.badge).toBe('DOI');
    expect(pmcLink?.kind === 'link' && pmcLink.href).toBe(
      'https://europepmc.org/article/PMC/987654',
    );
    expect(entries.some((e) => e.id === 'ed-toggle-native-pdf')).toBe(true);
    expect(entries.some((e) => e.id === 'ed-delete-paper')).toBe(true);
  });

  it('builds explorer context menu with deleted-item restore & hard delete', () => {
    const entries = buildExplorerContextMenuEntries({
      hasTarget: true,
      isPaper: true,
      isOther: false,
      isTabular: false,
      hasClipboard: false,
      currentStatus: 'deleted',
      onMoveToStatus: noop,
      onNewFile: noop,
      onNewFolder: noop,
      onCut: noop,
      onCopy: noop,
      onPaste: noop,
      onRename: noop,
      onDuplicate: noop,
      onDelete: noop,
      onCopyPath: noop,
      onAskAgent: noop,
    });

    const restoreItem = entries.find((e) => e.id === 'exp-move-pending');
    const permDelete = entries.find((e) => e.id === 'exp-perm-delete');
    const pasteItem = entries.find((e) => e.id === 'exp-paste');
    expect(restoreItem?.kind === 'item' && restoreItem.label).toBe(
      'Restore to Pending',
    );
    expect(permDelete?.kind === 'item' && permDelete.hoverTone).toBe('danger');
    expect(pasteItem?.kind === 'item' && pasteItem.disabled).toBe(true);
  });

  it('builds data grid sidebar menu for empty area vs target file', () => {
    const empty = buildDataGridSideBarContextMenuEntries({
      hasTargetFile: false,
      onRevealInExplorer: noop,
      onCreateNewTable: noop,
    });
    expect(empty.map((e) => e.id)).toEqual(['dg-empty-new', 'dg-empty-reveal']);

    const file = buildDataGridSideBarContextMenuEntries({
      hasTargetFile: true,
      onOpenTable: noop,
      onDeleteTable: noop,
      onCreateNewTable: noop,
    });
    expect(file.some((e) => e.id === 'dg-open')).toBe(true);
    expect(file.some((e) => e.id === 'dg-delete')).toBe(true);
  });

  it('locks essential columns in grid canvas menu and counts multi-row delete', () => {
    const colEntries = buildGridCanvasContextMenuEntries({
      type: 'column',
      hasRow: false,
      hasColumn: true,
      targetRowsCount: 1,
      selectedRowCount: 0,
      selectedColCount: 1,
      isPinned: false,
      isFirstCol: true,
      isLastCol: false,
      isEssentialCol: true,
      onMoveColumnLeft: noop,
      onMoveColumnRight: noop,
      onDeleteColumn: noop,
    });
    const locked = colEntries.find((e) => e.id === 'gc-col-delete-locked');
    expect(locked?.kind === 'item' && locked.disabled).toBe(true);
    expect(locked?.kind === 'item' && locked.trailingIcon).toBe('lock');

    const rowEntries = buildGridCanvasContextMenuEntries({
      type: 'row',
      hasRow: true,
      hasColumn: false,
      targetRowsCount: 3,
      selectedRowCount: 3,
      selectedColCount: 0,
      isPinned: false,
      isFirstCol: false,
      isLastCol: false,
      isEssentialCol: false,
      onDeleteRowOrSelection: noop,
    });
    const deleteItem = rowEntries.find((e) => e.id === 'gc-row-delete');
    expect(deleteItem?.kind === 'item' && deleteItem.label).toBe(
      'Delete 3 Rows',
    );
  });
});

describe('shell status bar & badge builders', () => {
  it('builds status bar descriptors with model icon and center notification', () => {
    const items = buildStatusBarItems({
      folderName: undefined,
      extractionTarget: 'review.csv',
      activeModel: 'gemini-2.5-flash',
      notification: {
        message: 'Done',
        kind: 'success',
        actionTarget: 'output',
      },
      onOpenPapersSidebar: noop,
      onOpenFullDataGrid: noop,
      onOpenSettings: noop,
      onNotificationClick: noop,
    });
    expect(items.left[0].label).toBe('No Folder Open');
    expect(items.left[1].label).toBe('review.csv');
    expect(items.center?.tooltip).toBe('Click to open output');
    expect(items.right[0].icon).toBe('sparkles');
  });

  it('builds PMC badge and paper format toggle states', () => {
    const oaBadge = buildPmcStatusBadge({
      isOpenAccess: true,
      isRefetching: false,
      onRefetch: noop,
    });
    expect(oaBadge.label).toBe('PMC: OA');
    expect(oaBadge.dotTone).toBe('success');

    const onAcquirePdf = vi.fn();
    const pdfBtn = buildPaperFormatAction({
      currentFormat: 'reading',
      availableFormats: { hasPdf: false, hasMarkdown: true },
      onAcquirePdf,
      onAcquireMd: noop,
      onSwitchFormat: noop,
    });
    expect(pdfBtn.label).toBe('+PDF');
    pdfBtn.onClick();
    expect(onAcquirePdf).toHaveBeenCalledTimes(1);
  });

  it('builds paper split-view action for single and split states', () => {
    const onToggle = vi.fn();
    const off = buildPaperSplitAction({ isSplit: false, onToggle });
    expect(off.label).toBe('Split View (PDF & MD)');
    expect(off.icon).toBe('columns');
    expect(off.active).toBe(false);

    const on = buildPaperSplitAction({ isSplit: true, onToggle });
    expect(on.label).toBe('Exit Split View (PDF & MD)');
    expect(on.active).toBe(true);
    on.onClick();
    expect(onToggle).toHaveBeenCalledTimes(1);
  });
});
