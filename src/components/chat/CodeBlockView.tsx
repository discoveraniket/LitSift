import type React from 'react';
import { useState } from 'react';
import { AtSign, Copy, Check } from 'lucide-react';

interface CodeBlockViewProps {
  language?: string;
  code: string;
}

export const CodeBlockView: React.FC<CodeBlockViewProps> = ({
  language = 'bash',
  code,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="my-2.5 rounded-lg bg-[var(--vs-bg-surface)] border border-[var(--vs-bg-surface)] overflow-hidden text-xs">
      {/* Top Utility Bar (Language tag on left, Reference (@) + Copy on right) */}
      <div className="flex items-center justify-between px-3 py-1.5 bg-[var(--vs-bg-surface)] border-b border-[var(--vs-bg-surface)] text-[11px] text-[var(--vs-fg-muted)] select-none">
        <span className="font-mono text-[var(--vs-fg-muted)] lowercase">
          {language || 'code'}
        </span>

        <div className="flex items-center space-x-1.5">
          {/* Reference in Context (@) button - styled clearly for visibility */}
          <button
            type="button"
            title="Reference in Context (@) - will be wired in next phase"
            className="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded text-[10.5px] font-mono text-[var(--vs-fg-info)] bg-[var(--vs-bg-surface)] hover:bg-[var(--vs-bg-surface)] border border-[var(--vs-border-separator)] hover:border-[var(--vs-fg-info)] hover:text-[var(--vs-fg-active)] transition-all cursor-pointer"
          >
            <AtSign className="w-3 h-3 text-[var(--vs-fg-info)]" />
            <span>Reference</span>
          </button>

          {/* Copy button */}
          <button
            type="button"
            onClick={handleCopy}
            title={copied ? 'Copied!' : 'Copy Code'}
            className="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded text-[10.5px] font-sans text-[var(--vs-fg-primary)] hover:text-[var(--vs-fg-active)] bg-[var(--vs-bg-surface)] hover:bg-[var(--vs-bg-surface)] border border-[var(--vs-border-separator)] transition-all cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3 h-3 text-emerald-400" />
                <span className="text-emerald-400">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3 text-[var(--vs-fg-muted)]" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Code Text Content */}
      <pre className="p-3 text-[11.5px] font-mono leading-relaxed text-[var(--vs-fg-primary)] overflow-x-auto whitespace-pre selection:bg-[var(--vs-fg-info)] selection:text-[var(--vs-fg-active)] select-text">
        <code>{code}</code>
      </pre>
    </div>
  );
};

export default CodeBlockView;
