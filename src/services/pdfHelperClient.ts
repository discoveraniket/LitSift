/**
 * Client service for LitSift's local PyMuPDF4LLM extraction helper.
 */

export const HELPER_BASE_URL = 'http://127.0.0.1:8765';
export const HELPER_PROTOCOL_URI = 'litsift://start-helper';

export interface PyMuPdfPage {
  pageNumber: number;
  markdown: string;
}

export interface PyMuPdfParseResult {
  pageCount: number;
  title: string;
  markdown: string;
  pages: PyMuPdfPage[];
}

export class HelperOfflineError extends Error {
  constructor(message = 'PyMuPDF4LLM local helper is offline.') {
    super(message);
    this.name = 'HelperOfflineError';
  }
}

/**
 * Checks if the local helper server is running and ready on loopback.
 */
export async function checkHelperStatus(timeoutMs = 1500): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${HELPER_BASE_URL}/health`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) return false;
    const data = await response.json().catch(() => null);
    return data?.status === 'ready';
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Launches the local helper via the custom litsift:// protocol handler.
 * Uses a hidden iframe to prevent interrupting or unloading the client app.
 */
export function launchHelper(): void {
  try {
    const iframe = document.createElement('iframe');
    iframe.style.display = 'none';
    iframe.src = HELPER_PROTOCOL_URI;
    document.body.appendChild(iframe);
    setTimeout(() => {
      try {
        document.body.removeChild(iframe);
      } catch {}
    }, 2500);
  } catch {
    window.location.href = HELPER_PROTOCOL_URI;
  }
}

/**
 * Stops the local helper server gracefully.
 */
export async function stopHelper(): Promise<boolean> {
  try {
    const response = await fetch(`${HELPER_BASE_URL}/shutdown`, {
      method: 'POST',
      headers: { Accept: 'application/json' },
    });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Sends PDF bytes to the local helper for extraction and general-purpose cleanup.
 */
export async function parsePdfWithHelper(
  pdfBytes: ArrayBuffer,
): Promise<PyMuPdfParseResult> {
  let response: Response;
  try {
    response = await fetch(`${HELPER_BASE_URL}/parse`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/pdf',
      },
      body: pdfBytes,
    });
  } catch (error) {
    throw new HelperOfflineError(
      'Cannot connect to local PDF helper. Please launch the helper and retry.',
    );
  }

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const errorMsg =
      payload?.error || `Helper returned HTTP ${response.status}`;
    throw new Error(errorMsg);
  }

  if (
    !payload ||
    !Array.isArray(payload.pages) ||
    typeof payload.markdown !== 'string'
  ) {
    throw new Error('Helper returned an invalid payload structure.');
  }

  return payload as PyMuPdfParseResult;
}
