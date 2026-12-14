export const STATUS: Record<string, number> = {
  VALIDATION: 400,
  BAD_SIGNATURE: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  SELF_APPROVAL: 403,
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
  ALREADY_LINKED: 409,
  OWNER_MUST_TRANSFER: 409,
  NOT_RETRYABLE: 409,
  PERIOD_CLOSED: 409,
  RECONCILED: 409,
  PENDING_TRANSACTIONS: 409,
  INSUFFICIENT_QUANTITY: 409,
  OWNERSHIP_EXCEEDS: 409,
  OWNERSHIP_CYCLE: 409,
  DUPLICATE: 409,
  BILL_LOCKED: 409,
  INVALID_STATE: 409,
  ALREADY_APPROVED: 409,
  LEGAL_HOLD: 409,
  YEAR_CLOSED: 409,
  ENTRY_IMMUTABLE: 409,
  ALREADY_REVERSED: 409,
  LEASE_PERIODS: 409,
  PREVIOUS_YEAR_OPEN: 409,
  SLOT_TAKEN: 409,
  RESYNC_REQUIRED: 410,
  PRECONDITION_FAILED: 412,
  TOO_LARGE: 413,
  QUOTA_EXCEEDED: 413,
  RATE_MISSING: 422,
  PRICE_MISSING: 422,
  IDEMPOTENCY_MISMATCH: 422,
  RECONCILE_MISMATCH: 422,
  UNSUPPORTED_YEAR: 422,
  UNSUPPORTED: 422,
  UNBALANCED: 422,
  SIREN_INVALID: 422,
  YEAR_OPEN: 422,
  CONSOLIDATION_MISMATCH: 422,
  NO_OWNERS: 422,
  INSUFFICIENT_PROFIT: 422,
  RESIDENCE_REQUIRED: 422,
  ACCOUNT_NOT_LEAF: 422,
  NOT_YEAR_END: 422,
  JURISDICTION_REQUIRED: 422,
  OUTSIDE_HOURS: 422,
  TOO_SOON: 422,
  PLAN_LIMIT: 402,
  PLAN_REQUIRED: 402,
  RATE_LIMITED: 429,
  BANK_ERROR: 400,
  ASSISTANT_UNAVAILABLE: 503,
};

export class ApiError extends Error {
  code: string;
  extra?: Record<string, unknown>;
  status: number;
  constructor(code: string, message?: string, extra?: Record<string, unknown>, status?: number) {
    super(message ?? code);
    this.code = code;
    this.extra = extra;
    this.status = status ?? STATUS[code] ?? 400;
  }
}

export function fail(code: string, message?: string, extra?: Record<string, unknown>): never {
  throw new ApiError(code, message, extra);
}

export function validation(message: string): never {
  throw new ApiError('VALIDATION', message);
}

export function notFound(message = 'not found'): never {
  throw new ApiError('NOT_FOUND', message);
}
