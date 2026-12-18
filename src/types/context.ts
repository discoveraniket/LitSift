/**
 * Canonical Context Engine Domain Types for litsift.
 * Separates Layer 2 (Ambient Pointers), Layer 3 (Staged Attachments),
 * and Layer 4 (Turn Deduplication & Assembled Payload).
 */

import type { ContextPill } from './chat';

export type ContextAttachmentKind = 'paper' | 'grid' | 'file';
export type ContextAttachmentMode = 'full' | 'reference';
export type ContextAttachmentSource = 'auto' | 'pinned' | 'manual';

export interface AmbientPaperPointer {
  id?: string;
  fileBase: string;
  title: string;
  doi?: string;
  triageStatus?: 'pending' | 'done' | 'review' | 'deleted';
  formats: {
    hasPdf: boolean;
    hasMarkdown: boolean;
    hasLlmContext: boolean;
  };
}

export interface AmbientGridPointer {
  title: string;
  filePath?: string;
  totalRows: number;
  columns: Array<{
    id: string;
    name: string;
    type: string;
    isMetadata: boolean;
  }>;
}

export interface AmbientContextSnapshot {
  workspaceOpen: boolean;
  workspaceName?: string;
  totalPapers?: number;
  triageCounts?: Record<'pending' | 'done' | 'review' | 'deleted', number>;
  activeTab?: { id: string; title: string; type: string; filePath?: string };
  openTabs?: Array<{ id: string; title: string; type: string }>;
  activePaper?: AmbientPaperPointer | null;
  activeGrid?: AmbientGridPointer | null;
}

export interface StagedContextItem {
  id: string;
  kind: ContextAttachmentKind;
  label: string;
  mode: ContextAttachmentMode;
  source: ContextAttachmentSource;
  excluded?: boolean;
  fileBase?: string;
  doi?: string;
  filePath?: string;
  estimatedTokens: number;
}

export interface ManualContextItem {
  id: string;
  kind: 'paper' | 'file';
  label: string;
  fileBase?: string;
  doi?: string;
  filePath?: string;
  estimatedTokens?: number;
}

export interface ContextStagingOverride {
  pinned?: boolean;
  excluded?: boolean;
  mode?: ContextAttachmentMode;
}

export interface TurnAttachmentRecord {
  id: string;
  contentHash: string;
  turnIndex: number;
  mode: ContextAttachmentMode;
}

export interface BuiltTurnContext {
  ambientText: string;
  attachmentTextBlocks: string[];
  attachmentPdfParts: Array<{
    base64: string;
    mimeType: 'application/pdf';
    filename: string;
  }>;
  contextPills: ContextPill[];
  attachmentRecords: TurnAttachmentRecord[];
  estimatedTokens: number;
}
