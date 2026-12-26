/**
 * Canonical, framework-free UI contribution descriptor types.
 * Shaped as a clean superset of `vs-ui` contracts with zero React/JSX/CSS imports.
 */

export type ShellTone =
  | 'default'
  | 'muted'
  | 'accent'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info';

export type ShellIconName =
  | 'brand-logo'
  | 'menu'
  | 'files'
  | 'file'
  | 'file-code'
  | 'file-text'
  | 'file-plus'
  | 'file-spreadsheet'
  | 'file-search'
  | 'search'
  | 'folder'
  | 'folder-open'
  | 'folder-plus'
  | 'table'
  | 'table-2'
  | 'columns'
  | 'columns-3'
  | 'arrow-left'
  | 'arrow-right'
  | 'arrow-left-right'
  | 'arrow-up'
  | 'arrow-down'
  | 'panel-left'
  | 'panel-bottom'
  | 'panel-right'
  | 'maximize'
  | 'minimize'
  | 'expand-panel'
  | 'collapse-panel'
  | 'more-horizontal'
  | 'plus'
  | 'x'
  | 'check'
  | 'clock'
  | 'inbox'
  | 'trash'
  | 'pencil'
  | 'scissors'
  | 'copy'
  | 'clipboard-paste'
  | 'link'
  | 'external-link'
  | 'globe'
  | 'paperclip'
  | 'sparkles'
  | 'cpu'
  | 'database'
  | 'code'
  | 'eye'
  | 'eye-off'
  | 'split'
  | 'pin'
  | 'pin-off'
  | 'lock'
  | 'target'
  | 'refresh'
  | 'rotate-ccw'
  | 'save'
  | 'upload'
  | 'download'
  | 'undo'
  | 'redo'
  | 'key-round'
  | 'history'
  | 'user'
  | 'settings'
  | 'loader'
  | 'alert-circle';

export interface MenuActionItem {
  kind: 'item';
  id: string;
  label: string;
  icon?: ShellIconName;
  iconTone?: ShellTone;
  trailingIcon?: ShellIconName;
  trailingIconTone?: ShellTone;
  shortcut?: string;
  badge?: string;
  tooltip?: string;
  checked?: boolean;
  disabled?: boolean;
  tone?: ShellTone;
  hoverTone?: 'default' | 'danger';
  onSelect: () => void;
}

export interface MenuLinkItem {
  kind: 'link';
  id: string;
  label: string;
  href: string;
  icon?: ShellIconName;
  iconTone?: ShellTone;
  badge?: string;
  tooltip?: string;
  monospace?: boolean;
  tone?: ShellTone;
}

export interface MenuHeadingItem {
  kind: 'heading';
  id: string;
  label: string;
}

export interface MenuSeparatorItem {
  kind: 'separator';
  id: string;
}

export type MenuEntry =
  | MenuActionItem
  | MenuLinkItem
  | MenuHeadingItem
  | MenuSeparatorItem;

export interface ShellActivityItem {
  id: string;
  label: string;
  icon: ShellIconName;
  active?: boolean;
  badge?: number | string;
  disabled?: boolean;
  onClick?: () => void;
}

export interface ShellHeaderAction {
  id: string;
  label: string;
  icon: ShellIconName;
  tooltip?: string;
  active?: boolean;
  disabled?: boolean;
  tone?: ShellTone;
  onClick?: () => void;
}

export interface ShellBadgeAction {
  id: string;
  label: string;
  tooltip: string;
  tone: ShellTone;
  dotTone?: ShellTone;
  spinning?: boolean;
  disabled?: boolean;
  monospace?: boolean;
  icon?: ShellIconName;
  onClick: () => void;
}

export interface ShellStatusItem {
  id: string;
  label: string;
  tooltip: string;
  icon: ShellIconName;
  iconTone?: ShellTone;
  tone?: ShellTone;
  monospace?: boolean;
  spinning?: boolean;
  onClick?: () => void;
}

export interface ShellTabItem {
  id: string;
  label: string;
  icon?: ShellIconName;
  iconTone?: ShellTone;
  closable?: boolean;
  dirty?: boolean;
  deleted?: boolean;
  italic?: boolean;
  tooltip?: string;
  activeSurface?: 'editor' | 'panel';
}
