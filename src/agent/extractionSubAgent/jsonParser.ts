import type { ParsedExtractionPayload } from './types';

function normalizeStringRecord(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw as Record<string, unknown>)
      .filter(([, v]) => v !== null && v !== undefined)
      .map(([k, v]) => [k, String(v).trim()]),
  );
}

/**
 * Last-resort repair for malformed JSON emitted by local/quantized models:
 * escapes invalid backslash escapes inside strings, escapes literal newlines
 * inside strings, and removes trailing commas before '}' or ']'.
 */
export function repairMalformedJson(raw: string): string {
  let out = '';
  let inString = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (!inString) {
      if (ch === '"') inString = true;
      out += ch;
      continue;
    }
    if (ch === '\\') {
      const next = raw[i + 1];
      if (next === undefined) {
        out += '\\\\';
        continue;
      }
      const isSimpleEscape =
        next === '"' ||
        next === '\\' ||
        next === '/' ||
        next === 'b' ||
        next === 'f' ||
        next === 'n' ||
        next === 'r' ||
        next === 't';
      const isValidUnicode =
        next === 'u' && /^[0-9a-fA-F]{4}$/.test(raw.slice(i + 2, i + 6));
      if (isSimpleEscape || isValidUnicode) {
        out += ch + next;
        i++;
      } else {
        out += '\\\\';
      }
      continue;
    }
    if (ch === '"') {
      inString = false;
    } else if (ch === '\n' || ch === '\r') {
      out += ch === '\n' ? '\\n' : '\\r';
      continue;
    }
    out += ch;
  }
  return out.replace(/,(\s*[}\]])/g, '$1');
}

function parseJsonWithRepairFallback(snippet: string): unknown {
  try {
    return JSON.parse(snippet);
  } catch {
    return JSON.parse(repairMalformedJson(snippet));
  }
}

/**
 * Parses either a wrapper object `{ _paperMeta, _paperMetaEvidence, rows: [...] }`
 * or a legacy bare JSON array `[...]`, falling back to defensive JSON repair on syntax errors.
 */
export function parseExtractionPayload(raw: string): ParsedExtractionPayload {
  let cleaned = raw.trim();

  // Strip ```json ... ``` or ``` ... ``` fences
  const fenceMatch = cleaned.match(/^```(?:json)?\s*([\s\S]*?)(?:```|$)/);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }

  const objStart = cleaned.indexOf('{');
  const arrStart = cleaned.indexOf('[');

  // Wrapper object form: `{ "rows": [...] }` or `{ "_paperMeta": ..., "rows": [...] }`
  if (objStart !== -1 && (arrStart === -1 || objStart < arrStart)) {
    const objEnd = cleaned.lastIndexOf('}');
    if (objEnd > objStart) {
      const parsedObj = parseJsonWithRepairFallback(
        cleaned.slice(objStart, objEnd + 1),
      );
      if (
        parsedObj &&
        typeof parsedObj === 'object' &&
        !Array.isArray(parsedObj)
      ) {
        const rec = parsedObj as Record<string, unknown>;
        return {
          rows: Array.isArray(rec.rows) ? rec.rows : parsedObj,
          paperMeta: normalizeStringRecord(rec._paperMeta),
          paperMetaEvidence: normalizeStringRecord(rec._paperMetaEvidence),
        };
      }
      return { rows: parsedObj, paperMeta: {}, paperMetaEvidence: {} };
    }
  }

  // Bare array form: `[ ... ]`
  if (arrStart !== -1) {
    const arrEnd = cleaned.lastIndexOf(']');
    if (arrEnd > arrStart) {
      cleaned = cleaned.slice(arrStart, arrEnd + 1);
    }
  }

  return {
    rows: parseJsonWithRepairFallback(cleaned),
    paperMeta: {},
    paperMetaEvidence: {},
  };
}
