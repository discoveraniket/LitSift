import React, { useState } from 'react';
import {
  Terminal,
  Search,
  Wrench,
  Code,
  Zap,
  ChevronRight,
  ChevronDown,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import { ToolStep } from '../../types/chat';

interface ToolExecutionBadgeProps {
  tool: ToolStep;
}

export const ToolExecutionBadge: React.FC<ToolExecutionBadgeProps> = ({ tool }) => {
  const [isOpen, setIsOpen] = useState(false);

  const renderIcon = () => {
    switch (tool.iconType) {
      case 'terminal':
        return <Terminal className="w-3.5 h-3.5 text-[#38bdf8] shrink-0" />;
      case 'search':
        return <Search className="w-3.5 h-3.5 text-[#a78bfa] shrink-0" />;
      case 'code':
        return <Code className="w-3.5 h-3.5 text-[#34d399] shrink-0" />;
      case 'bolt':
        return <Zap className="w-3.5 h-3.5 text-[#f59e0b] shrink-0" />;
      default:
        return <Wrench className="w-3.5 h-3.5 text-[#888888] shrink-0" />;
    }
  };

  return (
    <div className="mb-1.5 font-sans">
      {/* 1. Unified Single-Line Unboxed Tool Trigger */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex items-center space-x-1.5 text-[11px] text-[#777777] hover:text-[#cccccc] transition-colors py-0.5 cursor-pointer group select-none"
      >
        {renderIcon()}

        <span className="font-mono text-[11.5px] text-[#bbbbbb] group-hover:text-white transition-colors">
          {tool.label}
        </span>

        {tool.durationText && (
          <>
            <span className="text-[#444444] select-none">·</span>
            <span className="text-[#777777]">{tool.durationText}</span>
          </>
        )}

        {tool.status === 'completed' ? (
          <CheckCircle2 className="w-3 h-3 text-[#34d399]/80 ml-0.5 shrink-0" />
        ) : tool.status === 'running' ? (
          <Loader2 className="w-3 h-3 animate-spin text-[#38bdf8] ml-0.5 shrink-0" />
        ) : null}

        {isOpen ? (
          <ChevronDown className="w-3 h-3 text-[#666666] group-hover:text-white transition-colors shrink-0" />
        ) : (
          <ChevronRight className="w-3 h-3 text-[#666666] group-hover:text-white transition-colors shrink-0" />
        )}
      </button>

      {/* 2. Expandable Command & Output Logs Drawer (Minimal Left-Rail) */}
      {isOpen && (
        <div className="mt-1.5 mb-2 pl-3.5 border-l border-[#2e2e2e] text-[11px] font-mono text-[#999999] leading-relaxed max-w-full overflow-x-auto selection:bg-[#264f78] select-text">
          {tool.command && (
            <div className="text-[#38bdf8] mb-1">
              <span className="text-[#666666] select-none">$ </span>
              {tool.command}
            </div>
          )}
          {tool.output ? (
            <div className="text-[#cccccc] whitespace-pre-wrap">{tool.output}</div>
          ) : (
            <div className="text-[#777777] italic">Tool execution completed successfully.</div>
          )}
        </div>
      )}
    </div>
  );
};

export default ToolExecutionBadge;
