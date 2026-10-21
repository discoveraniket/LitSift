import React, { useState, useEffect, useRef } from 'react';
import { Wrench, Loader2, ChevronDown, ChevronRight, Copy, Check } from 'lucide-react';
import { ToolStep } from '../../types/chat';
import { ToolExecutionBadge } from './ToolExecutionBadge';

interface ToolGroupDisclosureProps {
  toolSteps: ToolStep[];
  isStreaming?: boolean;
}

function calculateTotalDuration(steps: ToolStep[]): string {
  let totalMs = 0;
  let hasValidDuration = false;

  for (const step of steps) {
    if (!step.durationText) continue;
    const text = step.durationText.trim();
    const matchMs = text.match(/^([\d.]+)\s*ms$/i);
    if (matchMs) {
      totalMs += parseFloat(matchMs[1]) || 0;
      hasValidDuration = true;
      continue;
    }
    const matchS = text.match(/^([\d.]+)\s*s$/i);
    if (matchS) {
      totalMs += (parseFloat(matchS[1]) || 0) * 1000;
      hasValidDuration = true;
      continue;
    }
    const matchM = text.match(/^([\d.]+)\s*m$/i);
    if (matchM) {
      totalMs += (parseFloat(matchM[1]) || 0) * 60000;
      hasValidDuration = true;
      continue;
    }
  }

  if (!hasValidDuration || totalMs <= 0) return '';
  if (totalMs < 1000) return `${Math.round(totalMs)}ms`;
  return `${(totalMs / 1000).toFixed(1)}s`;
}

export const ToolGroupDisclosure: React.FC<ToolGroupDisclosureProps> = ({
  toolSteps,
  isStreaming = false,
}) => {
  const isRunning = isStreaming || toolSteps.some((t) => t.status === 'running');
  const [isOpen, setIsOpen] = useState(isRunning);
  const [copied, setCopied] = useState(false);
  const prevRunningRef = useRef(isRunning);

  useEffect(() => {
    if (isRunning && !prevRunningRef.current) {
      setIsOpen(true);
    } else if (!isRunning && prevRunningRef.current) {
      setIsOpen(false);
    }
    prevRunningRef.current = isRunning;
  }, [isRunning]);

  if (!toolSteps || toolSteps.length === 0) return null;

  const totalDuration = calculateTotalDuration(toolSteps);
  const runningTool = toolSteps.find((t) => t.status === 'running');
  const completedCount = toolSteps.filter((t) => t.status === 'completed').length;
  const hasError = toolSteps.some((t) => t.status === 'error');

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    const allLogs = toolSteps
      .map((t) => {
        const header = `${t.label}${t.durationText ? ` (${t.durationText})` : ''} [${t.status}]`;
        const cmd = t.command ? `\n$ ${t.command}` : '';
        const out = t.output ? `\n${t.output}` : '';
        return `${header}${cmd}${out}`;
      })
      .join('\n\n---\n\n');

    if (!allLogs) return;
    navigator.clipboard.writeText(allLogs);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="mb-2 text-xs font-sans">
      {/* Header Row with Toggle & Quick Copy (matches ReasoningDisclosure) */}
      <div className="flex items-center space-x-1.5 group/tools select-none py-0.5">
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className="flex items-center space-x-1.5 text-[11px] text-[#777777] hover:text-[#cccccc] transition-colors cursor-pointer group"
        >
          {isRunning ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#38bdf8] shrink-0" />
          ) : (
            <Wrench
              className={`w-3.5 h-3.5 shrink-0 transition-colors ${
                hasError
                  ? 'text-amber-400 group-hover:text-amber-300'
                  : 'text-[#888888] group-hover:text-white'
              }`}
            />
          )}

          <span className="font-normal text-[11px]">
            {isRunning
              ? runningTool
                ? `Running ${runningTool.label}...`
                : `Executing tools (${completedCount}/${toolSteps.length})...`
              : totalDuration
              ? `Used ${toolSteps.length} ${toolSteps.length === 1 ? 'tool' : 'tools'} · ${totalDuration}`
              : `Used ${toolSteps.length} ${toolSteps.length === 1 ? 'tool' : 'tools'}`}
          </span>

          {isOpen ? (
            <ChevronDown className="w-3 h-3 text-[#777777] group-hover:text-white transition-colors shrink-0" />
          ) : (
            <ChevronRight className="w-3 h-3 text-[#777777] group-hover:text-white transition-colors shrink-0" />
          )}
        </button>

        <button
          type="button"
          onClick={handleCopy}
          title={copied ? 'Copied tool logs' : 'Copy all tool logs'}
          className="opacity-0 group-hover/tools:opacity-100 p-0.5 text-[#666666] hover:text-[#cccccc] transition-opacity rounded hover:bg-[#252525] cursor-pointer ml-0.5"
        >
          {copied ? (
            <Check className="w-3 h-3 text-emerald-400" />
          ) : (
            <Copy className="w-3 h-3" />
          )}
        </button>
      </div>

      {/* Expandable Tools Drawer (Minimalist Left-Rail borderless layout) */}
      {isOpen && (
        <div className="mt-1.5 mb-2 pl-3.5 border-l border-[#2e2e2e] space-y-1 select-text">
          {toolSteps.map((tool) => (
            <ToolExecutionBadge key={tool.id} tool={tool} />
          ))}
        </div>
      )}
    </div>
  );
};

export default ToolGroupDisclosure;
