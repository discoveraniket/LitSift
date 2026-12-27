import type React from 'react';
import { useState } from 'react';
import {
  Terminal,
  Search,
  Wrench,
  Code,
  Zap,
  ChevronRight,
  ChevronDown,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Copy,
  Check,
} from 'lucide-react';
import type { ToolStep } from '../../types/chat';

export function formatToolStepLog(step: ToolStep): string {
  const header = `${step.label}${step.durationText ? ` (${step.durationText})` : ''} [${step.status}]`;
  const cmd = step.command ? `\n$ ${step.command}` : '';
  const out = step.output ? `\n${step.output}` : '';
  return `${header}${cmd}${out}`;
}

interface ToolExecutionBadgeProps {
  tool: ToolStep;
}

export const ToolExecutionBadge: React.FC<ToolExecutionBadgeProps> = ({
  tool,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    const copyText = formatToolStepLog(tool);
    if (!copyText) return;
    navigator.clipboard.writeText(copyText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const renderIcon = () => {
    switch (tool.iconType) {
      case 'terminal':
        return (
          <Terminal className="w-3.5 h-3.5 text-[var(--vs-fg-info)] shrink-0" />
        );
      case 'search':
        return (
          <Search className="w-3.5 h-3.5 text-[var(--vs-fg-reasoning)] shrink-0" />
        );
      case 'code':
        return (
          <Code className="w-3.5 h-3.5 text-[var(--vs-fg-success)] shrink-0" />
        );
      case 'bolt':
        return (
          <Zap className="w-3.5 h-3.5 text-[var(--vs-fg-warning)] shrink-0" />
        );
      default:
        return (
          <Wrench className="w-3.5 h-3.5 text-[var(--vs-fg-muted)] shrink-0" />
        );
    }
  };

  return (
    <div className="mb-1.5 font-sans">
      {/* 1. Unified Single-Line Unboxed Tool Trigger with Copy */}
      <div className="flex items-center space-x-1.5 group/tool select-none py-0.5">
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className="flex items-center space-x-1.5 text-[11px] text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-primary)] transition-colors cursor-pointer group"
        >
          {renderIcon()}

          <span className="font-mono text-[11.5px] text-[var(--vs-fg-primary)] group-hover:text-[var(--vs-fg-active)] transition-colors">
            {tool.label}
          </span>

          {tool.durationText && (
            <>
              <span className="text-[var(--vs-fg-muted)] select-none">·</span>
              <span className="text-[var(--vs-fg-muted)]">
                {tool.durationText}
              </span>
            </>
          )}

          {tool.status === 'completed' ? (
            <CheckCircle2 className="w-3 h-3 text-[var(--vs-fg-success)]/80 ml-0.5 shrink-0" />
          ) : tool.status === 'running' ? (
            <Loader2 className="w-3 h-3 animate-spin text-[var(--vs-fg-info)] ml-0.5 shrink-0" />
          ) : tool.status === 'error' ? (
            <AlertCircle className="w-3 h-3 text-amber-400 ml-0.5 shrink-0" />
          ) : null}

          {isOpen ? (
            <ChevronDown className="w-3 h-3 text-[var(--vs-fg-muted)] group-hover:text-[var(--vs-fg-active)] transition-colors shrink-0" />
          ) : (
            <ChevronRight className="w-3 h-3 text-[var(--vs-fg-muted)] group-hover:text-[var(--vs-fg-active)] transition-colors shrink-0" />
          )}
        </button>

        {(tool.output || tool.command) && (
          <button
            type="button"
            onClick={handleCopy}
            title={copied ? 'Copied tool output' : 'Copy tool output'}
            className="opacity-0 group-hover/tool:opacity-100 p-0.5 text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-primary)] transition-opacity rounded hover:bg-[var(--vs-bg-surface)] cursor-pointer ml-0.5"
          >
            {copied ? (
              <Check className="w-3 h-3 text-emerald-400" />
            ) : (
              <Copy className="w-3 h-3" />
            )}
          </button>
        )}
      </div>

      {/* 2. Expandable Command & Output Logs Drawer (Minimal Left-Rail) */}
      {isOpen && (
        <div className="mt-1.5 mb-2 pl-3.5 border-l border-[var(--vs-border-subtle)] text-[11px] font-mono text-[var(--vs-fg-muted)] leading-relaxed max-w-full overflow-x-auto selection:bg-[var(--vs-accent)]/40 select-text">
          {tool.command && (
            <div className="text-[var(--vs-fg-info)] mb-1">
              <span className="text-[var(--vs-fg-muted)] select-none">$ </span>
              {tool.command}
            </div>
          )}
          {tool.output ? (
            <div className="text-[var(--vs-fg-primary)] whitespace-pre-wrap">
              {tool.output}
            </div>
          ) : (
            <div className="text-[var(--vs-fg-muted)] italic">
              Tool execution completed successfully.
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default ToolExecutionBadge;
