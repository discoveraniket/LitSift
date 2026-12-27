import type React from 'react';
import { useState, useEffect, useRef, useCallback } from 'react';
import { Check, Loader2, AlertCircle } from 'lucide-react';
import { MarkdownAndLatexRenderer } from '../../utils/markdownRenderer';
import { useWorkspaceAssetUrls } from '../../hooks/useWorkspaceAssetUrls';
import {
  writeWorkspaceFileContent,
  createWorkspaceFile,
  fileExistsOnDisk,
  normalizeWorkspacePath,
  notifyWorkspaceFileChanged,
  WORKSPACE_FILE_CHANGED_EVENT,
  type WorkspaceFileChangeDetail,
} from '../../services/fileSystemService';

export type DocumentViewMode = 'edit' | 'preview' | 'split';

export interface WorkspaceDocumentEditorProps {
  tabId: string;
  filePath: string;
  fileName: string;
  initialContent?: string;
  fileHandle?: FileSystemFileHandle;
  workspaceDirHandle?: FileSystemDirectoryHandle | null;
  viewMode?: DocumentViewMode;
  isDeletedOnDisk?: boolean;
  onDeletedStateChange?: (tabId: string, deleted: boolean) => void;
  onCloseTab?: (tabId: string) => void;
  onDirtyChange?: (tabId: string, isDirty: boolean) => void;
  onContentSave?: (tabId: string, newContent: string) => void;
}

export const WorkspaceDocumentEditor: React.FC<
  WorkspaceDocumentEditorProps
