/**
 * Tri-Format Paper Serializer Service
 * Generates:
 * 1. Human-friendly Markdown (.md) with YAML frontmatter and pipe tables.
 * 2. Machine-readable BioC JSON (.json) with passages and infons.
 * 3. Token-optimized LLM format (.llm.txt) semantic XML envelope.
 */

import type { ParsedPaperDocument, ParsedTable } from './jatsParser';

/**
 * Format a table into GitHub Flavored Markdown pipe table syntax.
 */
function formatMarkdownTable(table: ParsedTable): string {
  const lines: string[] = [];
  if (table.caption) {
    lines.push(`*Table: ${table.caption}*`, '');
  }

  const colCount = Math.max(
    table.headers.length,
    ...table.rows.map((r) => r.length),
  );
  const padCols = (row: string[]) => {
    const padded = [...row];
    while (padded.length < colCount) padded.push('');
    return padded.map((c) => c.replace(/\|/g, '\\|'));
  };

  const headers = padCols(
    table.headers.length > 0 ? table.headers : Array(colCount).fill('Col'),
  );
  lines.push(`| ${headers.join(' | ')} |`);
  lines.push(`| ${Array(colCount).fill('---').join(' | ')} |`);

  for (const row of table.rows) {
    lines.push(`| ${padCols(row).join(' | ')} |`);
  }

  return lines.join('\n');
}

/**
 * 1. Generate Human-Friendly Markdown (.md)
 */
export function generateHumanMarkdown(doc: ParsedPaperDocument): string {
  const lines: string[] = [];

  // YAML Frontmatter
  lines.push('---');
  lines.push(`id: "${doc.id}"`);
  lines.push(`title: ${JSON.stringify(doc.title)}`);
  lines.push(`authors: ${JSON.stringify(doc.authors)}`);
  if (doc.journal) lines.push(`journal: ${JSON.stringify(doc.journal)}`);
  if (doc.year) lines.push(`year: ${doc.year}`);
  if (doc.doi) lines.push(`doi: "${doc.doi}"`);
  if (doc.pmid) lines.push(`pmid: "${doc.pmid}"`);
  if (doc.pmcid) lines.push(`pmcid: "${doc.pmcid}"`);
  if (doc.publisherUrl)
    lines.push(`publisherUrl: ${JSON.stringify(doc.publisherUrl)}`);
  lines.push(`isOpenAccess: ${doc.isOpenAccess}`);
  if (doc.correspondingAuthors && doc.correspondingAuthors.length > 0) {
    lines.push(
      `correspondingAuthors: ${JSON.stringify(doc.correspondingAuthors)}`,
    );
  }
  if (
    doc.correspondingAuthorEmails &&
    Object.keys(doc.correspondingAuthorEmails).length > 0
  ) {
    lines.push(
      `correspondingAuthorEmails: ${JSON.stringify(doc.correspondingAuthorEmails)}`,
    );
  }
  lines.push('---\n');

  // Abstract Section
  if (doc.abstractSections && doc.abstractSections.length > 0) {
    lines.push('## Abstract\n');
    for (const sec of doc.abstractSections) {
      if (sec.title) lines.push(`### ${sec.title}`);
      lines.push(`${sec.body}\n`);
    }
  } else if (doc.abstract) {
    lines.push('## Abstract\n', `${doc.abstract}\n`);
  }

  // Full-Text Body Sections
  if (doc.bodySections && doc.bodySections.length > 0) {
    for (const sec of doc.bodySections) {
      lines.push(`## ${sec.heading}\n`);
      for (const p of sec.paragraphs) {
        lines.push(`${p}\n`);
      }
      if (sec.tables && sec.tables.length > 0) {
        for (const tbl of sec.tables) {
          lines.push(formatMarkdownTable(tbl), '');
        }
      }
    }
  }

  return lines.join('\n');
}

/**
 * 2. Generate Machine-Readable BioC JSON (.json)
 */
