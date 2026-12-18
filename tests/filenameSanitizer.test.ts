import { describe, expect, it } from 'vitest';
import { sanitizePaperFilename } from '../src/utils/filenameSanitizer';

describe('sanitizePaperFilename', () => {
  it('removes filesystem-forbidden characters and normalizes separators', () => {
    expect(
      sanitizePaperFilename('A study: phase I/II <results>', 'paper'),
    ).toBe('A study - phase I - II');
  });

  it('uses the fallback identifier for an empty title', () => {
    expect(sanitizePaperFilename('   ', 'PMC12345')).toBe('PMC12345');
  });

  it('truncates long titles at a readable boundary', () => {
    const result = sanitizePaperFilename('A '.repeat(100), 'paper', 40);
    expect(result.length).toBeLessThanOrEqual(40);
    expect(result).not.toMatch(/[.\s-]$/);
  });
});
