/**
 * Rate Limit and Retry-After Utilities
 * Extracts delay times from HTTP headers, error response payloads, or error message strings
 * with smart exponential backoff fallbacks.
 */

export interface RateLimitInfo {
  isRateLimit: boolean;
  retryAfterMs?: number;
  message?: string;
}

export interface RateLimitOptions {
  /**
   * Minimum cooldown wait in milliseconds.
   * Defaults to 60000ms (60s) when dealing with per-minute rate limits (e.g. TPM / RPM)
   * to guarantee the rolling 60s quota bucket fully resets.
   */
  minCooldownMs?: number;
}

/**
 * Parses retry delay from a 429 response header, body JSON, or error text.
 * Handles:
 * - Standard HTTP header 'Retry-After' (seconds or HTTP date)
 * - Gemini API error string: "Please retry after 21s", "retry in 21.5s", "RESOURCE_EXHAUSTED", "quota exceeded"
 * - Enforces minimum 60-second cooldown window for per-minute token/request quotas when configured.
 */
export function parseRateLimitDelay(
  errorOrResponse: unknown,
  fallbackAttempt = 0,
  options?: RateLimitOptions,
): RateLimitInfo {
  let isRateLimit = false;
  let retryAfterSeconds: number | undefined;
  let rawMessage = '';

  if (errorOrResponse instanceof Response) {
    if (errorOrResponse.status === 429) {
      isRateLimit = true;
      const headerVal = errorOrResponse.headers.get('retry-after');
      if (headerVal) {
        const sec = Number.parseFloat(headerVal);
        if (!Number.isNaN(sec) && sec > 0) {
          retryAfterSeconds = sec;
        } else {
          const dateMs = Date.parse(headerVal);
          if (!Number.isNaN(dateMs)) {
            retryAfterSeconds = Math.max(
              1,
              Math.round((dateMs - Date.now()) / 1000),
            );
          }
        }
      }
    }
  } else if (
    errorOrResponse instanceof Error ||
    typeof errorOrResponse === 'string'
  ) {
    rawMessage =
      errorOrResponse instanceof Error
        ? errorOrResponse.message
        : errorOrResponse;
    const lower = rawMessage.toLowerCase();
    if (
      lower.includes('429') ||
      lower.includes('resource_exhausted') ||
      lower.includes('rate limit') ||
      lower.includes('quota exceeded') ||
      lower.includes('too many requests')
    ) {
      isRateLimit = true;
    }

    // Look for explicit duration in error message
    // e.g. "retry after 21.3s", "retry after 21s", "retry in 54.88236044s", "wait 15s"
    const match = rawMessage.match(
      /(?:retry|wait)(?:\s+after|\s+in)?\s+([0-9]+(?:\.[0-9]+)?)\s*(?:s|sec|seconds?)/i,
    );
    if (match?.[1]) {
      const parsed = Number.parseFloat(match[1]);
      if (!Number.isNaN(parsed) && parsed > 0) {
        // Add 1.5s margin to ensure quota counter has ticked over on server
        retryAfterSeconds = parsed + 1.5;
      }
    }
  }

  if (!isRateLimit) {
    return { isRateLimit: false };
  }

  // Check if error is related to per-minute quota (TPM or RPM)
  const isPerMinuteQuota =
    rawMessage.toLowerCase().includes('per minute') ||
    rawMessage.toLowerCase().includes('quota') ||
    rawMessage.toLowerCase().includes('limit');

  // Enforce minCooldownMs (defaulting to 60s if per-minute quota or explicitly requested)
  const minCooldownSec =
    options?.minCooldownMs !== undefined
      ? options.minCooldownMs / 1000
      : isPerMinuteQuota
        ? 60
        : 5;

  let effectiveSeconds: number;
  if (retryAfterSeconds !== undefined) {
    // If server asked for a duration, take at least minCooldownSec if it's a per-minute quota
    // (so the full rolling 60s window resets), or server delay + margin if larger
    effectiveSeconds = Math.max(retryAfterSeconds, minCooldownSec);
  } else {
    // Fallback exponential backoff: floor at minCooldownSec
    effectiveSeconds = Math.max(
      minCooldownSec,
      10 * 2 ** fallbackAttempt,
    );
  }

  return {
    isRateLimit: true,
    retryAfterMs: Math.round(effectiveSeconds * 1000),
    message: rawMessage,
  };
}

/**
 * Asynchronously pauses for the specified duration, respecting an AbortSignal.
 */
export async function sleepWithSignal(
  ms: number,
  signal?: AbortSignal,
): Promise<void> {
  if (signal?.aborted) return;
  return new Promise((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | null = null;

    const onAbort = () => {
      if (timer) clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      reject(new Error('Operation aborted during rate-limit backoff'));
    };

    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }

    timer = setTimeout(() => {
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
  });
}
