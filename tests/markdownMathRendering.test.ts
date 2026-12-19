import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import MarkdownAndLatexRenderer from '../src/utils/markdownRenderer';

function renderMarkdown(content: string): string {
  return renderToStaticMarkup(
    createElement(MarkdownAndLatexRenderer, { content }),
  );
}

describe('Markdown math rendering', () => {
  it('renders the inline math syntax used in paper text', () => {
    const html = renderMarkdown(
      'The burst size is 44 after 35 min at  $37^{\\circ}$ C.',
    );

    expect(html).toContain('class="katex"');
    expect(html).not.toContain('text-[#79c0ff]');
  });

  it('renders display math and math inside raw HTML', () => {
    const html = renderMarkdown(
      '$$\nx = y + 1\n$$\n\n<div>Temperature: $37^{\\circ}$ C.</div>',
    );

    expect(html).toContain('class="katex-display"');
    expect(html.match(/class="katex"/g)).toHaveLength(2);
  });

  it('leaves currency, escaped dollars, and inline code as literal text', () => {
    const html = renderMarkdown(
      'Costs $50 and $100. Escaped: \\$37. Code: `$37^{\\circ}$`.',
    );

    expect(html).not.toContain('class="katex"');
    expect(html).toContain('$50 and $100');
    expect(html).toContain('Escaped: $37.');
    expect(html).toContain('$37^{\\circ}$');
  });
});
