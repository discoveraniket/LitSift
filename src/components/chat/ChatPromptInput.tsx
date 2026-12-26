import type React from 'react';
import { useState, useRef, useEffect } from 'react';
import { Plus, ArrowUp, Square, Brain } from 'lucide-react';
import { ModelSelectorPopover } from './ModelSelectorPopover';
import { ThinkingEffortPopover } from './ThinkingEffortPopover';
import { ContextAttachmentChipBar } from './ContextAttachmentChipBar';
import { AddContextPopover } from './AddContextPopover';
import type { ThinkingEffort } from '../../types/chat';
import type { ReasoningCapability } from '../../types/agent';
import type {
  ContextAttachmentMode,
  ManualContextItem,
  StagedContextItem,
} from '../../types/context';
import { getActiveModelTarget } from '../../services/modelConfigService';
import { getDefaultReasoningCapability } from '../../services/providerCapabilities';

interface ChatPromptInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onStop?: () => void;
  selectedModelId?: string;
  selectedModelName?: string;
  onSelectModel?: (modelId: string) => void;
  thinkingEffort?: ThinkingEffort;
  onChangeThinkingEffort?: (effort: ThinkingEffort) => void;
  stagedItems?: StagedContextItem[];
  availableContextItems?: ManualContextItem[];
  hasContextOverrides?: boolean;
  onToggleContextMode?: (
    itemId: string,
    nextMode: ContextAttachmentMode,
  ) => void;
  onExcludeContextItem?: (itemId: string) => void;
  onAddManualContextItem?: (item: ManualContextItem) => void;
  onReenableContextItem?: (itemId: string) => void;
  onResetContextOverrides?: () => void;
  disabled?: boolean;
  isLoading?: boolean;
  placeholder?: string;
}

