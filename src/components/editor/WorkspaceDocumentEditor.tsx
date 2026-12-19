import type React from 'react';
import { useState, useEffect, useRef, useCallback } from 'react';
import { Check, Loader2, AlertCircle } from 'lucide-react';
import { MarkdownAndLatexRenderer } from '../../utils/markdownRenderer';
import {
  writeWorkspaceFileContent,
  createWorkspaceFile,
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
  onDirtyChange,
  onContentSave,
}) => {
  const [content, setContent] = useState<string>(initialContent);
  const [savedContent, setSavedContent] = useState<string>(initialContent);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [cursorPos, setCursorPos] = useState<{ line: number; col: number }>({
    line: 1,
    col: 1,
  });

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lineNumbersRef = useRef<HTMLDivElement>(null);
  const autoSaveTimerRef = useRef<NodeJS.Timeout | null>(null);

  const isDirty = content !== savedContent;

  // Sync dirty status up to parent
  useEffect(() => {
    onDirtyChange?.(tabId, isDirty);
  }, [isDirty, tabId, onDirtyChange]);

  // Synchronize when initialContent changes externally (if editor not dirty)
  useEffect(() => {
    if (!isDirty && initialContent !== savedContent) {
      setContent(initialContent);
      setSavedContent(initialContent);
    }
  }, [initialContent, isDirty, savedContent]);

  // Direct Save to disk
  const saveDocument = useCallback(
    async (contentToSave: string) => {
      setIsSaving(true);
      setSaveError(null);

      try {
        if (fileHandle) {
          await writeWorkspaceFileContent(fileHandle, contentToSave);
        } else if (workspaceDirHandle) {
          await createWorkspaceFile(
            workspaceDirHandle,
            filePath,
            contentToSave,
            {
              overwrite: true,
            },
          );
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
        console.error('Failed to save document:', err);
        setSaveError(
          err instanceof Error ? err.message : 'Failed to save to disk',
        );
      } finally {
        setIsSaving(false);
      }
    },
    [fileHandle, workspaceDirHandle, filePath, tabId, onContentSave],
  );

  // Debounced auto-save (1.5s after typing ceases)
  useEffect(() => {
    if (!isDirty) return;

    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
    }

    autoSaveTimerRef.current = setTimeout(() => {
      saveDocument(content);
    }, 1500);

    return () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, [content, isDirty, saveDocument]);

  // Listen for external file changes (e.g. modified by Agent)
  useEffect(() => {
    const handleExternalChange = async (e: Event) => {
      const customEvt = e as CustomEvent<WorkspaceFileChangeDetail>;
      if (customEvt.detail?.source === 'editor') return;
      if (customEvt.detail?.path && customEvt.detail.path !== filePath) return;

      // Only reload if user has no unsaved modifications
      if (!isDirty && fileHandle) {
        try {
          const file = await fileHandle.getFile();
          const freshText = await file.text();
          setContent(freshText);
          setSavedContent(freshText);
        } catch (readErr) {
          console.warn('Could not re-read external file changes:', readErr);
        }
      }
    };

    window.addEventListener(WORKSPACE_FILE_CHANGED_EVENT, handleExternalChange);
    return () =>
      window.removeEventListener(
        WORKSPACE_FILE_CHANGED_EVENT,
        handleExternalChange,
      );
  }, [filePath, isDirty, fileHandle]);

  // Keyboard shortcut Ctrl+S / Cmd+S and Tab indentation
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
      saveDocument(content);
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
    <div className="flex flex-col h-full bg-[#1e1e1e] text-[#d4d4d4] select-none">
      {/* Editor Main Canvas */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Live Edit Mode / Left Split Pane */}
        {(viewMode === 'edit' || viewMode === 'split') && (
          <div
            className={`flex h-full ${viewMode === 'split' ? 'w-1/2 border-r border-[#2d2d2d]' : 'w-full'}`}
          >
            {/* Line Number Gutter */}
            <div
              ref={lineNumbersRef}
              className="w-12 py-3 bg-[#1e1e1e] text-[#6e7681] font-mono text-xs select-none text-right pr-3 overflow-hidden border-r border-[#2d2d2d]/40 flex-shrink-0"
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
                className="w-full h-full bg-[#1e1e1e] text-[#d4d4d4] font-mono text-xs p-3 pt-3 pl-3 outline-none resize-none border-0 selection:bg-[#264f78] selection:text-white overflow-y-auto leading-relaxed"
              />
            </div>
          </div>
        )}

        {/* Rendered Preview Mode / Right Split Pane */}
        {(viewMode === 'preview' || viewMode === 'split') && (
          <div
            className={`h-full overflow-y-auto p-6 bg-[#1f1f1f] selection:bg-[#264f78] ${
              viewMode === 'split' ? 'w-1/2' : 'w-full'
            }`}
          >
            <div className="max-w-4xl mx-auto">
              {content.trim() ? (
                isMarkdown ? (
                  <MarkdownAndLatexRenderer content={content} />
                ) : (
                  <pre className="font-mono text-xs text-[#d4d4d4] whitespace-pre-wrap leading-relaxed">
                    {content}
                  </pre>
                )
              ) : (
                <div className="text-center py-20 text-[#6e7681] italic text-xs">
                  Document is empty. Switch to Edit mode to start writing.
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Editor Status Bar */}
      <div className="h-6 px-3 bg-[#181818] border-t border-[#2d2d2d] flex items-center justify-between text-[11px] text-[#858585] flex-shrink-0 select-none font-sans">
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
          {isSaving ? (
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

          <span className="border-l border-[#333333] pl-2.5">UTF-8</span>
          <span className="capitalize">
            {isMarkdown ? 'Markdown' : fileName.split('.').pop() || 'Text'}
          </span>
        </div>
      </div>
    </div>
  );
};
