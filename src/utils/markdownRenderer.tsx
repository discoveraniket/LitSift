import React from 'react';
import katex from 'katex';
import { CodeBlockView } from '../components/chat/CodeBlockView';
import { slugifyHeading } from './tocParser';

interface FormattedContentProps {
  content: string;
  className?: string;
  resolveImageUrl?: (src: string) => string | undefined;
}

export const MarkdownAndLatexRenderer: React.FC<FormattedContentProps> = ({
  content,
  className = '',
  resolveImageUrl,
}) => {
  if (!content) return null;

  // Split content into code fences
  const parts = content.split(/(```[\s\S]*?```)/g);

  return (
    <div className={`space-y-3 leading-[1.75] text-[#d4d4d8] selection:bg-[#264f78] selection:text-white select-text ${className}`}>
      {parts.map((part, partIdx) => {
        if (part.startsWith('```') && part.endsWith('```')) {
          const lines = part.slice(3, -3).trim().split('\n');
          const language = lines[0].match(/^[a-zA-Z0-9_-]+$/) ? lines[0] : 'bash';
          const codeText = language && lines.length > 1 ? lines.slice(1).join('\n') : lines.join('\n');

          return <CodeBlockView key={partIdx} language={language} code={codeText} />;
        }

        return <div key={partIdx}>{renderTextAndMath(part, resolveImageUrl)}</div>;
      })}
    </div>
  );
};

