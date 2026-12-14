/** Error thrown by pure libraries; `code` maps to the API error code (e.g. VALIDATION). */
export class LibError extends Error {
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'LibError';
    this.code = code;
    this.details = details;
  }
}
