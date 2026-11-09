import React, { useState, useEffect, useRef } from 'react';
import { Check, Settings } from 'lucide-react';
import { AIModelOption } from '../../types/chat';
import { getAllAvailableModels, SAVED_MODELS_CHANGE_EVENT, MODEL_CONFIG_CHANGE_EVENT } from '../../services/modelConfigService';

interface ModelSelectorPopoverProps {
  selectedModelId: string;
  onSelectModel: (modelId: string) => void;
  onClose: () => void;
}

export const ModelSelectorPopover: React.FC<ModelSelectorPopoverProps> = ({
  selectedModelId,
  onSelectModel,
  onClose,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [availableModels, setAvailableModels] = useState<AIModelOption[]>(getAllAvailableModels);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleSavedChange = () => {
      setAvailableModels(getAllAvailableModels());
    };
    window.addEventListener(SAVED_MODELS_CHANGE_EVENT, handleSavedChange);
    window.addEventListener(MODEL_CONFIG_CHANGE_EVENT, handleSavedChange);
    return () => {
      window.removeEventListener(SAVED_MODELS_CHANGE_EVENT, handleSavedChange);
      window.removeEventListener(MODEL_CONFIG_CHANGE_EVENT, handleSavedChange);
    };
  }, []);

  // Outside click & Escape listener
  useEffect(() => {
    const handleMouseDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  const filteredModels = availableModels.filter((m) =>
    m.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    m.id.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const frontierModels = filteredModels.filter((m) => m.tier === 'frontier');
  const localModels = filteredModels.filter((m) => m.tier === 'local');

  const renderModelItem = (model: AIModelOption) => {
    const isSelected = selectedModelId === model.id;
    const isGemini = model.provider === 'gemini';
    const providerTag = isGemini
      ? 'Gemini'
      : model.endpointUrl?.includes('nvidia')
      ? 'NIM'
      : model.endpointUrl?.includes('openrouter')
      ? 'OpenRouter'
      : model.endpointUrl?.includes('11434') || model.endpointUrl?.includes('localhost')
      ? 'Ollama'
      : 'Local';

    return (
      <button
        key={model.id}
        type="button"
        onClick={() => {
          onSelectModel(model.id);
          onClose();
        }}
        className={`w-full flex items-center justify-between px-2 py-1.5 rounded text-left transition-colors cursor-pointer text-xs ${
          isSelected
            ? 'bg-[#2a2d2e] text-white font-medium'
            : 'text-[#cccccc] hover:bg-[#2a2d2e] hover:text-white'
        }`}
      >
        <div className="flex items-center min-w-0 flex-1 mr-2">
          <span className="w-4 flex items-center justify-center flex-shrink-0 mr-1 text-white">
            {isSelected && <Check className="w-3.5 h-3.5" />}
          </span>
          <span className="truncate">{model.name}</span>
        </div>
        <span className="text-[10px] font-mono text-[#777777] flex-shrink-0">
          {providerTag}
        </span>
      </button>
    );
  };

  return (
    <div
      ref={popoverRef}
      className="absolute bottom-full mb-2 left-0 z-50 w-64 bg-[#252525] border border-[#383838] rounded-lg shadow-2xl p-1.5 text-xs font-sans select-none animate-in fade-in zoom-in-95 duration-100"
    >
      {/* Search Input */}
      <div className="p-1 mb-1">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search models..."
          autoFocus
          className="w-full bg-[#1b1b1b] border border-[#383838] focus:border-[#58a6ff] rounded px-2.5 py-1 text-xs text-[#cccccc] placeholder-[#777777] outline-none"
        />
      </div>

      {/* Model List Grouped by Tier */}
      <div className="space-y-1.5 max-h-56 overflow-y-auto scrollbar-thin scrollbar-thumb-[#383838]">
        {/* Frontier Cloud Group */}
        {frontierModels.length > 0 && (
          <div className="space-y-0.5">
            <div className="px-2 py-1 text-[10px] font-mono font-semibold text-[#858585] uppercase tracking-wider">
              Frontier Cloud
            </div>
            {frontierModels.map(renderModelItem)}
          </div>
        )}

        {/* Local / Fast Group */}
        {localModels.length > 0 && (
          <div className="space-y-0.5 pt-1 border-t border-[#333333]">
            <div className="px-2 py-1 text-[10px] font-mono font-semibold text-[#858585] uppercase tracking-wider">
              Local / Fast
            </div>
            {localModels.map(renderModelItem)}
          </div>
        )}

        {filteredModels.length === 0 && (
          <div className="p-2 text-center text-xs text-[#777777]">
            No matching models
          </div>
        )}
      </div>

      {/* Divider */}
      <div className="my-1 border-t border-[#333333]" />

      {/* Configure Models Action */}
      <button
        type="button"
        onClick={() => {
          window.dispatchEvent(new CustomEvent('litsift_open_settings'));
          onClose();
        }}
        className="w-full px-2 py-1.5 text-left rounded text-xs text-[#858585] hover:text-white hover:bg-[#2a2d2e] transition-colors cursor-pointer flex items-center space-x-2"
      >
        <Settings className="w-3.5 h-3.5" />
        <span>Configure Models...</span>
      </button>
    </div>
  );
};

export default ModelSelectorPopover;
