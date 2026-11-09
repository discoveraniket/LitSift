import React, { useState, useEffect } from 'react';
import { Trash2, Zap } from 'lucide-react';
import { AIModelOption } from '../../types/chat';
import {
  getAllAvailableModels,
  deleteModel,
  touchModelUsage,
  MODEL_CONFIG_CHANGE_EVENT,
  SAVED_MODELS_CHANGE_EVENT,
} from '../../services/modelConfigService';

interface ModelHistoryListProps {
  onFeedback: (msg: string) => void;
}

export const ModelHistoryList: React.FC<ModelHistoryListProps> = ({ onFeedback }) => {
  const [availableModels, setAvailableModels] = useState<AIModelOption[]>(getAllAvailableModels);

  useEffect(() => {
    const handleSync = () => {
      setAvailableModels(getAllAvailableModels());
    };
    window.addEventListener(MODEL_CONFIG_CHANGE_EVENT, handleSync);
    window.addEventListener(SAVED_MODELS_CHANGE_EVENT, handleSync);
    return () => {
      window.removeEventListener(MODEL_CONFIG_CHANGE_EVENT, handleSync);
      window.removeEventListener(SAVED_MODELS_CHANGE_EVENT, handleSync);
    };
  }, []);

  const handleActivateModel = (modelId: string, name: string) => {
    touchModelUsage(modelId);
    window.dispatchEvent(new CustomEvent('litsift_switch_model', { detail: modelId }));
    onFeedback(`Active model switched to "${name}"`);
  };

  const handleDeleteModel = (modelId: string, name: string) => {
    deleteModel(modelId);
    onFeedback(`Removed "${name}" from history`);
  };

  return (
    <div className="space-y-2">
      <div className="text-xs font-semibold text-white uppercase tracking-wider font-mono">
        Model History ({availableModels.length})
      </div>

      <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
        {availableModels.map((m) => (
          <div
            key={m.id}
            className="flex items-center justify-between p-2 rounded bg-[#181818] border border-[#2b2b2b] hover:border-[#383838] transition-colors"
          >
            <div className="min-w-0 pr-3">
              <div className="flex items-center space-x-2">
                <span className="text-xs font-medium text-white truncate">{m.name}</span>
                <span className="text-[10px] text-[#777777] font-mono">
                  {m.provider === 'gemini' ? 'Gemini' : 'OpenAI'}
                </span>
              </div>
              <div className="text-[10px] text-[#666666] font-mono truncate">
                {m.id} {m.endpointUrl ? `· ${m.endpointUrl}` : ''}
              </div>
            </div>

            <div className="flex items-center space-x-1.5 flex-shrink-0">
              <button
                type="button"
                onClick={() => handleActivateModel(m.id, m.name)}
                className="px-2 py-0.5 rounded bg-[#252526] hover:bg-[#333333] text-xs text-[#cccccc] hover:text-white border border-[#383838] transition-colors cursor-pointer flex items-center space-x-1"
                title="Activate model"
              >
                <Zap className="w-3 h-3 text-[#58a6ff]" />
                <span>Use</span>
              </button>

              <button
                type="button"
                onClick={() => handleDeleteModel(m.id, m.name)}
                className="p-1 text-[#666666] hover:text-red-400 rounded transition-colors cursor-pointer"
                title="Delete from history"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default ModelHistoryList;
