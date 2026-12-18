import type { Element, ElementContent, Parent, Root, Text } from 'hast';
import type { PluggableList } from 'unified';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import rehypeKatex from 'rehype-katex';

interface MdastNode {
  type: string;
  value?: string;
  children?: MdastNode[];
}

type SanitizeSchema = NonNullable<Parameters<typeof rehypeSanitize>[0]>;

/**
 * Extended GitHub-style HAST sanitization schema supporting academic HTML
 * structures (MinerU/PMC tables with spans, <details>/<summary>, <small>,
 * figures, captions) while preserving `remark-math` class markers.
 */
export const academicSanitizeSchema: SanitizeSchema = {
  ...defaultSchema,
  tagNames: [
    ...(defaultSchema.tagNames ?? []),
    'small',
    'figure',
    'figcaption',
    'caption',
    'u',
  ],
  attributes: {
    ...defaultSchema.attributes,
    code: [
      ...(defaultSchema.attributes?.code ?? []),
      ['className', /^language-./, 'math-inline', 'math-display'],
    ],
  },
};

const SKIP_MATH_SCAN_TAGS = new Set(['pre', 'code', 'math', 'script', 'style']);

function hasMathOrKatexClass(node: Element): boolean {
  const classes = node.properties?.className;
  if (!Array.isArray(classes)) return false;
  return classes.some(
    (cls) =>
      cls === 'language-math' ||
      cls === 'math-inline' ||
      cls === 'math-display' ||
      cls === 'katex',
  );
}

function isEscaped(text: string, index: number): boolean {
  let backslashes = 0;
  for (let i = index - 1; i >= 0 && text[i] === '\\'; i--) {
    backslashes++;
  }
  return backslashes % 2 === 1;
}

function makeMathNode(expr: string, display: boolean): Element {
  return {
    type: 'element',
    tagName: display ? 'span' : 'code',
    properties: {
      className: ['language-math', display ? 'math-display' : 'math-inline'],
    },
    children: [{ type: 'text', value: expr }],
  };
}

/**
 * Splits a HAST text string into text and math HAST nodes using Pandoc-style
 * `$...$` and `$$...$$` delimiters, avoiding currency false positives like `$50`.
 */
function splitMathFromText(value: string): ElementContent[] | null {
  if (!value.includes('$')) return null;

  const nodes: ElementContent[] = [];
  let cursor = 0;
  let i = 0;
  let matched = false;

  const pushText = (slice: string) => {
    if (!slice) return;
    const prev = nodes[nodes.length - 1];
    if (prev && prev.type === 'text') {
      prev.value += slice;
    } else {
      nodes.push({ type: 'text', value: slice });
    }
  };

  while (i < value.length) {
    if (value[i] !== '$' || isEscaped(value, i)) {
      i++;
      continue;
    }

    // Display math inside raw HTML blocks: $$...$$
    if (value[i + 1] === '$') {
      let close = i + 2;
      let found = -1;
      while (close < value.length - 1) {
        if (
          value[close] === '$' &&
          value[close + 1] === '$' &&
          !isEscaped(value, close)
        ) {
          found = close;
          break;
        }
        close++;
      }

      const expr = found !== -1 ? value.slice(i + 2, found).trim() : '';
      if (found !== -1 && expr.length > 0) {
        pushText(value.slice(cursor, i));
        nodes.push(makeMathNode(expr, true));
        cursor = found + 2;
        i = cursor;
        matched = true;
        continue;
      }
      i += 2;
      continue;
    }

    // Inline math inside raw HTML blocks: $...$ (Pandoc single-dollar rule)
    const afterOpen = value[i + 1];
    if (!afterOpen || /\s/.test(afterOpen)) {
      i++;
      continue;
    }

    let close = i + 1;
    let found = -1;
    while (close < value.length) {
      if (value[close] === '\n') break;
      if (
        value[close] === '$' &&
        value[close + 1] !== '$' &&
        !isEscaped(value, close)
      ) {
        const beforeClose = value[close - 1];
        const afterClose = value[close + 1];
        if (
          !/\s/.test(beforeClose) &&
          (!afterClose || !/[0-9]/.test(afterClose))
        ) {
          found = close;
          break;
        }
      }
      close++;
    }

    if (found !== -1) {
      const expr = value.slice(i + 1, found);
      pushText(value.slice(cursor, i));
      nodes.push(makeMathNode(expr, false));
      cursor = found + 1;
      i = cursor;
      matched = true;
      continue;
    }

    i++;
  }

  if (!matched) return null;
  pushText(value.slice(cursor));
  return nodes;
}

/**
 * Rehype plugin that converts `$...$` and `$$...$$` math inside parsed raw HTML
 * subtrees (such as MinerU `<table>` cells, `<small>`, `<figcaption>`, `<details>`)
 * into `language-math` HAST elements before `rehype-katex` executes.
 */
function rehypeMathInSanitizedHtml() {
  const visitParent = (parent: Parent) => {
    for (let idx = 0; idx < parent.children.length; idx++) {
      const child = parent.children[idx];
      if (child.type === 'text') {
        const replacement = splitMathFromText((child as Text).value);
        if (replacement) {
          parent.children.splice(idx, 1, ...replacement);
          idx += replacement.length - 1;
        }
      } else if (child.type === 'element') {
        if (
          !SKIP_MATH_SCAN_TAGS.has(child.tagName) &&
          !hasMathOrKatexClass(child)
        ) {
          visitParent(child);
        }
      }
    }
  };

  return (tree: Root) => {
    visitParent(tree);
  };
}

/**
 * Extracts concatenated plain text from any HAST element or text tree.
 */
export function extractHastText(
  node: Element | ElementContent | undefined,
): string {
  if (!node) return '';
  if (node.type === 'text') return node.value;
  if ('children' in node && Array.isArray(node.children)) {
    return node.children.map((child) => extractHastText(child)).join('');
  }
  return '';
}

/**
 * Reverts `remark-math` currency false positives (e.g. `$50 and $100`, `$50-$100`)
 * back to plain text using Pandoc single-dollar boundary rules: currency spans
 * have whitespace before the closing `$` or a digit immediately after it.
 */
function remarkGuardCurrencyMath() {
  const visitMdast = (parent: MdastNode) => {
    if (!Array.isArray(parent.children)) return;
    for (let i = 0; i < parent.children.length; i++) {
      const node = parent.children[i];
      if (node.type === 'inlineMath' && typeof node.value === 'string') {
        const next = parent.children[i + 1];
        const nextStartsWithDigit =
          next?.type === 'text' &&
          typeof next.value === 'string' &&
          /^[0-9]/.test(next.value);
        const endsWithSpace = /\s$/.test(node.value);
        const startsWithDigit = /^[0-9]/.test(node.value);
        if (startsWithDigit && (endsWithSpace || nextStartsWithDigit)) {
          parent.children[i] = { type: 'text', value: `$${node.value}$` };
        }
      } else {
        visitMdast(node);
      }
    }
  };

  return (tree: MdastNode) => {
    visitMdast(tree);
  };
}

export const REMARK_PLUGINS: PluggableList = [
  remarkGfm,
  remarkMath,
  remarkGuardCurrencyMath,
];

export const REHYPE_PLUGINS: PluggableList = [
  rehypeRaw,
  [rehypeSanitize, academicSanitizeSchema],
  rehypeMathInSanitizedHtml,
  [rehypeKatex, { strict: false }],
];
