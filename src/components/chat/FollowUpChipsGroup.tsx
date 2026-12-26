import type React from 'react';
import { ArrowUpRight } from 'lucide-react';

interface FollowUpChipsGroupProps {
  chips?: string[];
  onSelectChip?: (chip: string) => void;
}

export const FollowUpChipsGroup: React.FC<FollowUpChipsGroupProps> = ({
  chips,
  onSelectChip,
}) => {
  if (!chips || chips.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-1.5 pt-2 my-2 select-none">
      {chips.map((chip) => (
        <button
          key={chip}
          type="button"
          onClick={() => onSelectChip?.(chip)}
          className="group px-2.5 py-1 rounded-md bg-[var(--vs-bg-surface)] hover:bg-[var(--vs-bg-hover)] border border-[var(--vs-border-subtle)] hover:border-[var(--vs-border-separator)] text-[var(--vs-fg-primary)] hover:text-[var(--vs-fg-active)] text-[11px] font-normal transition-all cursor-pointer inline-flex items-center space-x-1 shadow-sm"
        >
          <span>{chip}</span>
          <ArrowUpRight className="w-3 h-3 text-[var(--vs-fg-muted)] group-hover:text-sky-400 transition-colors" />
        </button>
      ))}
    </div>
  );
};

export default FollowUpChipsGroup;
