import type React from 'react';
import { useState, useEffect } from 'react';
import { Check, Settings } from 'lucide-react';
import type { AIModelOption } from '../../types/chat';
import {
  getAllAvailableModels,
  SAVED_MODELS_CHANGE_EVENT,
  MODEL_CONFIG_CHANGE_EVENT,
} from '../../services/modelConfigService';
import { PROVIDER_CAPABILITIES } from '../../services/providerCapabilities';
import { openWorkbenchSettings } from '../../services/workbenchCommandService';
import { FloatingSurface } from '@discoveraniket/workbench-ui';

interface ModelSelectorPopoverProps {
  isOpen: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
  selectedModelId: string;
  onSelectModel: (modelId: string) => void;
  onClose: () => void;
}

export const ModelSelectorPopover: React.FC<ModelSelectorPopoverProps> = ({
  isOpen,
  anchorRef,
  selectedModelId,
  onSelectModel,
  onClose,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [availableModels, setAvailableModels] = useState<AIModelOption[]>(
    getAllAvailableModels,
  );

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

  const filteredModels = availableModels.filter(
    (m) =>
      m.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.modelId.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  const frontierModels = filteredModels.filter((m) => m.tier === 'frontier');
  const localModels = filteredModels.filter((m) => m.tier === 'local');

  const renderModelItem = (model: AIModelOption) => {
    const isSelected = selectedModelId === model.id;
    const providerTag = PROVIDER_CAPABILITIES[model.providerDialect].badgeLabel;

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
            ? 'bg-[var(--vs-bg-hover)] text-[var(--vs-fg-active)] font-medium'
            : 'text-[var(--vs-fg-primary)] hover:bg-[var(--vs-bg-hover)] hover:text-[var(--vs-fg-active)]'
        }`}
      >
        <div className="flex items-center min-w-0 flex-1 mr-2">
          <span className="w-4 flex items-center justify-center flex-shrink-0 mr-1 text-[var(--vs-fg-active)]">
            {isSelected && <Check className="w-3.5 h-3.5" />}
          </span>
          <span className="truncate">{model.name}</span>
        </div>
        <span className="text-[10px] font-mono text-[var(--vs-fg-muted)] flex-shrink-0">
          {providerTag}
        </span>
      </button>
    );
  };

  return (
    <FloatingSurface
      isOpen={isOpen}
      anchorRef={anchorRef}
      placement="top-start"
      offset={6}
      onClose={onClose}
      ariaLabel="Select Model"
      className="w-64 max-w-[calc(100vw-16px)] max-h-[min(420px,calc(100vh-20px))] overflow-y-auto overflow-x-hidden thin-scrollbar overscroll-contain p-1.5 text-xs text-[var(--vs-fg-primary)] select-none"
    >
      {/* Search Input */}
      <div className="p-1 mb-1">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search models..."
          className="w-full bg-[var(--vs-bg-surface)] border border-[var(--vs-border-separator)] focus:border-[var(--vs-fg-info)] rounded px-2.5 py-1 text-xs text-[var(--vs-fg-primary)] placeholder-[var(--vs-fg-muted)] outline-none"
        />
      </div>

      {/* Model List Grouped by Tier */}
      <div className="space-y-1.5 max-h-56 overflow-y-auto scrollbar-thin scrollbar-thumb-[var(--vs-border-separator)]">
        {/* Frontier Cloud Group */}
        {frontierModels.length > 0 && (
          <div className="space-y-0.5">
            <div className="px-2 py-1 text-[10px] font-mono font-semibold text-[var(--vs-fg-muted)] uppercase tracking-wider">
              Frontier Cloud
            </div>
            {frontierModels.map(renderModelItem)}
          </div>
        )}

        {/* Local / Fast Group */}
        {localModels.length > 0 && (
          <div className="space-y-0.5 pt-1 border-t border-[var(--vs-border-separator)]">
            <div className="px-2 py-1 text-[10px] font-mono font-semibold text-[var(--vs-fg-muted)] uppercase tracking-wider">
              Local / Fast
            </div>
            {localModels.map(renderModelItem)}
          </div>
        )}

        {filteredModels.length === 0 && (
          <div className="p-2 text-center text-xs text-[var(--vs-fg-muted)]">
            No matching models
          </div>
        )}
      </div>

      {/* Divider */}
      <div className="my-1 border-t border-[var(--vs-border-separator)]" />

      {/* Configure Models Action */}
      <button
        type="button"
        onClick={() => {
          openWorkbenchSettings();
          onClose();
        }}
        className="w-full px-2 py-1.5 text-left rounded text-xs text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-hover)] transition-colors cursor-pointer flex items-center space-x-2"
      >
        <Settings className="w-3.5 h-3.5" />
        <span>Configure Models...</span>
      </button>
    </FloatingSurface>
  );
};

export default ModelSelectorPopover;
