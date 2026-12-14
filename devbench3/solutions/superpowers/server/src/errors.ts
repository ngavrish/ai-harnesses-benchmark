/** HTTP status per error code. Modules may add codes: `STATUS.MY_CODE = 409`. */
export const STATUS: Record<string, number> = {
  VALIDATION: 400,
  BAD_SIGNATURE: 400,
  UNAUTHORIZED: 401,
  PLAN_LIMIT: 402,
  PLAN_REQUIRED: 402,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  EMAIL_TAKEN: 409,
  ALREADY_MEMBER: 409,
  DUPLICATE_NAME: 409,
  ID_TAKEN: 409,
  IN_USE: 409,
  VERSION_CONFLICT: 409,
  BUSY: 409,
  ALREADY_RESOLVED: 409,
  IDEMPOTENCY_IN_PROGRESS: 409,
  UNDO_CONFLICT: 409,
  ALREADY_UNDONE: 409,
  PERIOD_CLOSED: 409,
  RECONCILED: 409,
  PENDING_TRANSACTIONS: 409,
  OWNER_MUST_TRANSFER: 409,
  RESYNC_REQUIRED: 410,
  PRECONDITION_FAILED: 412,
  RATE_MISSING: 422,
  IDEMPOTENCY_MISMATCH: 422,
  RECONCILE_MISMATCH: 422,
  RATE_LIMITED: 429,
  INTERNAL: 500,
  ASSISTANT_UNAVAILABLE: 503,
};

export class ApiError extends Error {
  constructor(
    public code: string,
    message?: string,
    public extra?: Record<string, unknown>,
  ) {
    super(message ?? code);
  }
  get status(): number {
    return STATUS[this.code] ?? 400;
  }
  toBody(): { error: Record<string, unknown> } {
    return { error: { code: this.code, message: this.message, ...(this.extra ?? {}) } };
  }
}

export const validation = (message = 'invalid request', extra?: Record<string, unknown>): ApiError =>
  new ApiError('VALIDATION', message, extra);
export const notFound = (message = 'not found'): ApiError => new ApiError('NOT_FOUND', message);
export const forbidden = (message = 'forbidden'): ApiError => new ApiError('FORBIDDEN', message);
