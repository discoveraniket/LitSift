import type React from 'react';
import { useState } from 'react';
import { Copy, Check } from 'lucide-react';

interface CodeTextViewProps {
  content: string;
  language?: 'json' | 'xml' | 'markdown' | 'text';
  label?: string;
}

export const CodeTextView: React.FC<CodeTextViewProps> = ({
  content,
  language = 'text',
  label,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy to clipboard', err);
    }
  };

  const lines = content.split('\n');
  const approxTokens = Math.round(content.length / 4);

  return (
    <div className="flex flex-col h-full bg-[var(--vs-bg-surface)] text-[var(--vs-fg-primary)] font-mono text-xs select-text">
      {/* Utility Bar */}
      <div className="flex items-center justify-between px-4 py-2 bg-[var(--vs-bg-editor)] border-b border-[var(--vs-border-subtle)] shrink-0 text-[11px] text-[var(--vs-fg-muted)]">
        <div className="flex items-center space-x-3">
          {label && (
            <span className="font-medium text-[var(--vs-fg-primary)]">
              {label}
            </span>
          )}
          <span className="uppercase px-1.5 py-0.5 rounded bg-[var(--vs-bg-surface)] text-[10px] text-[var(--vs-fg-muted)]">
            {language}
          </span>
          <span>{lines.length.toLocaleString()} lines</span>
          <span>~{approxTokens.toLocaleString()} tokens</span>
        </div>

        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded bg-[var(--vs-bg-surface)] hover:bg-[var(--vs-bg-hover)] text-[var(--vs-fg-active)] hover:text-[var(--vs-fg-info)] transition-colors cursor-pointer text-xs"
          title="Copy content to clipboard"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-[var(--vs-fg-success)]" />
              <span className="text-[var(--vs-fg-success)]">Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 opacity-70" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>

      {/* Code / Text Canvas with Line Numbers */}
      <div className="flex-1 overflow-auto p-4 leading-relaxed">
        <pre className="table w-full border-collapse">
          <tbody>
            {lines.map((line, idx) => (
              <tr
                key={`${line}-${lines.slice(0, idx).join('\n').length}`}
                className="hover:bg-[var(--vs-bg-surface)] transition-colors"
              >
                <td className="w-12 select-none text-right pr-4 text-[#555] text-[11px] font-mono align-top py-0.5">
                  {idx + 1}
                </td>
                <td className="whitespace-pre-wrap break-all text-[var(--vs-fg-primary)] font-mono text-xs align-top py-0.5">
                  {line || ' '}
                </td>
              </tr>
            ))}
          </tbody>
        </pre>
      </div>
    </div>
  );
};

export default CodeTextView;
