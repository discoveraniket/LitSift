import {
  parsePaperMarkdown,
  getPaperFileBase,
} from '../utils/paperReaderUtils';
import { normalizeScientificTextForLlm } from '../utils/latexNormalization';
import type { ManifestPaperEntry } from './fileSystemService';
import type { PyMuPdfPage } from './pdfHelperClient';

export interface PdfLlmContextParagraph {
  text: string;
  pageNumber: number;
}

export interface PdfLlmContextSection {
  title: string;
  paragraphs: PdfLlmContextParagraph[];
}

const EXCLUDED_SECTIONS =
  /^(?:references|bibliography|literature cited|works cited|acknowledgements?|acknowledgments?)\b/i;

function unnumberHeading(title: string): string {
  return title.replace(/^\s*(?:\d+(?:\.\d+)*|[IVXLCDM]+)[.)]?\s+/i, '').trim();
}

function stripMarkdownEmphasis(value: string): string {
  return value
    .replace(/\*\*|__/g, '')
    .replace(/(^|[\s(])[*_]/g, '$1')
    .replace(/[*_](?=$|[\s).,;:!?])/g, '')
    .trim();
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeAttr(value: string): string {
  return escapeXml(value).replace(/"/g, '&quot;');
}

function getAbstract(markdown: string): string {
  const lines = markdown.split('\n');
  const headingIndex = lines.findIndex((line) =>
    /^#{1,6}\s+abstract\s*$/i.test(line.trim()),
  );
  if (headingIndex < 0) return '';
  let endIndex = lines.length;
  for (let i = headingIndex + 1; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i])) {
      endIndex = i;
      break;
    }
  }
  return lines
    .slice(headingIndex + 1, endIndex)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function classifySection(title: string): string {
  const lower = title.toLocaleLowerCase();
  if (/intro|background/.test(lower)) return 'intro';
  if (/method|material|patient|procedure/.test(lower)) return 'methods';
  if (/result|finding/.test(lower)) return 'results';
  if (/discuss/.test(lower)) return 'discussion';
  if (/conclu/.test(lower)) return 'conclusion';
  return 'other';
}

/** Convert PyMuPDF4LLM page chunks into semantic sections. */
export function sectionsFromPyMuPdfPages(
  pages: PyMuPdfPage[],
  documentTitle?: string,
): PdfLlmContextSection[] {
  const sections: PdfLlmContextSection[] = [];
  let current: PdfLlmContextSection = {
    title: 'Introduction / Preamble',
    paragraphs: [],
  };

  const pushCurrent = () => {
    if (!current.paragraphs.length) return;
    const cleanTitle = stripMarkdownEmphasis(current.title);
    if (
      documentTitle &&
      cleanTitle.length >= 18 &&
      documentTitle.toLowerCase().includes(cleanTitle.toLowerCase())
    ) {
      sections.push({
        title: 'Front Matter / Authors',
        paragraphs: current.paragraphs,
      });
      return;
    }
    sections.push(current);
  };

  for (const page of pages) {
    let paragraphLines: string[] = [];
    const flushParagraph = () => {
      const text = paragraphLines.join('\n').trim();
      if (text) {
        current.paragraphs.push({ text, pageNumber: page.pageNumber });
      }
      paragraphLines = [];
    };

    for (const line of page.markdown.split(/\r?\n/)) {
      const headingMatch = line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
      if (headingMatch) {
        flushParagraph();
        pushCurrent();
        current = {
          title: stripMarkdownEmphasis(headingMatch[2]),
          paragraphs: [],
        };
      } else if (!line.trim()) {
        flushParagraph();
      } else {
        paragraphLines.push(line.trimEnd());
      }
    }
    flushParagraph();
  }

  pushCurrent();
  return sections;
}

/** Serialize page sections using the canonical LitSift XML envelope. */
export function generatePdfLlmContextFromSections(
  sections: PdfLlmContextSection[],
  markdown: string,
  paper: ManifestPaperEntry,
  fingerprint: string,
  extractedTitle?: string,
): string {
  const parsed = parsePaperMarkdown(markdown);
  const metadata = parsed.metadata;
  const attrs = [`id="${escapeAttr(paper.id)}"`, 'source="local-pdf"'];
  const doi = metadata.doi || paper.doi;
  if (doi) attrs.push(`doi="${escapeAttr(doi)}"`);
  if (metadata.pmid) attrs.push(`pmid="${escapeAttr(metadata.pmid)}"`);
  if (metadata.pmcid) attrs.push(`pmcid="${escapeAttr(metadata.pmcid)}"`);

  const lines = [
    `<!-- litsift-context-fingerprint: ${fingerprint} -->`,
    `<paper ${attrs.join(' ')}>`,
    `  <title>${escapeXml(metadata.title || extractedTitle || paper.title || getPaperFileBase(paper.pdfPath))}</title>`,
  ];
  if (metadata.authors?.length)
    lines.push(
      `  <authors>${escapeXml(metadata.authors.join(', '))}</authors>`,
    );
  if (metadata.journal)
    lines.push(`  <journal>${escapeXml(metadata.journal)}</journal>`);
  if (metadata.year) lines.push(`  <year>${metadata.year}</year>`);
  const abstract = getAbstract(parsed.bodyMarkdown);
  if (abstract)
    lines.push(
      `  <abstract>${escapeXml(normalizeScientificTextForLlm(abstract))}</abstract>`,
    );

  lines.push('  <body_sections>');
  for (const section of sections) {
    const cleanTitle = unnumberHeading(section.title);
    if (EXCLUDED_SECTIONS.test(cleanTitle) || /^abstract\b/i.test(cleanTitle))
      continue;
    if (
      metadata.title &&
      cleanTitle.toLocaleLowerCase() ===
        metadata.title.trim().toLocaleLowerCase()
    )
      continue;
    lines.push(
      `    <section name="${escapeAttr(cleanTitle)}" type="${classifySection(cleanTitle)}">`,
    );
    for (const paragraph of section.paragraphs) {
      lines.push(
        `      <p page="${paragraph.pageNumber}">${escapeXml(normalizeScientificTextForLlm(paragraph.text))}</p>`,
      );
    }
    lines.push('    </section>');
  }
  lines.push('  </body_sections>', '</paper>');
  return lines.join('\n');
}

/** Main entry point for generating canonical LLM context from PyMuPDF page chunks. */
export function generateLocalPdfLlmContext(
  pages: PyMuPdfPage[],
  markdown: string,
  paper: ManifestPaperEntry,
  fingerprint: string,
  extractedTitle?: string,
): string {
  const sections = sectionsFromPyMuPdfPages(
    pages,
    extractedTitle || paper.title,
  );
  return generatePdfLlmContextFromSections(
    sections,
    markdown,
    paper,
    fingerprint,
    extractedTitle,
  );
}
