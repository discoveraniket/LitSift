import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const input = process.argv[2] ? path.resolve(process.argv[2]) : path.join(here, 'sample.pdf');
const output = process.argv[3] ? path.resolve(process.argv[3]) : path.join(here, 'sample.pdfjs.llm.txt');

function cleanPageText(value) {
  return value
    .replace(/[\u00ad\u200b\ufeff]/g, '')
    .replace(/([A-Za-z])\s*[-‐]\s*\n\s*([a-z])/g, '$1-$2')
    .replace(/[\t ]+\n/g, '\n')
    .replace(/\n[\t ]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function pageTextFromContent(content) {
  const lines = [];
  let line = '';
  let previousY;
  for (const item of content.items) {
    if (!('str' in item) || !item.str.trim()) continue;
    const y = item.transform[5];
    if (previousY !== undefined && Math.abs(y - previousY) > 3.5 && line) {
      lines.push(line.trim());
      line = '';
    } else if (line && !line.endsWith(' ') && !item.hasEOL) {
      line += ' ';
    }
    line += item.str;
    if (item.hasEOL) {
      lines.push(line.trim());
      line = '';
    }
    previousY = y;
  }
  if (line.trim()) lines.push(line.trim());
  return cleanPageText(lines.join('\n'));
}

async function main() {
  const data = new Uint8Array(await fs.readFile(input));
  const loadingTask = pdfjs.getDocument({ data, useSystemFonts: true });
  const document = await loadingTask.promise;
  try {
    const pages = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent({ includeMarkedContent: false });
      pages.push(`<!-- page: ${pageNumber} -->\n${pageTextFromContent(content)}`);
      page.cleanup();
    }
    const result = `<!-- parser: pdfjs; pages: ${document.numPages} -->\n\n${pages.join('\n\n')}`;
    await fs.writeFile(output, result, 'utf8');
    console.log(`PDF.js: ${document.numPages} pages -> ${path.basename(output)}`);
  } finally {
    await loadingTask.destroy();
  }
}

main().catch((error) => {
  console.error(`PDF.js extraction failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
