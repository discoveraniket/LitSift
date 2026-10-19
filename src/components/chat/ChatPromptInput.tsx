import React, { useState } from 'react';
import { Plus, SlidersHorizontal, ArrowUp, Loader2 } from 'lucide-react';
import { ModelSelectorPopover } from './ModelSelectorPopover';

interface ChatPromptInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  selectedModelId?: string;
  selectedModelName?: string;
  onSelectModel?: (modelId: string) => void;
  disabled?: boolean;
  isLoading?: boolean;
  placeholder?: string;
}

export const ChatPromptInput: React.FC<ChatPromptInputProps> = ({
  value,
  onChange,
  onSubmit,
  selectedModelId,
  selectedModelName = 'Gemini 3.1 Flash Lite',
  onSelectModel,
  disabled = false,
  isLoading = false,
  placeholder = 'Ask LitSift Agent a research question, hypothesis, or methodology query...',
}) => {
  const [isModelPopoverOpen, setIsModelPopoverOpen] = useState(false);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (value.trim() && !disabled && !isLoading) {
        onSubmit();
      }
    }
  };

  return (
    <div className="p-3 bg-[#181818] flex-shrink-0 relative">
      <div className="bg-[#252525] border border-[#383838] focus-within:border-[#58a6ff] rounded-lg transition-colors relative">
        <div className="p-2.5 space-y-2">
          {/* Text input area */}
          <textarea
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            rows={2}
            disabled={disabled || isLoading}
            className="w-full bg-transparent text-xs text-[#cccccc] placeholder-[#777777] focus:outline-none resize-none font-sans block leading-relaxed"
          />

          {/* Bottom actions row */}
          <div className="flex items-center justify-between pt-1 text-[#858585] select-none">
            <div className="flex items-center space-x-2">
              {/* 1. Add Context Button */}
              <button 
                type="button"
                title="Add Context"
                className="hover:text-white hover:bg-[#2b2b2b] transition-colors cursor-pointer p-1 rounded flex items-center justify-center text-[#858585]"
              >
                <Plus className="w-4 h-4" />
              </button>

              {/* 2. Model Selector */}
              <div className="relative">
                {isModelPopoverOpen && (
                  <ModelSelectorPopover
                    selectedModelId={selectedModelId || 'gemini-3.1-flash-lite'}
                    onSelectModel={(modelId) => {
                      onSelectModel?.(modelId);
                      setIsModelPopoverOpen(false);
                    }}
                    onClose={() => setIsModelPopoverOpen(false)}
                  />
                )}

                <button 
                  type="button"
                  onClick={() => setIsModelPopoverOpen((prev) => !prev)}
                  title="Select Model"
                  className={`text-xs transition-colors cursor-pointer font-normal rounded px-1.5 py-0.5 ${
                    isModelPopoverOpen
                      ? 'bg-[#2b2b2b] text-white'
                      : 'text-[#858585] hover:text-white hover:bg-[#2b2b2b]'
                  }`}
                >
                  {selectedModelName}
                </button>
              </div>

              {/* 3. Configure Parameters */}
              <button 
                type="button"
                title="Configure Parameters"
                className="hover:text-white hover:bg-[#2b2b2b] transition-colors cursor-pointer p-1 rounded flex items-center justify-center text-[#858585]"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* 4. Send Button */}
            <button
              type="button"
              onClick={onSubmit}
              disabled={!value.trim() || disabled || isLoading}
              title={isLoading ? 'Agent is working...' : 'Send Prompt (Enter)'}
              className={`transition-colors p-1 rounded flex items-center justify-center ${
                value.trim() && !disabled && !isLoading
                  ? 'text-white hover:text-[#58a6ff] hover:bg-[#2b2b2b] cursor-pointer'
                  : 'text-[#555555] cursor-not-allowed'
              }`}
            >
              {isLoading ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#58a6ff]" />
              ) : (
                <ArrowUp className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
