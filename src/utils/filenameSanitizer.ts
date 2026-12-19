/**
 * Filesystem-Safe Article Filename Sanitizer
 * Converts scientific paper titles into clean, legal, human-readable filenames
 * across Windows, macOS, and Linux filesystems.
 */

import { cleanPaperText } from './abstractParser';

/**
 * Characters prohibited across Windows NTFS, macOS HFS+/APFS, and Linux ext4:
 * < > : " / \ | ? * and ASCII control characters (0-31)
 */
const FORBIDDEN_CHARS_REGEX = /[<>:"/\\|?*]/g;

function removeControlCharacters(value: string): string {
  return Array.from(value)
    .filter((character) => character.charCodeAt(0) >= 32)
    .join('');
}

/**
 * Sanitizes an academic article title into a legal, readable filename base.
 *
 * @param rawTitle - The paper title (may contain HTML markup or entities).
 * @param fallbackId - Fallback identifier if title is missing or empty.
 * @param maxLength - Maximum character length (default 110, well under 255-char limit).
 * @returns A safe filename string (without file extension).
 */
export function sanitizePaperFilename(
  rawTitle?: string,
  fallbackId = 'paper',
  maxLength = 110,
): string {
  if (!rawTitle || !rawTitle.trim()) {
    return sanitizeIdentifier(fallbackId);
  }

  // 1. Strip HTML entities and tags (&lt;i&gt; -> <i> -> removed)
  let cleaned = cleanPaperText(rawTitle);

  // 2. Replace colons with spaced dashes (e.g., "Title: Subtitle" -> "Title - Subtitle")
  cleaned = cleaned.replace(/:\s*/g, ' - ');

  // 3. Replace slashes with dashes (e.g., "W/O" or "and/or" -> "W-O" / "and-or")
  cleaned = cleaned.replace(/[/\\]+/g, '-');

  // 4. Remove all remaining OS-forbidden characters
  cleaned = cleaned.replace(FORBIDDEN_CHARS_REGEX, '');
  cleaned = removeControlCharacters(cleaned);

  // 5. Collapse consecutive spaces and dashes
  cleaned = cleaned.replace(/\s+/g, ' ');
  cleaned = cleaned.replace(/-{2,}/g, '-');
  cleaned = cleaned.replace(/\s*-\s*/g, ' - ');

  // 6. Trim leading/trailing whitespace, periods, and dashes (Windows forbids trailing dots/spaces)
  cleaned = cleaned.trim().replace(/^[.\s-]+|[.\s-]+$/g, '');

  // 7. Enforce length limit safely at a word boundary
  if (cleaned.length > maxLength) {
    const truncated = cleaned.slice(0, maxLength);
    const lastSpace = truncated.lastIndexOf(' ');
    cleaned = (lastSpace > 40 ? truncated.slice(0, lastSpace) : truncated)
      .trim()
      .replace(/^[.\s-]+|[.\s-]+$/g, '');
  }

  // 8. If empty or invalid after stripping, fall back to safe ID
  if (!cleaned || cleaned.length < 3) {
    return sanitizeIdentifier(fallbackId);
  }

  return cleaned;
}

/**
 * Sanitizes a fallback ID (e.g. "PMC10772984" or "10.1016/j.cell.2023.01.001")
 */
function sanitizeIdentifier(id: string): string {
  const safe = id.replace(/[/\\]/g, '_').replace(FORBIDDEN_CHARS_REGEX, '');
  const cleaned = removeControlCharacters(safe).trim();
  return cleaned || `paper_${Date.now()}`;
}
