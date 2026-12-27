import type React from 'react';
import { UploadCloud } from 'lucide-react';

export const SearchDropZone: React.FC = () => {
  return (
    <div className="border border-dashed border-[var(--vs-border-separator)] hover:border-[var(--vs-border-menu)] rounded-lg p-6 flex flex-col items-center justify-center text-center space-y-2 transition-colors cursor-default">
      <UploadCloud className="w-6 h-6 text-[var(--vs-fg-muted)]" />
      <div className="text-xs text-[var(--vs-fg-muted)]">
        Drop external{' '}
        <span className="text-[var(--vs-fg-primary)] font-medium">.pdf</span> or{' '}
        <span className="text-[var(--vs-fg-primary)] font-medium">.csv</span>{' '}
        files here to import directly
      </div>
    </div>
  );
};

export default SearchDropZone;