> = ({
  tabId,
  filePath,
  fileName,
  initialContent = '',
  fileHandle,
  workspaceDirHandle,
  viewMode = 'edit',
  isDeletedOnDisk: propIsDeletedOnDisk = false,
  onDeletedStateChange,
  onCloseTab,
  onDirtyChange,
  onContentSave,
}) => {
  const [content, setContent] = useState<string>(initialContent);
  const [savedContent, setSavedContent] = useState<string>(initialContent);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [localDeleted, setLocalDeleted] =
    useState<boolean>(propIsDeletedOnDisk);
  const [cursorPos, setCursorPos] = useState<{ line: number; col: number }>({
    line: 1,
    col: 1,
  });

  const isDeletedOnDisk = propIsDeletedOnDisk || localDeleted;
  const setDeleted = useCallback(
    (deleted: boolean) => {
      setLocalDeleted(deleted);
      onDeletedStateChange?.(tabId, deleted);
    },
    [onDeletedStateChange, tabId],
  );

  useEffect(() => {
    setLocalDeleted(propIsDeletedOnDisk);
  }, [propIsDeletedOnDisk]);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lineNumbersRef = useRef<HTMLDivElement>(null);
  const autoSaveTimerRef = useRef<NodeJS.Timeout | null>(null);

  const fileDir = filePath.includes('/')
    ? filePath.slice(0, filePath.lastIndexOf('/'))
    : undefined;
  const { resolveImageUrl } = useWorkspaceAssetUrls({
    workspaceDirHandle,
    markdown: content,
    baseDir: fileDir,
  });

  const isDirty = content !== savedContent;

  // Sync dirty status up to parent via ref so inline callbacks cannot re-render loop
  const onDirtyChangeRef = useRef(onDirtyChange);
  onDirtyChangeRef.current = onDirtyChange;
  useEffect(() => {
    onDirtyChangeRef.current?.(tabId, isDirty);
  }, [isDirty, tabId]);

  // Synchronize when initialContent changes externally (if editor not dirty)
  useEffect(() => {
    if (!isDirty && initialContent !== savedContent) {
      setContent(initialContent);
      setSavedContent(initialContent);
    }
  }, [initialContent, isDirty, savedContent]);

  // Save to disk. Background auto-save MUST pass isExplicitSave=false so deleted
  // files are never silently recreated (VS Code semantics).
  const saveDocument = useCallback(
    async (contentToSave: string, isExplicitSave = false) => {
      if (!isExplicitSave && isDeletedOnDisk) {
        return;
      }

      setIsSaving(true);
      setSaveError(null);

      try {
        if (!isExplicitSave && workspaceDirHandle) {
          const exists = await fileExistsOnDisk(workspaceDirHandle, filePath);
          if (!exists) {
            setDeleted(true);
            return;
          }
        }

        if (isExplicitSave && workspaceDirHandle) {
          await createWorkspaceFile(
            workspaceDirHandle,
            filePath,
            contentToSave,
            {
              overwrite: true,
              createIfMissing: true,
              requestPermission: true,
              source: 'editor',
            },
          );
          if (isDeletedOnDisk) setDeleted(false);
        } else if (workspaceDirHandle) {
          await createWorkspaceFile(
            workspaceDirHandle,
            filePath,
            contentToSave,
            {
              overwrite: true,
              createIfMissing: false,
              source: 'editor',
            },
          );
        } else if (fileHandle) {
          await writeWorkspaceFileContent(fileHandle, contentToSave);
        }

        setSavedContent(contentToSave);
        onContentSave?.(tabId, contentToSave);
        notifyWorkspaceFileChanged({
          action: 'write',
          path: filePath,
          isDir: false,
          source: 'editor',
        });
      } catch (err: unknown) {
        const errName = err instanceof Error ? err.name : '';
        if (errName === 'NotFoundError' && !isExplicitSave) {
          setDeleted(true);
          return;
        }
        console.error('Failed to save document:', err);
        setSaveError(
          err instanceof Error ? err.message : 'Failed to save to disk',
        );
      } finally {
        setIsSaving(false);
      }
    },
    [
      fileHandle,
      workspaceDirHandle,
      filePath,
      tabId,
      onContentSave,
      isDeletedOnDisk,
      setDeleted,
    ],
  );

  // Debounced auto-save (1.5s after typing ceases) — paused when deleted on disk
  useEffect(() => {
    if (!isDirty || isDeletedOnDisk) return;

    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
    }

    autoSaveTimerRef.current = setTimeout(() => {
      void saveDocument(content, false);
    }, 1500);

    return () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, [content, isDirty, isDeletedOnDisk, saveDocument]);

  // Listen for external file changes (e.g. modified by Agent or deleted on disk)
  useEffect(() => {
    const handleExternalChange = async (e: Event) => {
      const customEvt = e as CustomEvent<WorkspaceFileChangeDetail>;
      if (customEvt.detail?.source === 'editor') return;
      const targetNorm = normalizeWorkspacePath(filePath).toLowerCase();
      const eventNorm = customEvt.detail?.path
        ? normalizeWorkspacePath(customEvt.detail.path).toLowerCase()
        : '';

      if (customEvt.detail?.action === 'delete' && eventNorm) {
        const matches =
          eventNorm === targetNorm ||
          (Boolean(customEvt.detail.isDir) &&
            targetNorm.startsWith(`${eventNorm}/`));
        if (matches) {
          if (autoSaveTimerRef.current) {
            clearTimeout(autoSaveTimerRef.current);
            autoSaveTimerRef.current = null;
          }
          setDeleted(true);
          return;
        }
      }

      if (eventNorm && eventNorm !== targetNorm) return;

      // Only reload if user has no unsaved modifications
      if (!isDirty && fileHandle) {
        try {
          const file = await fileHandle.getFile();
          const freshText = await file.text();
          setContent(freshText);
          setSavedContent(freshText);
          if (isDeletedOnDisk) setDeleted(false);
        } catch (readErr) {
          if (readErr instanceof Error && readErr.name === 'NotFoundError') {
            setDeleted(true);
          } else {
            console.warn('Could not re-read external file changes:', readErr);
          }
        }
      }
    };

    window.addEventListener(WORKSPACE_FILE_CHANGED_EVENT, handleExternalChange);
    return () =>
      window.removeEventListener(
        WORKSPACE_FILE_CHANGED_EVENT,
        handleExternalChange,
      );
  }, [filePath, isDirty, fileHandle, isDeletedOnDisk, setDeleted]);

  // Keyboard shortcut Ctrl+S / Cmd+S and Tab indentation
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
      void saveDocument(content, true);
      return;
    }

    // Intercept Tab for 2 spaces indentation
    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;

      const newContent = `${content.substring(0, start)}  ${content.substring(end)}`;
      setContent(newContent);

      setTimeout(() => {
        target.selectionStart = target.selectionEnd = start + 2;
      }, 0);
    }
  };

  // Sync scroll between textarea and line numbers gutter
  const handleScroll = () => {
    if (textareaRef.current && lineNumbersRef.current) {
      lineNumbersRef.current.scrollTop = textareaRef.current.scrollTop;
    }
  };

  // Track cursor position for status bar
  const handleSelectOrKeyUp = (
    e: React.SyntheticEvent<HTMLTextAreaElement>,
  ) => {
    const target = e.currentTarget;
    const textBefore = content.substring(0, target.selectionStart);
    const lines = textBefore.split('\n');
    setCursorPos({
      line: lines.length,
      col: lines[lines.length - 1].length + 1,
    });
  };

  const lineCount = Math.max(1, content.split('\n').length);
  const wordCount = content.trim() ? content.trim().split(/\s+/).length : 0;
  const isMarkdown = fileName.toLowerCase().endsWith('.md');

  return (
    <div className="flex flex-col h-full bg-[var(--vs-bg-surface)] text-[var(--vs-fg-primary)] select-none">
      {isDeletedOnDisk && (
        <div className="px-3 py-1.5 bg-rose-950/50 border-b border-rose-500/30 flex items-center justify-between text-xs text-rose-200 flex-shrink-0">
          <div className="flex items-center space-x-2 min-w-0">
            <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <span className="truncate">
              This file was deleted from disk. Auto-save is paused.
            </span>
          </div>
          <div className="flex items-center space-x-2 shrink-0 ml-3">
            <button
              type="button"
              onClick={() => void saveDocument(content, true)}
              className="px-2 py-0.5 rounded bg-rose-600/80 hover:bg-rose-500 text-[var(--vs-fg-active)] text-[11px] font-medium cursor-pointer transition-colors"
            >
              Save to Recreate
            </button>
            {onCloseTab && (
              <button
                type="button"
                onClick={() => onCloseTab(tabId)}
                className="px-2 py-0.5 rounded bg-[var(--vs-bg-hover)] hover:bg-[var(--vs-bg-active)] text-[var(--vs-fg-primary)] text-[11px] cursor-pointer transition-colors"
              >
                Close Tab
              </button>
            )}
          </div>
        </div>
      )}

      {/* Editor Main Canvas */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Live Edit Mode / Left Split Pane */}
        {(viewMode === 'edit' || viewMode === 'split') && (
          <div
            className={`flex h-full ${viewMode === 'split' ? 'w-1/2 border-r border-[var(--vs-border-subtle)]' : 'w-full'}`}
          >
            {/* Line Number Gutter */}
            <div
              ref={lineNumbersRef}
              className="w-12 py-3 bg-[var(--vs-bg-surface)] text-[var(--vs-fg-muted)] font-mono text-xs select-none text-right pr-3 overflow-hidden border-r border-[var(--vs-border-subtle)]/40 flex-shrink-0"
              style={{ lineHeight: '1.6rem' }}
            >
              {Array.from({ length: lineCount }, (_, i) => i + 1).map(
                (lineNumber) => (
                  <div key={`line-${lineNumber}`}>{lineNumber}</div>
                ),
              )}
            </div>

            {/* Code / Text Area */}
            <div className="flex-1 relative h-full">
              <textarea
                ref={textareaRef}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                onKeyDown={handleKeyDown}
                onScroll={handleScroll}
                onKeyUp={handleSelectOrKeyUp}
                onClick={handleSelectOrKeyUp}
                spellCheck={false}
                placeholder="Type your notes, markdown, or code here..."
                style={{ lineHeight: '1.6rem' }}
                className="w-full h-full bg-[var(--vs-bg-surface)] text-[var(--vs-fg-primary)] font-mono text-xs p-3 pt-3 pl-3 outline-none resize-none border-0 selection:bg-[var(--vs-accent)]/40 selection:text-[var(--vs-fg-active)] overflow-y-auto leading-relaxed"
              />
            </div>
          </div>
        )}

        {/* Rendered Preview Mode / Right Split Pane */}
        {(viewMode === 'preview' || viewMode === 'split') && (
          <div
            className={`h-full overflow-y-auto p-6 bg-[var(--vs-bg-editor)] selection:bg-[var(--vs-accent)]/40 ${
              viewMode === 'split' ? 'w-1/2' : 'w-full'
            }`}
          >
            <div className="max-w-4xl mx-auto">
              {content.trim() ? (
                isMarkdown ? (
                  <MarkdownAndLatexRenderer
                    content={content}
                    resolveImageUrl={resolveImageUrl}
                  />
                ) : (
                  <pre className="font-mono text-xs text-[var(--vs-fg-primary)] whitespace-pre-wrap leading-relaxed">
                    {content}
                  </pre>
                )
              ) : (
                <div className="text-center py-20 text-[var(--vs-fg-muted)] italic text-xs">
                  Document is empty. Switch to Edit mode to start writing.
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Editor Status Bar */}
      <div className="h-6 px-3 bg-[var(--vs-bg-surface)] border-t border-[var(--vs-border-subtle)] flex items-center justify-between text-[11px] text-[var(--vs-fg-muted)] flex-shrink-0 select-none font-sans">
        {/* Left: Position & Word Stats */}
        <div className="flex items-center space-x-4">
          <span>
            Ln {cursorPos.line}, Col {cursorPos.col}
          </span>
          <span>{wordCount} words</span>
          <span>{content.length} characters</span>
        </div>

        {/* Right: Save Status & Encoding */}
        <div className="flex items-center space-x-3">
          {isDeletedOnDisk ? (
            <div className="flex items-center space-x-1 text-rose-400 font-medium">
              <AlertCircle className="w-3 h-3" />
              <span>Deleted on disk · Auto-save paused</span>
            </div>
          ) : isSaving ? (
            <div className="flex items-center space-x-1 text-sky-400">
              <Loader2 className="w-3 h-3 animate-spin" />
              <span>Saving...</span>
            </div>
          ) : isDirty ? (
            <div className="flex items-center space-x-1 text-amber-400 font-medium">
              <span className="w-2 h-2 rounded-full bg-amber-400 inline-block mr-0.5 animate-pulse" />
              <span>Unsaved changes (Ctrl+S)</span>
            </div>
          ) : saveError ? (
            <div
              className="flex items-center space-x-1 text-rose-400"
              title={saveError}
            >
              <AlertCircle className="w-3 h-3" />
              <span>Save error</span>
            </div>
          ) : (
            <div className="flex items-center space-x-1 text-emerald-400">
              <Check className="w-3 h-3" />
              <span>Saved</span>
            </div>
          )}

          <span className="border-l border-[var(--vs-border-separator)] pl-2.5">
            UTF-8
          </span>
          <span className="capitalize">
            {isMarkdown ? 'Markdown' : fileName.split('.').pop() || 'Text'}
          </span>
        </div>
      </div>
    </div>
  );
};
