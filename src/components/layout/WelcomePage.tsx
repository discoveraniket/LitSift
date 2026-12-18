import type React from 'react';
import { FolderOpen } from 'lucide-react';
import { LitSiftLogo } from '../brand/LitSiftLogo';

interface WelcomePageProps {
  onOpenFolder: () => void;
  onNewFolder?: () => void;
  onNewFile?: () => void;
}

export const WelcomePage: React.FC<WelcomePageProps> = ({ onOpenFolder }) => {
  return (
    <div className="h-full w-full bg-[#1f1f1f] text-[#cccccc] flex flex-col items-center justify-center p-6 select-none font-sans">
      <div className="flex flex-col items-center text-center space-y-6">
        {/* Brand Icon & Heading */}
        <div className="flex flex-col items-center space-y-3">
          <div className="p-3 rounded-2xl bg-[#181818] border border-[#2b2b2b] shadow-inner">
            <LitSiftLogo size={44} />
          </div>
          <h1 className="text-2xl font-semibold text-white tracking-tight">
            LitSift<span className="text-[#38bdf8]">2</span>
          </h1>
        </div>

        {/* Single Centered Action Button */}
        <div className="flex items-center justify-center">
          <button
            type="button"
            onClick={onOpenFolder}
            className="w-48 h-10 px-5 flex items-center justify-center space-x-2.5 bg-[#007acc] hover:bg-[#0062a3] active:bg-[#00558f] text-white rounded-md text-xs font-medium transition-all shadow-sm cursor-pointer whitespace-nowrap group"
          >
            <FolderOpen className="w-4 h-4 flex-shrink-0 text-white/90 group-hover:scale-105 transition-transform" />
            <span>Open Workspace</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default WelcomePage;
