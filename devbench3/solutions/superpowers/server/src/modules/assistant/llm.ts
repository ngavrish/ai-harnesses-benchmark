import type { App } from '../../app.js';
import { ApiError } from '../../errors.js';

/** Pauses between attempts (3 attempts total, sum ≤ 2 s — ASSISTANT.md §1). */
export const LLM_RETRY_PAUSES = [400, 1000];
const TIMEOUT_MS = 60000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function retryable(status: number): boolean {
  return status === 429 || status >= 500;
}

/**
 * POST {LLM_BASE_URL}/v1/messages with `body` (model is filled from LLM_MODEL when absent). Retries network errors,
 * 429, 5xx and 529 (up to 3 attempts, total pause ≤ 2 s). Throws ApiError('ASSISTANT_UNAVAILABLE') on failure.
 */
export async function callLlm(app: App, body: object): Promise<any> {
  const env = app.config.env;
  const base = (env.LLM_BASE_URL ?? '').replace(/\/+$/, '');
  if (!base) throw new ApiError('ASSISTANT_UNAVAILABLE', 'LLM is not configured');
  const payload = { model: env.LLM_MODEL ?? 'claude-sonnet-4-5', ...body } as Record<string, unknown>;
  delete payload.stream;
  for (let attempt = 0; attempt <= LLM_RETRY_PAUSES.length; attempt++) {
    if (attempt > 0) await sleep(LLM_RETRY_PAUSES[attempt - 1]);
    try {
      const res = await fetch(`${base}/v1/messages`, {
        method: 'POST',
        headers: {
          'x-api-key': env.LLM_API_KEY ?? '',
          'anthropic-version': '2023-06-01',
          'content-type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const text = await res.text();
      if (res.ok) {
        try {
          const j = JSON.parse(text);
          if (j && typeof j === 'object' && Array.isArray(j.content)) return j;
        } catch {}
        continue; // malformed answer — treat as transient
      }
      if (!retryable(res.status)) break;
    } catch {
      // network error / timeout — retry
    }
  }
  throw new ApiError('ASSISTANT_UNAVAILABLE', 'assistant is unavailable');
}
