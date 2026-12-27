import { describe, expect, it } from 'vitest';
import {
  buildForkNaming,
  computeNextEditIndex,
  extractForkOriginBase,
  extractRelativeAssetLinks,
  rewriteRelativeAssetLinks,
  transformMarkdownForFork,
} from '../src/utils/markdownForkUtils';

describe('markdownForkUtils', () => {
  it('extractForkOriginBase strips trailing _edit_<n> suffixes only', () => {
    expect(extractForkOriginBase('paper')).toBe('paper');
    expect(extractForkOriginBase('paper_edit_1')).toBe('paper');
    expect(extractForkOriginBase('paper_edit_12')).toBe('paper');
    expect(extractForkOriginBase('paper_edit_notes')).toBe('paper_edit_notes');
  });

  it('computeNextEditIndex starts at 1 and skips gaps safely', () => {
    expect(computeNextEditIndex('paper', [])).toBe(1);
    expect(
      computeNextEditIndex('paper', [
        'paper.md',
        'paper_edit_1.md',
        'paper_edit_3.md',
        'other_edit_9.md',
      ]),
    ).toBe(4);
    expect(computeNextEditIndex('Paper', ['paper_edit_2'])).toBe(3);
  });

  it('buildForkNaming returns consistent fileBase, fileName, and assetsDirName', () => {
    expect(buildForkNaming('study', 2)).toEqual({
      fileBase: 'study_edit_2',
      fileName: 'study_edit_2.md',
      assetsDirName: 'study_edit_2_assets',
    });
  });

  it('extractRelativeAssetLinks keeps local image targets and ignores external URLs', () => {
    const md = [
      '![fig1](.litsift/assets/paper/fig1.png)',
      '![fig2](./images\\fig2.jpg?v=1)',
      '![ext](https://example.com/pic.png)',
      '![data](data:image/png;base64,abc)',
      '![blob](blob:http://localhost/123)',
      '<img src="local/fig3.svg#top" alt="fig3" />',
      '<img src="https://cdn.example.com/fig4.png" />',
      '![dup](.litsift/assets/paper/fig1.png)',
    ].join('\n');

    expect(extractRelativeAssetLinks(md)).toEqual([
      '.litsift/assets/paper/fig1.png',
      'images/fig2.jpg',
      'local/fig3.svg',
    ]);
  });

  it('rewriteRelativeAssetLinks rewrites only matched image targets', () => {
    const md =
      'See .litsift/assets/paper/fig1.png in text.\n![Fig 1](.litsift/assets/paper/fig1.png)\n<img src="./fig2.png" alt="2" />\n![Keep](https://example.com/a.png)';
    const out = rewriteRelativeAssetLinks(md, {
      '.litsift/assets/paper/fig1.png': './paper_edit_1_assets/fig1.png',
      'fig2.png': './paper_edit_1_assets/fig2.png',
    });

    expect(out).toContain('See .litsift/assets/paper/fig1.png in text.');
    expect(out).toContain('![Fig 1](./paper_edit_1_assets/fig1.png)');
    expect(out).toContain(
      '<img src="./paper_edit_1_assets/fig2.png" alt="2" />',
    );
    expect(out).toContain('![Keep](https://example.com/a.png)');
  });

  it('transformMarkdownForFork decouples identity while preserving unrelated fields', () => {
    const raw = [
      '---',
      'id: p_orig',
      'title: "Awesome Paper"',
      'doi: 10.1234/abc',
      'pmid: 123456',
      'pmcid: PMC789',
      'authors: ["Alice", "Bob"]',
      'year: 2025',
      '---',
      '# Awesome Paper',
      '![fig](.litsift/assets/p_orig/fig1.png)',
    ].join('\n');

    const result = transformMarkdownForFork(raw, {
      forkId: 'p_orig_edit_1',
      editIndex: 1,
      originBase: 'p_orig',
      originId: 'p_orig',
      linkMap: {
        '.litsift/assets/p_orig/fig1.png': './p_orig_edit_1_assets/fig1.png',
      },
    });

    expect(result).toContain('id: p_orig_edit_1');
    expect(result).toContain('derivedFrom: p_orig');
    expect(result).toContain('isUserEditedFork: true');
    expect(result).toContain('sourceDoi: 10.1234/abc');
    expect(result).toContain('sourcePmid: 123456');
    expect(result).toContain('sourcePmcid: PMC789');
    expect(result).not.toMatch(/^doi:/m);
    expect(result).not.toMatch(/^pmid:/m);
    expect(result).not.toMatch(/^pmcid:/m);
    expect(result).toContain('title: "Awesome Paper (Edit 1)"');
    expect(result).toContain('authors: ["Alice", "Bob"]');
    expect(result).toContain('year: 2025');
    expect(result).toContain('![fig](./p_orig_edit_1_assets/fig1.png)');
  });

  it('transformMarkdownForFork creates frontmatter when original has none', () => {
    const result = transformMarkdownForFork('# Plain Note\n\nBody text.', {
      forkId: 'note_edit_1',
      editIndex: 1,
      originBase: 'note',
    });

    expect(result).toMatch(/^---\n/);
    expect(result).toContain('id: note_edit_1');
    expect(result).toContain('derivedFrom: note');
    expect(result).toContain('isUserEditedFork: true');
    expect(result).toContain('# Plain Note');
  });
});
