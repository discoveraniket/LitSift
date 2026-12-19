/**
 * JATS XML (NISO Z39.96) DOM Parser
 * Converts raw XML into a normalized, structured document representation.
 */

import type { SearchResultPaper } from './openAccessService';
import { cleanPaperText, parseAbstractSections } from '../utils/abstractParser';

export interface ParsedTable {
  caption?: string;
  headers: string[];
  rows: string[][];
}

export interface ParsedPaperSection {
  type:
    | 'title'
    | 'abstract'
    | 'intro'
    | 'methods'
    | 'results'
    | 'discussion'
    | 'conclusion'
    | 'other';
  heading: string;
  paragraphs: string[];
  tables?: ParsedTable[];
}

export interface ParsedPaperDocument {
  id: string;
  title: string;
  authors: string[];
  correspondingAuthors?: string[];
  correspondingAuthorEmails?: Record<string, string>;
  journal?: string;
  year?: number;
  doi?: string;
  pmid?: string;
  pmcid?: string;
  publisherUrl?: string;
  license?: string;
  isOpenAccess: boolean;
  abstract: string;
  abstractSections: Array<{ title?: string; body: string }>;
  bodySections: ParsedPaperSection[];
}

/**
 * Classify a section heading into standard biomedical section types.
 */
function classifySectionType(
  rawHeading: string,
  secTypeAttr?: string | null,
): ParsedPaperSection['type'] {
  const text = (secTypeAttr || rawHeading).toLowerCase();
  if (text.includes('intro') || text.includes('background')) return 'intro';
  if (
    text.includes('method') ||
    text.includes('material') ||
    text.includes('patient') ||
    text.includes('procedure')
  )
    return 'methods';
  if (text.includes('result') || text.includes('finding')) return 'results';
  if (text.includes('discuss')) return 'discussion';
  if (text.includes('conclu')) return 'conclusion';
  return 'other';
}

/**
 * Parses JATS XML or falls back to paper metadata.
 */
