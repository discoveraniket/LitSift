import type React from 'react';
import { useState } from 'react';
import { ChevronRight, ChevronDown } from 'lucide-react';
import type { PaperTriageStatus } from '../../../services/paperTriageService';

interface TriageAccordionHeaderProps {
  status: PaperTriageStatus;
  label: string;
  count: number;
  isOpen: boolean;
  onToggle: () => void;
  onDrop: (e: React.DragEvent) => void;
}

export const TriageAccordionHeader: React.FC<TriageAccordionHeaderProps> = ({
  status: _status,
  label,
  count,
  isOpen,
  onToggle,
  onDrop,
}) => {
  const [isDragOver, setIsDragOver] = useState(false);

  return (
    <button
      type="button"
      onClick={onToggle}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        setIsDragOver(false);
        onDrop(e);
      }}
      className={`h-[28px] shrink-0 flex items-center justify-between px-3 cursor-pointer select-none text-[11px] font-semibold tracking-wide transition-colors ${
        isDragOver
          ? 'bg-[#007acc]/30 border-l-2 border-[#007acc] text-white'
          : 'text-[#cccccc] hover:bg-[#2a2d2e]'
      }`}
    >
      <div className="flex items-center space-x-1.5 truncate">
        {isOpen ? (
          <ChevronDown className="w-3.5 h-3.5 text-[#858585] shrink-0" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 text-[#858585] shrink-0" />
        )}
        <span className="truncate">{label}</span>
      </div>

      <span
        className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono transition-colors ${
          count > 0 ? 'bg-[#2d2d2d] text-[#858585]' : 'text-[#555555]'
        }`}
      >
        {count}
      </span>
    </button>
  );
};