export function generateBioCJson(doc: ParsedPaperDocument): string {
  const passages: Array<{
    offset: number;
    infons: Record<string, string>;
    text: string;
  }> = [];

  let offset = 0;

  // Title passage
  passages.push({
    offset,
    infons: { type: 'title' },
    text: doc.title,
  });
  offset += doc.title.length + 1;

  // Abstract passages
  if (doc.abstractSections && doc.abstractSections.length > 0) {
    for (const sec of doc.abstractSections) {
      passages.push({
        offset,
        infons: {
          type: 'abstract',
          section: sec.title || 'Abstract',
        },
        text: sec.body,
      });
      offset += sec.body.length + 1;
    }
  } else if (doc.abstract) {
    passages.push({
      offset,
      infons: { type: 'abstract' },
      text: doc.abstract,
    });
    offset += doc.abstract.length + 1;
  }

  // Body section passages
  for (const sec of doc.bodySections) {
    for (const p of sec.paragraphs) {
      passages.push({
        offset,
        infons: {
          type: sec.type,
          section: sec.heading,
        },
        text: p,
      });
      offset += p.length + 1;
    }
  }

  const bioCDoc = {
    source: 'Europe PMC / LitSift',
    date: new Date().toISOString().split('T')[0],
    key: 'litsift.bioc',
    documents: [
      {
        id: doc.id,
        infons: {
          title: doc.title,
          authors: doc.authors.join(', '),
          correspondingAuthors: doc.correspondingAuthors?.join(', ') || '',
          correspondingAuthorEmails: JSON.stringify(
            doc.correspondingAuthorEmails || {},
          ),
          journal: doc.journal || '',
          year: doc.year ? String(doc.year) : '',
          doi: doc.doi || '',
          pmid: doc.pmid || '',
          pmcid: doc.pmcid || '',
          license: doc.license || '',
          isOpenAccess: String(doc.isOpenAccess),
        },
        passages,
      },
    ],
  };

  return JSON.stringify(bioCDoc, null, 2);
}

/**
 * 3. Generate Token-Optimized LLM Prompt Format (.llm.txt)
 */
export function generateLlmPromptFormat(doc: ParsedPaperDocument): string {
  const lines: string[] = [];

  // Envelope header with key metadata attributes
  const attrs: string[] = [`id="${doc.id}"`];
  if (doc.doi) attrs.push(`doi="${doc.doi}"`);
  if (doc.pmid) attrs.push(`pmid="${doc.pmid}"`);
  if (doc.pmcid) attrs.push(`pmcid="${doc.pmcid}"`);
  if (doc.year) attrs.push(`year="${doc.year}"`);
  if (doc.journal) attrs.push(`journal="${escapeAttr(doc.journal)}"`);

  lines.push(`<paper ${attrs.join(' ')}>`);
  lines.push(`<title>${escapeXml(doc.title)}</title>`);
  if (doc.authors.length > 0) {
    lines.push(`<authors>${escapeXml(doc.authors.join(', '))}</authors>`);
  }
  if (doc.correspondingAuthors && doc.correspondingAuthors.length > 0) {
    for (const ca of doc.correspondingAuthors) {
      const email = doc.correspondingAuthorEmails?.[ca];
      lines.push(
        `  <corresponding_author${email ? ` email="${escapeAttr(email)}"` : ''}>${escapeXml(ca)}</corresponding_author>`,
      );
    }
  }

  // Abstract
  lines.push('<abstract>');
  if (doc.abstractSections && doc.abstractSections.length > 0) {
    for (const sec of doc.abstractSections) {
      if (sec.title) {
        lines.push(`  <section name="${escapeAttr(sec.title)}">`);
        lines.push(`    ${escapeXml(sec.body)}`);
        lines.push('  </section>');
      } else {
        lines.push(`  ${escapeXml(sec.body)}`);
      }
    }
  } else if (doc.abstract) {
    lines.push(`  ${escapeXml(doc.abstract)}`);
  }
  lines.push('</abstract>');

  // Full Text Sections
  if (doc.bodySections && doc.bodySections.length > 0) {
    lines.push('<body_sections>');
    for (const sec of doc.bodySections) {
      lines.push(
        `  <section name="${escapeAttr(sec.heading)}" type="${sec.type}">`,
      );
      for (const p of sec.paragraphs) {
        lines.push(`    <p>${escapeXml(p)}</p>`);
      }
      if (sec.tables && sec.tables.length > 0) {
        for (const tbl of sec.tables) {
          lines.push('    <table>');
          if (tbl.caption)
            lines.push(`      <caption>${escapeXml(tbl.caption)}</caption>`);
          lines.push(
            `      ${formatMarkdownTable(tbl).split('\n').join('\n      ')}`,
          );
          lines.push('    </table>');
        }
      }
      lines.push('  </section>');
    }
    lines.push('</body_sections>');
  }

  lines.push('</paper>');
  return lines.join('\n');
}

function escapeXml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(str: string): string {
  return escapeXml(str).replace(/"/g, '&quot;');
}
