export class AppError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 409,
    public data: Record<string, unknown> | null = null,
  ) {
    super(message);
  }
}

export function ensure(condition: unknown, code: string, message: string): asserts condition {
  if (!condition) throw new AppError(code, message);
}

/** 与 ensure 相同，但允许指定 HTTP 状态（例如 422 语义校验）。 */
export function ensureStatus(condition: unknown, code: string, message: string, status = 409): asserts condition {
  if (!condition) throw new AppError(code, message, status);
}
