/**
 * Normalizes common inline LaTeX commands emitted by MinerU / OCR pipelines
 * into clean Unicode inside LLM/extraction text only (preserving human .md KaTeX).
 */

const LATEX_SYMBOL_REPLACEMENTS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\\%/g, '%'],
  [/\\&/g, '&'],
  [/\\_/g, '_'],
  [/\\#/g, '#'],
  [/\s*\^\s*\{\s*\\circ\s*\}/g, '°'],
  [/\s*\^\s*\\circ\b/g, '°'],
  [/\\degree\b/g, '°'],
  [/\\times\b/g, '×'],
  [/\\cdot\b/g, '·'],
  [/\\sim\b/g, '~'],
  [/\\approx\b/g, '≈'],
  [/\\pm\b/g, '±'],
  [/\\leq?\b/g, '≤'],
  [/\\geq?\b/g, '≥'],
  [/\\neq\b/g, '≠'],
  [/\\mu\b/g, 'μ'],
  [/\\alpha\b/g, 'α'],
  [/\\beta\b/g, 'β'],
  [/\\gamma\b/g, 'γ'],
  [/\\delta\b/g, 'δ'],
  [/\\lambda\b/g, 'λ'],
  [/\\Omega\b/g, 'Ω'],
];

const TEXT_MACRO_REGEX =
  /\\(?:text|mathrm|mathbf|textit|textrm|operatorname)\s*\{([^{}]*)\}/g;
const SIMPLE_INLINE_MATH_REGEX = /\$([^\s$][^$\n]{0,80}?[^\s$]|[^\s$])\$/g;

function replaceCommonLatexSymbols(input: string): string {
  let out = input;
  for (const [pattern, replacement] of LATEX_SYMBOL_REPLACEMENTS) {
    out = out.replace(pattern, replacement);
  }
  // Unwrap simple single-level text macros up to 2 passes for nested cases like \text{ \mu g}
  for (let i = 0; i < 2; i++) {
    const next = out.replace(TEXT_MACRO_REGEX, '$1');
    if (next === out) break;
    out = next;
  }
  return out;
}

/**
 * Converts common inline scientific LaTeX sequences (`\times`, `\sim`, `^{\circ}`, `\mu`, `\%`, etc.)
 * into clean Unicode characters and unwraps simple inline `$...$` delimiters when no complex
 * LaTeX macros remain.
 */
export function normalizeScientificTextForLlm(text: string): string {
  if (!text || (!text.includes('\\') && !text.includes('$'))) {
    return text;
  }

  // First handle inline $...$ spans that contain actual LaTeX markers (\, ^, _)
  let out = text.replace(
    SIMPLE_INLINE_MATH_REGEX,
    (fullMatch, inner: string) => {
      if (!/[\\^_]/.test(inner)) {
        return fullMatch;
      }
      const normalized = replaceCommonLatexSymbols(inner)
        .replace(/\{\s*\}/g, '')
        .replace(/\s+/g, ' ')
        .trim();

      // Only drop outer $...$ if no unresolved LaTeX commands or braces remain
      if (!/[\\{}]/.test(normalized)) {
        return normalized
          .replace(/~\s+(\d)/g, '~$1')
          .replace(/°\s+([CFK])\b/g, '°$1');
      }
      return fullMatch;
    },
  );

  // Also normalize any standalone backslash symbols outside $...$ delimiters
  out = replaceCommonLatexSymbols(out);
  return out;
}
