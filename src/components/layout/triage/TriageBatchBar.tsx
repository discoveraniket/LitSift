import type React from 'react';
import { Check, Clock, Inbox, Trash2, X } from 'lucide-react';
import type { PaperTriageStatus } from '../../../services/paperTriageService';

interface TriageBatchBarProps {
  selectedCount: number;
  isDeletedView?: boolean;
  onMoveToStatus: (status: PaperTriageStatus) => void;
  onClear: () => void;
}

export const TriageBatchBar: React.FC<TriageBatchBarProps> = ({
  selectedCount,
  isDeletedView = false,
  onMoveToStatus,
  onClear,
}) => {
  if (selectedCount < 2) return null;

  return (
    <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 flex items-center space-x-1 bg-[#1e1e1e] border border-[#3c3c3c] rounded-full shadow-2xl px-2.5 py-1 text-xs text-[#cccccc] animate-in fade-in slide-in-from-bottom-2 duration-150">
      <span className="font-mono text-[11px] text-[#858585] pr-1 border-r border-[#333333]">
        {selectedCount}
      </span>

      <button
        type="button"
        onClick={() => onMoveToStatus('done')}
        title="Move to Done"
        className="p-1 rounded hover:bg-[#2e7d32]/40 text-[#4caf50] hover:text-white transition-colors cursor-pointer"
      >
        <Check className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onClick={() => onMoveToStatus('review')}
        title="Move to Review"
        className="p-1 rounded hover:bg-[#f59e0b]/30 text-[#f59e0b] hover:text-white transition-colors cursor-pointer"
      >
        <Clock className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onClick={() => onMoveToStatus('pending')}
        title="Move to Pending"
        className="p-1 rounded hover:bg-[#0284c7]/30 text-[#38bdf8] hover:text-white transition-colors cursor-pointer"
      >
        <Inbox className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onClick={() => onMoveToStatus('deleted')}
        title={
          isDeletedView ? 'Permanently Delete Selected' : 'Move to Deleted'
        }
        className="p-1 rounded hover:bg-[#ef4444]/30 text-[#f87171] hover:text-white transition-colors cursor-pointer"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>

      <div className="w-[1px] h-3 bg-[#333333] mx-0.5" />

      <button
        type="button"
        onClick={onClear}
        title="Clear Selection"
        className="p-1 rounded hover:bg-[#333333] text-[#858585] hover:text-white transition-colors cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
