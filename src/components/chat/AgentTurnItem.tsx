import type React from 'react';
import { useState } from 'react';
import { type AgentTurn, DEFAULT_MODEL_PRESET_ID } from '../../types/chat';
import {
  getAllAvailableModels,
  setActivePresetId,
} from '../../services/modelConfigService';
import { openWorkbenchSettings } from '../../services/workbenchCommandService';
import { ToolGroupDisclosure } from './ToolGroupDisclosure';
import { ReasoningDisclosure } from './ReasoningDisclosure';
import { MarkdownAndLatexRenderer } from '../../utils/markdownRenderer';
import { FollowUpChipsGroup } from './FollowUpChipsGroup';
import { PerformanceMetricsBar } from './PerformanceMetricsBar';
import {
  Copy,
  Check,
  Trash2,
  AlertCircle,
  ArrowRight,
  Sparkles,
  Cpu,
} from 'lucide-react';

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
      {/* 1. Tool Group Disclosure (Collapsible & Minimalist, matching ReasoningDisclosure) */}
      {turn.toolSteps && turn.toolSteps.length > 0 && (
        <ToolGroupDisclosure
          toolSteps={turn.toolSteps}
          isStreaming={turn.status === 'streaming'}
        />
      )}

      {/* 2. Reasoning Disclosure */}
      {(turn.reasoning?.segments?.length ||
        turn.reasoning?.thinking ||
        turn.thinking) && (
        <ReasoningDisclosure
          thinking={turn.reasoning?.thinking || turn.thinking || ''}
          segments={turn.reasoning?.segments}
          durationText={turn.reasoning?.durationText}
          durationMs={turn.metrics?.totalTimeMs}
          isStreaming={turn.status === 'streaming' && !turn.content}
        />
      )}

      {/* 3. Structured Content Canvas (Markdown, LaTeX, Code Blocks) */}
      <div className="text-[var(--vs-fg-primary)] select-text">
        <MarkdownAndLatexRenderer content={turn.content} />
        {turn.status === 'streaming' &&
          (Boolean(turn.content) ||
            !(
              turn.reasoning?.segments?.length ||
              turn.reasoning?.thinking ||
              turn.thinking
            )) && (
            <span className="inline-block w-1.5 h-3.5 ml-1 bg-[var(--vs-fg-info)] animate-pulse align-middle" />
          )}
      </div>

      {/* 4. Follow-Up Chips */}
      {turn.followUpChips && turn.followUpChips.length > 0 && (
        <FollowUpChipsGroup
          chips={turn.followUpChips}
          onSelectChip={onSelectChip}
        />
      )}

      {/* 5. Error Banner if generation failed */}
      {turn.status === 'error' && (
        <div className="pt-2">
          {turn.error &&
          (turn.error.includes('429') ||
            turn.error.includes('403') ||
            turn.error.includes('401') ||
            turn.error.toLowerCase().includes('rate limit') ||
            turn.error.includes('free-tier limit') ||
            turn.error.includes('free-models-per-day') ||
            turn.error.includes('Authorization Error')) ? (
            <div className="p-2.5 rounded-md bg-[var(--vs-bg-surface)] border border-[var(--vs-fg-warning)]/40 text-xs space-y-2">
              <div className="flex items-start space-x-2 text-amber-300">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-amber-400" />
                <div className="space-y-1">
                  <div className="font-medium text-[11.5px] text-amber-300">
                    {turn.error.includes('429')
                      ? 'Provider Rate Limit'
                      : 'Provider API Alert'}
                  </div>
                  <p className="text-[11px] text-[var(--vs-fg-primary)] leading-relaxed">
                    {turn.error}
                  </p>
                </div>
              </div>

              {/* 1-Click Model Switch Alternatives */}
              <div className="pt-1.5 border-t border-[var(--vs-fg-danger)] flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setActivePresetId(DEFAULT_MODEL_PRESET_ID)}
                  className="inline-flex items-center space-x-1 px-2 py-1 rounded bg-[var(--vs-bg-surface)] hover:bg-[var(--vs-bg-hover)] text-[var(--vs-fg-active)] text-[10.5px] border border-[var(--vs-border-separator)] transition-colors cursor-pointer"
                  title="Switch to Google Gemini Flash Lite"
                >
                  <Sparkles className="w-3 h-3 text-[var(--vs-fg-info)]" />
                  <span>Switch to Gemini 3.1 Flash Lite</span>
                  <ArrowRight className="w-2.5 h-2.5 opacity-60" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nvidiaPreset = getAllAvailableModels().find(
                      (m) => m.providerDialect === 'nvidia',
                    );
                    if (nvidiaPreset) {
                      setActivePresetId(nvidiaPreset.id);
                    } else {
                      openWorkbenchSettings();
                    }
                  }}
                  className="inline-flex items-center space-x-1 px-2 py-1 rounded bg-[var(--vs-bg-surface)] hover:bg-[var(--vs-bg-hover)] text-[var(--vs-fg-active)] text-[10.5px] border border-[var(--vs-border-separator)] transition-colors cursor-pointer"
                  title="Switch to NVIDIA NIM"
                >
                  <Cpu className="w-3 h-3 text-emerald-400" />
                  <span>Switch to NVIDIA NIM</span>
                  <ArrowRight className="w-2.5 h-2.5 opacity-60" />
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center space-x-1.5 text-red-400 text-[11px]">
              <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
              <span>
                {turn.error || 'Agent execution encountered an error.'}
              </span>
            </div>
          )}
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
            className="p-1 text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] rounded hover:bg-[var(--vs-bg-surface)] transition-colors cursor-pointer"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>
          {onDelete && (
            <button
              type="button"
              onClick={() => onDelete(turn.id)}
              title="Delete response"
              className="p-1 text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-danger)] rounded hover:bg-[var(--vs-bg-surface)] transition-colors cursor-pointer"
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