export function parseJatsToDocument(
  paper: SearchResultPaper,
  xmlText?: string,
): ParsedPaperDocument {
  const fallbackDoc: ParsedPaperDocument = {
    id: paper.id,
    title: cleanPaperText(paper.title),
    authors: paper.authors.map(cleanPaperText),
    journal: paper.journal ? cleanPaperText(paper.journal) : undefined,
    year: paper.year,
    doi: paper.doi,
    pmid: paper.pmid,
    pmcid: paper.pmcid,
    publisherUrl:
      paper.publisherUrl ||
      (paper.doi ? `https://doi.org/${paper.doi}` : undefined),
    license: paper.license,
    isOpenAccess: paper.isOpenAccess,
    abstract: cleanPaperText(paper.abstract || ''),
    abstractSections: parseAbstractSections(paper.abstract),
    bodySections: [],
  };

  if (!xmlText || typeof window === 'undefined' || !window.DOMParser) {
    return fallbackDoc;
  }

  try {
    const parser = new window.DOMParser();
    const doc = parser.parseFromString(xmlText, 'application/xml');

    // Check for parse error
    if (doc.querySelector('parsererror')) {
      return fallbackDoc;
    }

    // Extract Title if better title in XML
    const xmlTitle = doc.querySelector('article-title')?.textContent;
    if (xmlTitle && xmlTitle.trim().length > 5) {
      fallbackDoc.title = cleanPaperText(xmlTitle);
    }

    // Extract Corresponding Authors and Email from JATS XML
    const correspMap = new Map<string, string>();
    const authorNotes = doc.querySelector('author-notes');
    if (authorNotes) {
      const noteEls = Array.from(authorNotes.querySelectorAll('corresp, fn'));
      for (const el of noteEls) {
        const id = el.getAttribute('id') || '';
        const email = el.querySelector('email')?.textContent?.trim() || '';
        const text = el.textContent || '';
        if (email || text.toLowerCase().includes('corresp')) {
          correspMap.set(id, email || text.trim());
        }
      }
    }

    const contribs = Array.from(doc.querySelectorAll('contrib'));
    const correspondingAuthors: string[] = [];
    const correspondingEmails: Record<string, string> = {};

    for (const contrib of contribs) {
      const contribType = contrib.getAttribute('contrib-type') || '';
      const parentContentType =
        contrib.parentElement?.getAttribute('content-type') || '';
      if (contribType === 'editor' || parentContentType === 'editor') {
        continue;
      }

      const surname =
        contrib.querySelector('surname')?.textContent?.trim() || '';
      const given =
        contrib.querySelector('given-names')?.textContent?.trim() || '';
      const initials =
        contrib.querySelector('given-names')?.getAttribute('initials') || '';
      const stringName =
        contrib.querySelector('string-name')?.textContent?.trim() || '';

      const authorName =
        surname && initials
          ? `${surname} ${initials}`
          : surname && given
            ? `${given} ${surname}`
            : surname || stringName;

      const isCorrespAttr = contrib.getAttribute('corresp') === 'yes';
      const xrefs = Array.from(contrib.querySelectorAll('xref'));
      let correspEmail =
        contrib.querySelector('email')?.textContent?.trim() || '';
      let isCorrespXref = false;

      for (const xref of xrefs) {
        const refType = xref.getAttribute('ref-type') || '';
        const rid = xref.getAttribute('rid') || '';
        if (
          refType === 'corresp' ||
          (refType === 'author-notes' && correspMap.has(rid))
        ) {
          isCorrespXref = true;
          if (!correspEmail && correspMap.get(rid)) {
            const noteVal = correspMap.get(rid);
            if (!noteVal) continue;
            const emailMatch = noteVal.match(/[\w.-]+@[\w.-]+\.\w+/);
            correspEmail = emailMatch ? emailMatch[0] : noteVal;
          }
        }
      }

      if (isCorrespAttr || isCorrespXref) {
        const matched =
          fallbackDoc.authors.find((a) => {
            const lowerA = a.toLowerCase();
            const lowerSur = surname.toLowerCase();
            return (
              lowerSur &&
              (lowerA.includes(lowerSur) ||
                (authorName && lowerA.includes(authorName.toLowerCase())))
            );
          }) || authorName;

        if (matched && !correspondingAuthors.includes(matched)) {
          correspondingAuthors.push(matched);
          if (correspEmail) {
            correspondingEmails[matched] = correspEmail;
          }
        }
      }
    }

    // Fallback: Check if authorNotes mentions any author name
    if (correspondingAuthors.length === 0 && authorNotes) {
      const notesText = authorNotes.textContent || '';
      const email =
        authorNotes.querySelector('email')?.textContent?.trim() || '';
      for (const author of fallbackDoc.authors) {
        const parts = author.split(/\s+/);
        const surname = parts[0] || author;
        if (
          surname.length > 2 &&
          notesText.toLowerCase().includes(surname.toLowerCase())
        ) {
          correspondingAuthors.push(author);
          if (email) correspondingEmails[author] = email;
          break;
        }
      }
    }

    if (correspondingAuthors.length > 0) {
      fallbackDoc.correspondingAuthors = correspondingAuthors;
      fallbackDoc.correspondingAuthorEmails = correspondingEmails;
    }

    // Extract Abstract
    const abstractEl = doc.querySelector('abstract');
    if (abstractEl) {
      const pEls = Array.from(abstractEl.querySelectorAll('p'));
      if (pEls.length > 0) {
        fallbackDoc.abstract = pEls
          .map((p) => cleanPaperText(p.textContent || ''))
          .join('\n\n');
        fallbackDoc.abstractSections = parseAbstractSections(
          fallbackDoc.abstract,
        );
      }
    }

    // Extract Body Sections (exclude back matter like references and acknowledgments)
    const bodyEl = doc.querySelector('body');
    if (!bodyEl) return fallbackDoc;

    const sections: ParsedPaperSection[] = [];
    const secElements = Array.from(bodyEl.querySelectorAll(':scope > sec'));

    for (const sec of secElements) {
      const titleEl = sec.querySelector(':scope > title');
      const heading = titleEl
        ? cleanPaperText(titleEl.textContent || '')
        : 'Untitled Section';
      const secTypeAttr = sec.getAttribute('sec-type');

      // Paragraphs
      const paragraphs = Array.from(
        sec.querySelectorAll(':scope > p, :scope > sec > p'),
      )
        .map((p) => cleanPaperText(p.textContent || ''))
        .filter((p) => p.length > 10);

      // Tables
      const tables: ParsedTable[] = [];
      const tableWraps = Array.from(
        sec.querySelectorAll(':scope > table-wrap, :scope > sec > table-wrap'),
      );
      for (const tw of tableWraps) {
        const caption = cleanPaperText(
          tw.querySelector('caption')?.textContent || '',
        );
        const table = tw.querySelector('table');
        if (table) {
          const headers = Array.from(
            table.querySelectorAll('thead th, thead td, tr:first-child th'),
          )
            .map((th) => cleanPaperText(th.textContent || ''))
            .filter(Boolean);
          const rowElements = Array.from(table.querySelectorAll('tbody tr'));
          const rows = rowElements.map((tr) =>
            Array.from(tr.querySelectorAll('td')).map((td) =>
              cleanPaperText(td.textContent || ''),
            ),
          );
          if (headers.length > 0 && rows.length > 0) {
            tables.push({ caption, headers, rows });
          }
        }
      }

      if (paragraphs.length > 0 || tables.length > 0) {
        sections.push({
          type: classifySectionType(heading, secTypeAttr),
          heading,
          paragraphs,
          tables: tables.length > 0 ? tables : undefined,
        });
      }
    }

    fallbackDoc.bodySections = sections;
    return fallbackDoc;
  } catch (err) {
    console.warn(
      'JATS parsing error, falling back to bibliographic data:',
      err,
    );
    return fallbackDoc;
  }
}
