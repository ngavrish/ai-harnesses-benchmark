/**
 * Minimal Anthropic Messages API client (ASSISTANT.md §1, LEGAL.md §2.5).
 * Never streams; retries network errors / 429 / 5xx / unparsable bodies (≤3 attempts, 200 ms then 600 ms pause).
 */
import { env } from '../app.js';
import { ApiError } from './errors.js';
import type { Obj } from './validate.js';

export interface LlmBlock {
  type: string;
  text?: string;
  id?: string;
  name?: string;
  input?: unknown;
  [k: string]: unknown;
}

export interface LlmMessage {
  role: 'user' | 'assistant';
  content: string | Obj[];
}

export interface LlmTool {
  name: string;
  description: string;
  input_schema: Obj;
}

export interface LlmRequest {
  system: string;
  messages: LlmMessage[];
  tools?: LlmTool[];
  maxTokens?: number;
}

export interface LlmResponse {
  content: LlmBlock[];
  stop_reason: string | null;
  [k: string]: unknown;
}

const BACKOFF_MS = [200, 600];
const ATTEMPT_TIMEOUT_MS = 30000;

/** concatenation of all text blocks */
export function textOf(content: LlmBlock[]): string {
  return content
    .filter((b) => b.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text as string)
    .join('');
}

function unavailable(msg: string): ApiError {
  return new ApiError('ASSISTANT_UNAVAILABLE', msg);
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

type Attempt = { ok: true; resp: LlmResponse } | { ok: false; retry: boolean; msg: string };

async function attempt(url: string, headers: Record<string, string>, body: string): Promise<Attempt> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), ATTEMPT_TIMEOUT_MS);
  try {
    const res = await fetch(url, { method: 'POST', headers, body, signal: ac.signal });
    const text = await res.text();
    if (res.status === 429 || res.status >= 500) return { ok: false, retry: true, msg: `LLM HTTP ${res.status}` };
    if (res.status < 200 || res.status >= 300) return { ok: false, retry: false, msg: `LLM HTTP ${res.status}` };
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return { ok: false, retry: true, msg: 'LLM returned unparsable body' };
    }
    const p = parsed as Obj | null;
    if (!p || typeof p !== 'object' || !Array.isArray(p.content) || !p.content.every((b: unknown) => typeof b === 'object' && b !== null && typeof (b as Obj).type === 'string')) {
      return { ok: false, retry: true, msg: 'LLM returned malformed body' };
    }
    return { ok: true, resp: { ...p, content: p.content as LlmBlock[], stop_reason: typeof p.stop_reason === 'string' ? p.stop_reason : null } };
  } catch (e) {
    return { ok: false, retry: true, msg: `LLM network error: ${(e as Error).message}` };
  } finally {
    clearTimeout(timer);
  }
}

export async function callLlm(req: LlmRequest): Promise<LlmResponse> {
  const base = env('LLM_BASE_URL');
  if (!base) throw unavailable('LLM_BASE_URL is not configured');
  const url = base.replace(/\/+$/, '') + '/v1/messages';
  const headers: Record<string, string> = {
    'x-api-key': env('LLM_API_KEY') ?? '',
    'anthropic-version': '2023-06-01',
    'content-type': 'application/json',
  };
  const payload: Obj = {
    model: env('LLM_MODEL') ?? '',
    max_tokens: Math.max(512, req.maxTokens ?? 1024),
    system: req.system,
    messages: req.messages,
  };
  if (req.tools) payload.tools = req.tools;
  const body = JSON.stringify(payload);
  let lastMsg = 'LLM unavailable';
  for (let i = 0; i < 3; i++) {
    if (i > 0) await sleep(BACKOFF_MS[i - 1]);
    const r = await attempt(url, headers, body);
    if (r.ok) return r.resp;
    lastMsg = r.msg;
    if (!r.retry) break;
  }
  throw unavailable(lastMsg);
}
