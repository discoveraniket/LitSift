import type React from 'react';
import Markdown, {
  defaultUrlTransform,
  type Components,
  type UrlTransform,
} from 'react-markdown';
import type { Element } from 'hast';
import { CodeBlockView } from '../components/chat/CodeBlockView';
import { slugifyHeading } from './tocParser';
import {
  REMARK_PLUGINS,
  REHYPE_PLUGINS,
  extractHastText,
} from './markdownAstConfig';

interface FormattedContentProps {
  content: string;
  className?: string;
  resolveImageUrl?: (src: string) => string | undefined;
}

const safeUrlTransform: UrlTransform = (url, key) => {
  if (key === 'src') {
    const trimmed = url.trim();
    if (/^(https?:\/\/|blob:|data:image\/|\/|\.)/i.test(trimmed)) {
      return url;
    }
    return defaultUrlTransform(url);
  }
  return defaultUrlTransform(url);
};

function findChildCodeElement(
  preNode: Element | undefined,
): Element | undefined {
  if (!preNode) return undefined;
  return preNode.children.find(
    (child): child is Element =>
      child.type === 'element' && child.tagName === 'code',
  );
}

function extractCodeLanguage(codeNode: Element): string {
  const classes = codeNode.properties?.className;
  if (!Array.isArray(classes)) return 'text';
  for (const cls of classes) {
    if (typeof cls === 'string' && cls.startsWith('language-')) {
      return cls.slice('language-'.length) || 'text';
    }
  }
  return 'text';
}