function renderTextAndMath(text: string, resolveImageUrl?: (src: string) => string | undefined) {
  // Split on standalone display math blocks: $$...$$ starting and ending on their own line
  const displayMathParts = text.split(/(?:^|\n)\s*(\$\$[\s\S]*?\$\$)\s*(?:\n|$)/g);

  return displayMathParts.map((segment, segIdx) => {
    if (segment.startsWith('$$') && segment.endsWith('$$')) {
      const mathExpr = segment.slice(2, -2).trim();
      try {
        const mathHtml = katex.renderToString(mathExpr, { displayMode: true, throwOnError: false });
        return (
          <div
            key={segIdx}
            className="my-3 py-1 text-center overflow-x-auto selection:bg-[#264f78]"
            dangerouslySetInnerHTML={{ __html: mathHtml }}
          />
        );
      } catch {
        return (
          <div key={segIdx} className="my-2 font-mono text-xs text-sky-400 text-center">
            {mathExpr}
          </div>
        );
      }
    }

    const lines = segment.split('\n');
    const elements: React.ReactNode[] = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      // Check if this line starts a Markdown Table
      // Format: line has pipes (|) and the NEXT line is a table header separator (|---|---|)
      if (
        trimmed.startsWith('|') &&
        trimmed.endsWith('|') &&
        i + 1 < lines.length &&
        isTableSeparator(lines[i + 1].trim())
      ) {
        const headerLine = trimmed;
        i += 2; // skip header and separator
        const bodyLines: string[] = [];

        while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
          bodyLines.push(lines[i].trim());
          i++;
        }

        elements.push(renderTable(headerLine, bodyLines, `table-${segIdx}-${i}`, resolveImageUrl));
        continue;
      }

      // Standalone Markdown Image
      const standaloneImg = trimmed.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
      if (standaloneImg) {
        const [, alt, rawSrc] = standaloneImg;
        const resolved = resolveImageUrl?.(rawSrc) || (/^(https?:|data:|blob:)/i.test(rawSrc) ? rawSrc : undefined);
        elements.push(
          <figure key={`img-${segIdx}-${i}`} className="my-4 flex flex-col items-center">
            {resolved ? (
              <img
                src={resolved}
                alt={alt || 'Figure'}
                loading="lazy"
                className="max-w-full max-h-[540px] h-auto rounded border border-[#2b2b2b] bg-white/95 shadow-sm"
              />
            ) : (
              <div className="px-3 py-2 rounded border border-[#2b2b2b] bg-[#1e1e1e] text-[11px] font-mono text-[#6e7681]">
                Image: {alt || rawSrc}
              </div>
            )}
            {alt && (
              <figcaption className="mt-1.5 text-[11px] text-[#8b949e] text-center">
                {alt}
              </figcaption>
            )}
          </figure>
        );
        i++;
        continue;
      }

      if (!trimmed) {
        elements.push(<div key={`blank-${i}`} className="h-1.5" />);
        i++;
        continue;
      }

      // Hairline divider
      if (trimmed === '---' || trimmed === '***' || trimmed === '___') {
        elements.push(<div key={`div-${i}`} className="border-b border-[#2d2d2d] my-3.5" />);
        i++;
        continue;
      }

      // Section Headers (#, ##, ###)
      if (trimmed.startsWith('### ')) {
        const rawTitle = trimmed.slice(4).trim().replace(/\s*#+$/, '').trim();
        const headingId = slugifyHeading(rawTitle);
        elements.push(
          <h4
            id={headingId}
            data-section-slug={headingId}
            key={`h4-${i}`}
            className="font-semibold text-[#8dc5fe] text-sm tracking-tight mt-6 mb-2 flex items-center scroll-mt-6"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#58a6ff]/70 mr-2 shrink-0 select-none" />
            <span>{renderInlineFormatting(rawTitle)}</span>
          </h4>
        );
        i++;
        continue;
      }
      if (trimmed.startsWith('## ')) {
        const rawTitle = trimmed.slice(3).trim().replace(/\s*#+$/, '').trim();
        const headingId = slugifyHeading(rawTitle);
        elements.push(
          <h3
            id={headingId}
            data-section-slug={headingId}
            key={`h3-${i}`}
            className="text-lg font-bold text-white tracking-tight mt-8 mb-3.5 pl-3 py-1 border-l-[3px] border-[#58a6ff] bg-gradient-to-r from-[#58a6ff]/10 via-[#58a6ff]/[0.02] to-transparent rounded-r scroll-mt-6"
          >
            {renderInlineFormatting(rawTitle)}
          </h3>
        );
        i++;
        continue;
      }
      if (trimmed.startsWith('# ')) {
        elements.push(
          <h2
            key={`h2-${i}`}
            className="font-bold text-white text-xl tracking-tight mt-8 mb-4 border-b border-[#2d2d2d] pb-2"
          >
            {renderInlineFormatting(trimmed.slice(2))}
          </h2>
        );
        i++;
        continue;
      }

      // Blockquotes (> ...)
      if (trimmed.startsWith('>')) {
        const quoteLines: string[] = [];
        while (i < lines.length && lines[i].trim().startsWith('>')) {
          quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
          i++;
        }
        elements.push(
          <blockquote
            key={`quote-${i}`}
            className="my-4 pl-3.5 py-2 border-l-2 border-[#58a6ff]/60 bg-[#161b22]/50 rounded-r text-[#8b949e] italic text-xs leading-relaxed"
          >
            {quoteLines.map((ql, qIdx) => (
              <p key={qIdx} className={qIdx > 0 ? 'mt-1.5' : ''}>
                {renderInlineFormatting(ql)}
              </p>
            ))}
          </blockquote>
        );
        continue;
      }

      // Bullet points
      if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
        elements.push(
          <div key={`li-${i}`} className="flex items-start space-x-2 ml-1 my-1">
            <span className="text-[#6e7681] select-none text-[10px] leading-[1.75]">•</span>
            <span className="flex-1 leading-[1.75]">{renderInlineFormatting(trimmed.slice(2))}</span>
          </div>
        );
        i++;
        continue;
      }

      // Numbered lists
      const numMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
      if (numMatch) {
        elements.push(
          <div key={`ol-${i}`} className="flex items-start space-x-2 my-1">
            <span className="text-[#6e7681] font-mono text-xs select-none font-medium flex-shrink-0 leading-[1.75]">
              {numMatch[1]}.
            </span>
            <span className="flex-1 leading-[1.75]">{renderInlineFormatting(numMatch[2])}</span>
          </div>
        );
        i++;
        continue;
      }

      // Regular paragraph
      elements.push(
        <p key={`p-${i}`} className="my-2 leading-[1.75] text-[#d4d4d8]">
          {renderInlineFormatting(line, resolveImageUrl)}
        </p>
      );
      i++;
    }

    return <React.Fragment key={segIdx}>{elements}</React.Fragment>;
  });
}

function isTableSeparator(line: string): boolean {
  return (
    line.startsWith('|') &&
    line.endsWith('|') &&
    /^\|(\s*:?-+:?\s*\|)+$/.test(line)
  );
}

function parseTableRow(row: string): string[] {
  return row
    .slice(1, -1)
    .split('|')
    .map((cell) => cell.trim());
}

