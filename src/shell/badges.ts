/**
 * Pure badge & inline action contribution builders
 * (PMC status badge, PDF/MD toggle, Edit/Preview toggle, Triage batch actions).
 * Zero React, JSX, Lucide, or CSS imports.
 */

import type {
  ShellBadgeAction,
  ShellHeaderAction,
  ShellTone,
} from '../types/contributions';
import type { PaperTriageStatus } from '../services/paperTriageService';
import type {
  AvailableFormats,
  ReaderViewFormat,
} from '../utils/paperReaderUtils';

export interface BuildPmcStatusBadgeOptions {
  onlineCheckStatus?: string;
  isOpenAccess?: boolean;
  onlineCheckedAt?: number;
  lastError?: string;
  isRefetching: boolean;
  onRefetch: () => void;
}

export function buildPmcStatusBadge({
  onlineCheckStatus,
  isOpenAccess,
  onlineCheckedAt,
  lastError,
  isRefetching,
  onRefetch,
}: BuildPmcStatusBadgeOptions): ShellBadgeAction {
  const checkedAt = onlineCheckedAt
    ? new Date(onlineCheckedAt).toLocaleString()
    : null;

  let badgeLabel = 'PMC: Unchecked';
  let dotTone: ShellTone = 'muted';

  if (lastError) {
    badgeLabel = 'PMC: Failed';
    dotTone = 'danger';
  } else if (isOpenAccess === true) {
    badgeLabel = 'PMC: OA';
    dotTone = 'success';
  } else if (
    onlineCheckStatus === 'resolved' ||
    onlineCheckStatus === 'partial'
  ) {
    badgeLabel = 'PMC: Closed';
    dotTone = 'warning';
  } else if (onlineCheckStatus === 'not_found') {
    badgeLabel = 'PMC: Not Found';
  } else if (onlineCheckStatus === 'no_identifier') {
    badgeLabel = 'PMC: No ID';
  }

  const tooltip = isRefetching
    ? 'Checking Europe PMC...'
    : lastError
      ? `Europe PMC check failed: ${lastError} — Click to retry`
      : `${badgeLabel}${checkedAt ? ` · Checked ${checkedAt}` : ''} — Click to refetch from Europe PMC`;

  return {
    id: 'pmc-status',
    label: isRefetching ? 'Checking...' : badgeLabel,
    tooltip,
    tone: 'muted',
    dotTone,
    spinning: isRefetching,
    disabled: isRefetching,
    monospace: true,
    icon: isRefetching ? 'refresh' : undefined,
    onClick: onRefetch,
  };
}

export interface BuildPaperFormatActionOptions {
  currentFormat: ReaderViewFormat;
  availableFormats?: AvailableFormats;
  onAcquirePdf: () => void;
  onAcquireMd: () => void;
  onSwitchFormat: (format: ReaderViewFormat) => void;
}

export function buildPaperFormatAction({
  currentFormat,
  availableFormats,
  onAcquirePdf,
  onAcquireMd,
  onSwitchFormat,
}: BuildPaperFormatActionOptions): ShellBadgeAction {
  if (currentFormat === 'pdf') {
    const missingMd = availableFormats?.hasMarkdown === false;
    return {
      id: 'paper-format-toggle',
      label: missingMd ? '+MD' : 'MD',
      tooltip: missingMd
        ? 'Acquire or convert Markdown view'
        : 'Switch to Markdown reading view',
      tone: 'muted',
      monospace: true,
      onClick: missingMd ? onAcquireMd : () => onSwitchFormat('reading'),
    };
  }

  const missingPdf = availableFormats?.hasPdf === false;
  return {
    id: 'paper-format-toggle',
    label: missingPdf ? '+PDF' : 'PDF',
    tooltip: missingPdf ? 'Attach or auto-download PDF' : 'Switch to PDF view',
    tone: 'muted',
    monospace: true,
    onClick: missingPdf ? onAcquirePdf : () => onSwitchFormat('pdf'),
  };
}

export interface BuildDocumentViewModeActionOptions {
  viewMode: 'edit' | 'preview' | 'split';
  onToggle: () => void;
}

export function buildDocumentViewModeAction({
  viewMode,
  onToggle,
}: BuildDocumentViewModeActionOptions): ShellHeaderAction {
  const isPreview = viewMode === 'preview';
  return {
    id: 'document-view-mode',
    label: isPreview ? 'Edit' : 'Preview',
    tooltip: isPreview ? 'Switch to Live Edit' : 'Switch to Rendered Preview',
    icon: isPreview ? 'code' : 'eye',
    tone: 'info',
    onClick: onToggle,
  };
}

export interface BuildPaperSplitActionOptions {
  isSplit: boolean;
  onToggle: () => void;
}

export function buildPaperSplitAction({
  isSplit,
  onToggle,
}: BuildPaperSplitActionOptions): ShellHeaderAction {
  return {
    id: 'paper-split-view',
    label: isSplit ? 'Exit Split View (PDF & MD)' : 'Split View (PDF & MD)',
    tooltip: isSplit
      ? 'Close side-by-side PDF and Markdown view'
      : 'Open PDF and Markdown side by side',
    icon: 'columns',
    active: isSplit,
    onClick: onToggle,
  };
}

export interface BuildTriageBatchActionsOptions {
  isDeletedView: boolean;
  onMoveToStatus: (status: PaperTriageStatus) => void;
}

export function buildTriageBatchActions({
  isDeletedView,
  onMoveToStatus,
}: BuildTriageBatchActionsOptions): ShellHeaderAction[] {
  return [
    {
      id: 'batch-done',
      label: 'Move to Done',
      icon: 'check',
      tone: 'success',
      onClick: () => onMoveToStatus('done'),
    },
    {
      id: 'batch-review',
      label: 'Move to Review',
      icon: 'clock',
      tone: 'warning',
      onClick: () => onMoveToStatus('review'),
    },
    {
      id: 'batch-pending',
      label: 'Move to Pending',
      icon: 'inbox',
      tone: 'info',
      onClick: () => onMoveToStatus('pending'),
    },
    {
      id: 'batch-deleted',
      label: isDeletedView ? 'Permanently Delete Selected' : 'Move to Deleted',
      icon: 'trash',
      tone: 'danger',
      onClick: () => onMoveToStatus('deleted'),
    },
  ];
}

export interface BuildForkPaperActionOptions {
  disabled?: boolean;
  onFork: () => void;
}

export function buildForkPaperAction({
  disabled = false,
  onFork,
}: BuildForkPaperActionOptions): ShellHeaderAction {
  return {
    id: 'paper-fork-edit',
    label: 'Edit Copy',
    tooltip: 'Create an editable standalone Markdown copy in your workspace',
    icon: 'pencil',
    tone: 'info',
    disabled,
    onClick: onFork,
  };
}