function createMarkdownComponents(
  resolveImageUrl: ((src: string) => string | undefined) | undefined,
  existingSlugs: Set<string>,
): Components {
  const makeHeadingSlug = (
    node: Element | undefined,
    deduplicateWithToc: boolean,
  ): string => {
    const text = extractHastText(node).trim();
    return deduplicateWithToc
      ? slugifyHeading(text, existingSlugs)
      : slugifyHeading(text);
  };

  return {
    h1({ node, children }) {
      const slug = makeHeadingSlug(node, false);
      return (
        <h1
          id={slug}
          data-section-slug={slug}
          className="text-2xl font-bold tracking-tight text-[var(--vs-fg-active)] mt-6 mb-3 scroll-mt-4"
        >
          {children}
        </h1>
      );
    },
    h2({ node, children }) {
      const slug = makeHeadingSlug(node, true);
      return (
        <h2
          id={slug}
          data-section-slug={slug}
          className="text-lg font-semibold text-[var(--vs-fg-active)] mt-6 mb-2.5 scroll-mt-4"
        >
          {children}
        </h2>
      );
    },
    h3({ node, children }) {
      const slug = makeHeadingSlug(node, true);
      return (
        <h3
          id={slug}
          data-section-slug={slug}
          className="text-base font-semibold text-[var(--vs-fg-primary)] mt-4 mb-2 scroll-mt-4"
        >
          {children}
        </h3>
      );
    },
    h4({ node, children }) {
      const slug = makeHeadingSlug(node, false);
      return (
        <h4
          id={slug}
          data-section-slug={slug}
          className="text-sm font-semibold text-[var(--vs-fg-muted)] mt-3 mb-1.5 scroll-mt-4"
        >
          {children}
        </h4>
      );
    },
    p({ children }) {
      return <p className="leading-relaxed mb-3 last:mb-0">{children}</p>;
    },
    pre({ node, children }) {
      const codeEl = findChildCodeElement(node);
      if (codeEl) {
        const language = extractCodeLanguage(codeEl);
        const rawCode = extractHastText(codeEl).replace(/\n$/, '');
        return <CodeBlockView language={language} code={rawCode} />;
      }
      return (
        <pre className="p-3 my-2.5 rounded-lg bg-[var(--vs-bg-surface)] border border-[var(--vs-border-subtle)] text-[11.5px] font-mono leading-relaxed text-[var(--vs-fg-primary)] overflow-x-auto whitespace-pre">
          {children}
        </pre>
      );
    },
    code({ className, children, ...props }) {
      return (
        <code
          className={`bg-[var(--vs-bg-surface)] text-[var(--vs-fg-info)] px-1.5 py-0.5 rounded font-mono text-[0.875em] border border-[var(--vs-border-subtle)] ${className ?? ''}`.trim()}
          {...props}
        >
          {children}
        </code>
      );
    },
    a({ href, children }) {
      return (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[var(--vs-fg-info)] hover:underline break-words"
        >
          {children}
        </a>
      );
    },
    img({ src, alt }) {
      const resolvedSrc = src
        ? resolveImageUrl
          ? resolveImageUrl(src)
          : src
        : undefined;
      if (!resolvedSrc) {
        return (
          <span className="inline-block px-2 py-1 my-2 rounded bg-[var(--vs-bg-surface)] border border-[var(--vs-border-subtle)] text-xs text-[var(--vs-fg-muted)]">
            [Image: {alt || src || 'missing'}]
          </span>
        );
      }
      return (
        <span className="block my-3">
          <img
            src={resolvedSrc}
            alt={alt || ''}
            className="max-w-full h-auto max-h-[540px] object-contain mx-auto rounded border border-[var(--vs-border-subtle)] bg-[var(--vs-bg-surface)]/60 p-1"
            loading="lazy"
          />
          {alt && (
            <span className="block mt-1.5 text-center text-xs text-[var(--vs-fg-muted)] italic">
              {alt}
            </span>
          )}
        </span>
      );
    },
    blockquote({ children }) {
      return (
        <blockquote className="border-l-2 border-[var(--vs-fg-info)] pl-3 py-0.5 text-[var(--vs-fg-info)] italic my-3">
          {children}
        </blockquote>
      );
    },
    ul({ className, children }) {
      const isTaskList = className?.includes('contains-task-list');
      return (
        <ul
          className={`${isTaskList ? 'list-none pl-1.5' : 'list-disc pl-5'} space-y-1 my-2`}
        >
          {children}
        </ul>
      );
    },
    ol({ children }) {
      return <ol className="list-decimal pl-5 space-y-1 my-2">{children}</ol>;
    },
    li({ children }) {
      return <li className="leading-relaxed">{children}</li>;
    },
    hr() {
      return (
        <hr className="border-0 border-t border-[var(--vs-border-subtle)] my-5" />
      );
    },
    table({ children }) {
      return (
        <div className="my-4 overflow-x-auto rounded border border-[var(--vs-border-subtle)]">
          <table className="w-full border-collapse text-left text-xs">
            {children}
          </table>
        </div>
      );
    },
    thead({ children }) {
      return <thead className="bg-[var(--vs-bg-menu)]">{children}</thead>;
    },
    th({ children, colSpan, rowSpan, style }) {
      return (
        <th
          colSpan={colSpan}
          rowSpan={rowSpan}
          style={style}
          className="border-b border-r border-[var(--vs-border-subtle)] last:border-r-0 px-3 py-2 font-semibold text-[var(--vs-fg-primary)] align-top"
        >
          {children}
        </th>
      );
    },
    td({ children, colSpan, rowSpan, style }) {
      return (
        <td
          colSpan={colSpan}
          rowSpan={rowSpan}
          style={style}
          className="border-b border-r border-[var(--vs-border-subtle)] last:border-r-0 px-3 py-2 text-[var(--vs-fg-primary)] align-top"
        >
          {children}
        </td>
      );
    },
    details({ open, children }) {
      return (
        <details
          open={open}
          className="my-2.5 rounded border border-[var(--vs-border-subtle)] bg-[var(--vs-bg-surface)]/70 px-3 py-1.5 text-xs text-[var(--vs-fg-muted)] [&_p]:mt-1.5 [&_p]:mb-0.5"
        >
          {children}
        </details>
      );
    },
    summary({ children }) {
      return (
        <summary className="cursor-pointer select-none font-mono text-[11px] text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-primary)] outline-none">
          {children}
        </summary>
      );
    },
    small({ children }) {
      return (
        <small className="text-[0.85em] text-[var(--vs-fg-muted)] leading-relaxed">
          {children}
        </small>
      );
    },
    figure({ children }) {
      return <figure className="my-4">{children}</figure>;
    },
    figcaption({ children }) {
      return (
        <figcaption className="mt-1.5 text-center text-xs text-[var(--vs-fg-muted)] italic">
          {children}
        </figcaption>
      );
    },
    input({ checked, disabled, type }) {
      if (type === 'checkbox') {
        return (
          <input
            type="checkbox"
            checked={Boolean(checked)}
            disabled={disabled ?? true}
            readOnly
            className="mr-2 align-middle accent-[var(--vs-fg-info)]"
          />
        );
      }
      return null;
    },
  };
}

export const MarkdownAndLatexRenderer: React.FC<FormattedContentProps> = ({
  content,
  className = '',
  resolveImageUrl,
}) => {
  if (!content) return null;

  const existingSlugs = new Set<string>();
  const components = createMarkdownComponents(resolveImageUrl, existingSlugs);
  const defaultSizeClass = /\btext-(?:xs|sm|base|lg|xl|2xl|\[)/.test(className)
    ? ''
    : 'text-[13px]';

  return (
    <div className={`space-y-2.5 ${defaultSizeClass} ${className}`.trim()}>
      <Markdown
        remarkPlugins={REMARK_PLUGINS}
        rehypePlugins={REHYPE_PLUGINS}
        urlTransform={safeUrlTransform}
        components={components}
      >
        {content}
      </Markdown>
    </div>
  );
};

export default MarkdownAndLatexRenderer;