function renderTable(
  headerLine: string,
  bodyLines: string[],
  key: string,
  resolveImageUrl?: (src: string) => string | undefined
) {
  const headers = parseTableRow(headerLine);
  const rows = bodyLines.map((row) => parseTableRow(row));

  return (
    <div key={key} className="my-4 overflow-x-auto rounded-lg border border-[#2b2b2b] bg-[#171717] shadow-sm">
      <table className="w-full text-left text-xs border-collapse font-sans">
        <thead className="bg-[#202020] border-b border-[#2b2b2b] text-[#cccccc] font-semibold">
          <tr>
            {headers.map((h, hIdx) => (
              <th key={hIdx} className="px-3.5 py-2.5 border-r last:border-r-0 border-[#2b2b2b] font-medium tracking-tight">
                {renderInlineFormatting(h, resolveImageUrl)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#222222] text-[#bbbbbb]">
          {rows.map((row, rIdx) => (
            <tr
              key={rIdx}
              className={`hover:bg-[#1f1f1f] transition-colors ${
                rIdx % 2 === 1 ? 'bg-[#151515]/50' : 'bg-transparent'
              }`}
            >
              {row.map((cell, cIdx) => (
                <td
                  key={cIdx}
                  className="px-3.5 py-2.5 border-r last:border-r-0 border-[#2b2b2b] align-top leading-relaxed text-[#d4d4d4]"
                >
                  {renderInlineFormatting(cell, resolveImageUrl)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function renderInlineFormatting(line: string, resolveImageUrl?: (src: string) => string | undefined) {
  // Tokenize inline markdown: display math, inline math, images, links, bold, italic, code
  const inlineRegex = /(\$\$[^\$]+?\$\$|\$[^\$]+?\$|!\[[^\]]*\]\([^)]+\)|\[[^\]]+\]\([^)]+\)|\*\*[^\*]+?\*\*|\*[^\*]+?\*|`[^`]+?`)/g;
  const parts = line.split(inlineRegex);

  return parts.map((sub, idx) => {
    // 0. Inline Images: ![alt](src)
    if (sub.startsWith('![') && sub.includes('](') && sub.endsWith(')')) {
      const imgMatch = sub.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
      if (imgMatch) {
        const [, alt, rawSrc] = imgMatch;
        const resolved = resolveImageUrl?.(rawSrc) || (/^(https?:|data:|blob:)/i.test(rawSrc) ? rawSrc : undefined);
        return resolved ? (
          <img
            key={idx}
            src={resolved}
            alt={alt || 'Figure'}
            loading="lazy"
            className="inline-block max-w-full max-h-[320px] h-auto rounded border border-[#2b2b2b] bg-white/95 my-1"
          />
        ) : (
          <span key={idx} className="text-[11px] font-mono text-[#6e7681]">
            [{alt || rawSrc}]
          </span>
        );
      }
    }
    // 1. Math ($$...$$ or $...$)
    if (sub.startsWith('$$') && sub.endsWith('$$') && sub.length > 4) {
      const expr = sub.slice(2, -2).trim();
      try {
        const mathHtml = katex.renderToString(expr, { displayMode: false, throwOnError: false });
        return (
          <span
            key={idx}
            className="inline-math mx-0.5 text-[#79c0ff]"
            dangerouslySetInnerHTML={{ __html: mathHtml }}
          />
        );
      } catch {
        return <code key={idx} className="font-mono text-[#79c0ff]">{expr}</code>;
      }
    }
    if (sub.startsWith('$') && sub.endsWith('$') && sub.length > 2) {
      const expr = sub.slice(1, -1);
      try {
        const mathHtml = katex.renderToString(expr, { displayMode: false, throwOnError: false });
        return (
          <span
            key={idx}
            className="inline-math mx-0.5 text-[#79c0ff]"
            dangerouslySetInnerHTML={{ __html: mathHtml }}
          />
        );
      } catch {
        return <code key={idx} className="font-mono text-[#79c0ff]">{expr}</code>;
      }
    }

    // 2. Links: [label](url)
    if (sub.startsWith('[') && sub.includes('](') && sub.endsWith(')')) {
      const match = sub.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (match) {
        const [, label, url] = match;
        return (
          <a
            key={idx}
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#58a6ff] hover:text-[#79c0ff] underline underline-offset-2 decoration-[#58a6ff]/40 hover:decoration-[#79c0ff] transition-colors"
          >
            {label}
          </a>
        );
      }
    }

    // 3. Bold: **text**
    if (sub.startsWith('**') && sub.endsWith('**') && sub.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {sub.slice(2, -2)}
        </strong>
      );
    }

    // 4. Italic: *text*
    if (sub.startsWith('*') && sub.endsWith('*') && sub.length > 2) {
      return (
        <em key={idx} className="italic text-[#e6edf3]">
          {sub.slice(1, -1)}
        </em>
      );
    }

    // 5. Code: `text`
    if (sub.startsWith('`') && sub.endsWith('`') && sub.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 bg-[#ffffff]/[0.08] rounded-[3px] text-[#e0e0e0] font-mono text-[0.875em] font-normal"
        >
          {sub.slice(1, -1)}
        </code>
      );
    }

    return <React.Fragment key={idx}>{sub}</React.Fragment>;
  });
}

export default MarkdownAndLatexRenderer;
