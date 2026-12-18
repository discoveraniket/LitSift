import type React from 'react';
import { UploadCloud } from 'lucide-react';

export const SearchDropZone: React.FC = () => {
  return (
    <div className="border border-dashed border-[#383838] hover:border-[#555555] rounded-lg p-6 flex flex-col items-center justify-center text-center space-y-2 transition-colors cursor-default">
      <UploadCloud className="w-6 h-6 text-[#6e7681]" />
      <div className="text-xs text-[#858585]">
        Drop external <span className="text-[#cccccc] font-medium">.pdf</span>{' '}
        or <span className="text-[#cccccc] font-medium">.csv</span> files here
        to import directly
      </div>
    </div>
  );
};

export default SearchDropZone;