export const ChatPromptInput: React.FC<ChatPromptInputProps> = ({
  value,
  onChange,
  onSubmit,
  onStop,
  selectedModelId,
  selectedModelName = 'Gemini 3.1 Flash Lite',
  onSelectModel,
  thinkingEffort = 'med',
  onChangeThinkingEffort,
  stagedItems = [],
  availableContextItems = [],
  hasContextOverrides = false,
  onToggleContextMode,
  onExcludeContextItem,
  onAddManualContextItem,
  onReenableContextItem,
  onResetContextOverrides,
  disabled = false,
  isLoading = false,
  placeholder = 'Ask LitSift Agent a research question, hypothesis, or methodology query...',
}) => {
  const [isModelPopoverOpen, setIsModelPopoverOpen] = useState(false);
  const [isThinkingPopoverOpen, setIsThinkingPopoverOpen] = useState(false);
  const [isAddContextOpen, setIsAddContextOpen] = useState(false);
  const [reasoningCapability, setReasoningCapability] =
    useState<ReasoningCapability>({ mode: 'level' });
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const addContextButtonRef = useRef<HTMLButtonElement>(null);
  const modelButtonRef = useRef<HTMLButtonElement>(null);
  const thinkingButtonRef = useRef<HTMLButtonElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: selected model changes trigger a capability refresh from persisted settings
  useEffect(() => {
    try {
      const target = getActiveModelTarget();
      setReasoningCapability(
        target.dialect === 'lmstudio'
          ? getDefaultReasoningCapability('lmstudio')
          : (target.reasoningCapability ??
              getDefaultReasoningCapability(target.dialect)),
      );
    } catch {
      setReasoningCapability({ mode: 'none' });
    }
  }, [selectedModelId]);

  const getEffortLabel = (effort: ThinkingEffort): string => {
    if (reasoningCapability.mode === 'none') {
      return 'Default';
    }
    if (reasoningCapability.mode === 'toggle') {
      return effort === 'off' ? 'Off' : 'On';
    }
    if (reasoningCapability.mode === 'level') {
      switch (effort) {
        case 'off':
          return 'Min';
        case 'low':
          return 'Low';
        case 'high':
          return 'High';
        default:
          return 'Med';
      }
    }
    if (reasoningCapability.mode === 'effort') {
      switch (effort) {
        case 'off':
        case 'none':
          return 'none';
        case 'minimal':
          return 'minimal';
        case 'low':
          return 'low';
        case 'high':
          return 'high';
        case 'xhigh':
          return 'xhigh';
        default:
          return 'medium';
      }
    }
    switch (effort) {
      case 'off':
        return 'Off';
      case 'low':
        return '1k';
      case 'high':
        return '8k';
      default:
        return '2k';
    }
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: textarea sizing intentionally reruns only when the text value changes
  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    // Reset height to compute true scrollHeight
    textarea.style.height = 'auto';
    const maxHeight = 200; // Cap growth at 200px (~8-9 lines)
    const newHeight = Math.min(Math.max(textarea.scrollHeight, 36), maxHeight);
    textarea.style.height = `${newHeight}px`;
    textarea.style.overflowY =
      textarea.scrollHeight > maxHeight ? 'auto' : 'hidden';
  }, [value]);

  useEffect(() => {
    if (!isLoading || !onStop) return;
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onStop();
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [isLoading, onStop]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape' && isLoading && onStop) {
      e.preventDefault();
      onStop();
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (value.trim() && !disabled && !isLoading) {
        onSubmit();
      }
    }
  };

  return (
    <div className="p-3 bg-[var(--vs-bg-surface)] flex-shrink-0 relative">
      <div className="bg-[var(--vs-bg-surface)] border border-[var(--vs-border-separator)] focus-within:border-[var(--vs-fg-info)] rounded-lg transition-colors relative">
        <div className="p-2.5 space-y-2">
          {/* Interactive Context Chips Bar */}
          {onToggleContextMode &&
            onExcludeContextItem &&
            onResetContextOverrides && (
              <ContextAttachmentChipBar
                items={stagedItems}
                hasOverrides={hasContextOverrides}
                onToggleMode={onToggleContextMode}
                onExcludeItem={onExcludeContextItem}
                onResetOverrides={onResetContextOverrides}
              />
            )}

          {/* Text input area */}
          <textarea
            ref={textareaRef}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            rows={1}
            disabled={disabled || isLoading}
            className="w-full bg-transparent text-xs text-[var(--vs-fg-primary)] placeholder-[var(--vs-fg-muted)] focus:outline-none resize-none font-sans block leading-relaxed min-h-[36px] max-h-[200px]"
          />

          {/* Bottom actions row */}
          <div className="flex items-center justify-between pt-1 text-[var(--vs-fg-muted)] select-none">
            <div className="flex items-center space-x-2">
              {/* 1. Add Context Button */}
              <div className="relative">
                <button
                  ref={addContextButtonRef}
                  type="button"
                  onClick={() => setIsAddContextOpen((prev) => !prev)}
                  title="Attach Paper or Workspace File to Context"
                  className={`transition-colors cursor-pointer p-1 rounded flex items-center justify-center ${
                    isAddContextOpen
                      ? 'bg-[var(--vs-bg-surface)] text-[var(--vs-fg-active)]'
                      : 'text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-surface)]'
                  }`}
                >
                  <Plus className="w-4 h-4" />
                </button>
                {onAddManualContextItem && onReenableContextItem && (
                  <AddContextPopover
                    isOpen={isAddContextOpen}
                    anchorRef={addContextButtonRef}
                    stagedItems={stagedItems}
                    availableItems={availableContextItems}
                    onReenableExcluded={onReenableContextItem}
                    onAddManualItem={onAddManualContextItem}
                    onClose={() => setIsAddContextOpen(false)}
                  />
                )}
              </div>

              {/* 2. Model Selector */}
              <div className="relative">
                <button
                  ref={modelButtonRef}
                  type="button"
                  onClick={() => setIsModelPopoverOpen((prev) => !prev)}
                  title="Select Model"
                  className={`text-xs transition-colors cursor-pointer font-normal rounded px-1.5 py-0.5 ${
                    isModelPopoverOpen
                      ? 'bg-[var(--vs-bg-active)] text-[var(--vs-fg-active)]'
                      : 'text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-hover)]'
                  }`}
                >
                  {selectedModelName}
                </button>
                <ModelSelectorPopover
                  isOpen={isModelPopoverOpen}
                  anchorRef={modelButtonRef}
                  selectedModelId={selectedModelId || 'gemini-3.1-flash-lite'}
                  onSelectModel={(modelId) => {
                    onSelectModel?.(modelId);
                    setIsModelPopoverOpen(false);
                  }}
                  onClose={() => setIsModelPopoverOpen(false)}
                />
              </div>

              {/* 3. Thinking Effort Selector */}
              <div className="relative">
                <button
                  ref={thinkingButtonRef}
                  type="button"
                  disabled={reasoningCapability.mode === 'none'}
                  onClick={() => setIsThinkingPopoverOpen((prev) => !prev)}
                  title={
                    reasoningCapability.mode === 'none'
                      ? 'Active model uses server default reasoning'
                      : `Thinking Effort: ${getEffortLabel(thinkingEffort)} (Click to configure)`
                  }
                  className={`flex items-center space-x-1 text-xs transition-colors font-normal rounded px-1.5 py-0.5 ${
                    reasoningCapability.mode === 'none'
                      ? 'text-[var(--vs-fg-muted)] cursor-default'
                      : isThinkingPopoverOpen
                        ? 'bg-[var(--vs-bg-surface)] text-[var(--vs-fg-active)] cursor-pointer'
                        : 'text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-surface)] cursor-pointer'
                  }`}
                >
                  <Brain
                    className={`w-3 h-3 ${thinkingEffort === 'off' ? 'text-[var(--vs-fg-muted)]' : 'text-[var(--vs-fg-info)]'}`}
                  />
                  <span>{getEffortLabel(thinkingEffort)}</span>
                </button>
                {reasoningCapability.mode !== 'none' && (
                  <ThinkingEffortPopover
                    isOpen={isThinkingPopoverOpen}
                    anchorRef={thinkingButtonRef}
                    value={thinkingEffort}
                    capability={reasoningCapability}
                    onChange={(effort) => {
                      onChangeThinkingEffort?.(effort);
                      setIsThinkingPopoverOpen(false);
                    }}
                    onClose={() => setIsThinkingPopoverOpen(false)}
                  />
                )}
              </div>
            </div>

            {/* 4. Send / Stop Button */}
            {isLoading ? (
              <button
                type="button"
                onClick={onStop}
                title="Stop generation (Esc)"
                className="transition-all p-1.5 rounded flex items-center justify-center bg-[var(--vs-fg-active)] text-[var(--vs-bg-workbench)] hover:opacity-90 cursor-pointer shadow-sm animate-in fade-in zoom-in-90 duration-100"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onSubmit}
                disabled={!value.trim() || disabled}
                title="Send Prompt (Enter)"
                className={`transition-colors p-1.5 rounded flex items-center justify-center ${
                  value.trim() && !disabled
                    ? 'text-[var(--vs-fg-active)] hover:text-[var(--vs-fg-info)] hover:bg-[var(--vs-bg-surface)] cursor-pointer'
                    : 'text-[var(--vs-fg-muted)] cursor-not-allowed'
                }`}
              >
                <ArrowUp className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
