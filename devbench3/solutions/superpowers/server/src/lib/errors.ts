/**
 * Error thrown by the calendar/legal/accounting pure libraries; routes map `code` to an HTTP status.
 * (Owned by the libs-b agent; `libError.ts` is a separate, similar class from another lib agent.)
 */
export class LibError extends Error {
  constructor(
    public code: string,
    message?: string,
    public extra?: Record<string, unknown>,
  ) {
    super(message ?? code);
    this.name = 'LibError';
  }
}
