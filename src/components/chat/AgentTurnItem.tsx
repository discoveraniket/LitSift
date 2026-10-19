import React, { useState } from 'react';
import { AgentTurn } from '../../types/chat';
import { ToolExecutionBadge } from './ToolExecutionBadge';
import { ReasoningDisclosure } from './ReasoningDisclosure';
import { MarkdownAndLatexRenderer } from '../../utils/markdownRenderer';
import { FollowUpChipsGroup } from './FollowUpChipsGroup';
import { PerformanceMetricsBar } from './PerformanceMetricsBar';
import { Copy, Check, Trash2, AlertCircle } from 'lucide-react';

interface AgentTurnItemProps {
  turn: AgentTurn;
  onSelectChip?: (chip: string) => void;
  onDelete?: (id: string) => void;
}

export const AgentTurnItem: React.FC<AgentTurnItemProps> = ({
  turn,
  onSelectChip,
  onDelete,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(turn.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="group/turn flex flex-col py-2.5 transition-colors relative text-xs leading-relaxed font-sans">
      {/* 1. Tool Execution Badge */}
      {turn.toolSteps && turn.toolSteps.length > 0 && (
        <div className="space-y-1">
          {turn.toolSteps.map((tool) => (
            <ToolExecutionBadge key={tool.id} tool={tool} />
          ))}
        </div>
      )}

      {/* 2. Reasoning Disclosure */}
      {(turn.reasoning?.thinking || turn.thinking) && (
        <ReasoningDisclosure
          thinking={turn.reasoning?.thinking || turn.thinking || ''}
          durationText={turn.reasoning?.durationText}
          durationMs={turn.metrics?.totalTimeMs}
          isStreaming={turn.status === 'streaming' && !turn.content}
        />
      )}

      {/* 3. Structured Content Canvas (Markdown, LaTeX, Code Blocks) */}
      <div className="text-[#cccccc] select-text">
        <MarkdownAndLatexRenderer content={turn.content} />
        {turn.status === 'streaming' &&
          (Boolean(turn.content) || !(turn.reasoning?.thinking || turn.thinking)) && (
            <span className="inline-block w-1.5 h-3.5 ml-1 bg-[#38bdf8] animate-pulse align-middle" />
          )}
      </div>

      {/* 4. Follow-Up Chips */}
      {turn.followUpChips && turn.followUpChips.length > 0 && (
        <FollowUpChipsGroup chips={turn.followUpChips} onSelectChip={onSelectChip} />
      )}

      {/* 5. Error Banner if generation failed */}
      {turn.status === 'error' && (
        <div className="flex items-center space-x-1.5 text-red-400 text-[11px] pt-1.5">
          <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
          <span>{turn.error || 'Agent execution encountered an error.'}</span>
        </div>
      )}

      {/* 6. Turn Utility Row: Telemetry Bar & Action Icons */}
      <div className="flex items-center justify-between pt-1.5 select-none min-h-[24px]">
        <PerformanceMetricsBar
          metrics={turn.metrics}
          className="opacity-60 group-hover/turn:opacity-100 transition-opacity"
        />

        <div className="opacity-0 group-hover/turn:opacity-100 flex items-center space-x-1 transition-opacity ml-auto">
          <button
            type="button"
            onClick={handleCopy}
            title="Copy response"
            className="p-1 text-[#777777] hover:text-white rounded hover:bg-[#2b2b2b] transition-colors cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
          {onDelete && (
            <button
              type="button"
              onClick={() => onDelete(turn.id)}
              title="Delete response"
              className="p-1 text-[#777777] hover:text-red-400 rounded hover:bg-[#2b2b2b] transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default AgentTurnItem;
