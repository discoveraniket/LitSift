import type React from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  Check,
  ClipboardPaste,
  Clock,
  Code,
  Columns2,
  Columns3,
  Copy,
  Cpu,
  Database,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  File,
  FileCode,
  FilePlus,
  Files,
  FileSearch,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Globe,
  History,
  Inbox,
  KeyRound,
  Link,
  Loader2,
  Lock,
  Maximize2,
  Menu,
  Minimize2,
  MoreHorizontal,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Paperclip,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Redo2,
  RefreshCw,
  RotateCcw,
  Save,
  Scissors,
  Search,
  Settings,
  Sparkles,
  Split,
  Table,
  Table2,
  Target,
  Trash2,
  Undo2,
  Upload,
  User,
  X,
  type LucideIcon,
} from 'lucide-react';
import { LitSiftLogo } from '../brand/LitSiftLogo';
import type { ShellIconName, ShellTone } from '../../types/contributions';

const ICON_MAP: Record<Exclude<ShellIconName, 'brand-logo'>, LucideIcon> = {
  menu: Menu,
  files: Files,
  file: File,
  'file-code': FileCode,
  'file-text': FileText,
  'file-plus': FilePlus,
  'file-spreadsheet': FileSpreadsheet,
  'file-search': FileSearch,
  search: Search,
  folder: Folder,
  'folder-open': FolderOpen,
  'folder-plus': FolderPlus,
  table: Table,
  'table-2': Table2,
  columns: Columns2,
  'columns-3': Columns3,
  'arrow-left': ArrowLeft,
  'arrow-right': ArrowRight,
  'arrow-left-right': ArrowLeftRight,
  'arrow-up': ArrowUp,
  'arrow-down': ArrowDown,
  'panel-left': PanelLeft,
  'panel-bottom': PanelBottom,
  'panel-right': PanelRight,
  maximize: Maximize2,
  minimize: Minimize2,
  'expand-panel': Maximize2,
  'collapse-panel': Minimize2,
  'more-horizontal': MoreHorizontal,
  plus: Plus,
  x: X,
  check: Check,
  clock: Clock,
  inbox: Inbox,
  trash: Trash2,
  pencil: Pencil,
  scissors: Scissors,
  copy: Copy,
  'clipboard-paste': ClipboardPaste,
  link: Link,
  'external-link': ExternalLink,
  globe: Globe,
  paperclip: Paperclip,
  sparkles: Sparkles,
  cpu: Cpu,
  database: Database,
  code: Code,
  eye: Eye,
  'eye-off': EyeOff,
  split: Split,
  pin: Pin,
  'pin-off': PinOff,
  lock: Lock,
  target: Target,
  refresh: RefreshCw,
  'rotate-ccw': RotateCcw,
  save: Save,
  upload: Upload,
  download: Download,
  undo: Undo2,
  redo: Redo2,
  'key-round': KeyRound,
  history: History,
  user: User,
  settings: Settings,
  loader: Loader2,
  'alert-circle': AlertCircle,
};

export const SHELL_TONE_TEXT_CLASS: Record<ShellTone, string> = {
  default: 'text-[var(--vs-fg-primary,#cccccc)]',
  muted: 'text-[var(--vs-fg-muted,#9d9d9d)]',
  accent: 'text-[var(--vs-fg-success,#4ec9b0)]',
  success: 'text-[var(--vs-fg-success,#4ec9b0)]',
  warning: 'text-[var(--vs-fg-warning,#e5c07b)]',
  danger: 'text-[var(--vs-fg-danger,#f87171)]',
  info: 'text-[var(--vs-fg-info,#58a6ff)]',
};

export const SHELL_TONE_DOT_CLASS: Record<ShellTone, string> = {
  default: 'bg-[var(--vs-fg-primary,#cccccc)]',
  muted: 'bg-[var(--vs-fg-muted,#9d9d9d)]',
  accent: 'bg-[var(--vs-fg-success,#4ec9b0)]',
  success: 'bg-[var(--vs-fg-success,#4ec9b0)]',
  warning: 'bg-[var(--vs-fg-warning,#e5c07b)]',
  danger: 'bg-[var(--vs-fg-danger,#f87171)]',
  info: 'bg-[var(--vs-fg-info,#58a6ff)]',
};

export interface ShellIconProps {
  name: ShellIconName;
  tone?: ShellTone;
  className?: string;
  size?: number;
  spinning?: boolean;
}

/**
 * Single icon registry mapping semantic `ShellIconName` IDs to Lucide icons / brand logo.
 */
export const ShellIcon: React.FC<ShellIconProps> = ({
  name,
  tone,
  className = 'w-3.5 h-3.5',
  size = 15,
  spinning = false,
}) => {
  if (name === 'brand-logo') {
    return <LitSiftLogo size={size} className={className} />;
  }

  const Icon = ICON_MAP[name];
  const combined = [
    className,
    tone ? SHELL_TONE_TEXT_CLASS[tone] : '',
    spinning ? 'animate-spin' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return <Icon className={combined} aria-hidden="true" />;
};
