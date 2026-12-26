import type React from 'react';
import type { PaperTriageStatus } from '../../../services/paperTriageService';

interface TriageEmptyDropZoneProps {
  status: PaperTriageStatus;
  onDrop: (e: React.DragEvent) => void;
}

export const TriageEmptyDropZone: React.FC<TriageEmptyDropZoneProps> = ({
  status,
  onDrop,
}) => {
  const getLabel = () => {
    switch (status) {
      case 'done':
        return 'Drop papers here to mark as Done';
      case 'review':
        return 'Drop papers here to mark for Review';
      case 'deleted':
        return 'Drop papers here to move to Deleted';
      default:
        return 'No papers in Pending';
    }
  };

  return (
    <div
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
      className="mx-2 my-2 py-3 px-3 border border-dashed border-[var(--vs-border-separator)] hover:border-[var(--vs-accent)] rounded text-center text-[11px] text-[var(--vs-fg-muted)] transition-colors"
    >
      {getLabel()}
    </div>
  );
};
