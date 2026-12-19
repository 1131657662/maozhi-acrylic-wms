export class BillingTemplateError extends Error {
  constructor(code, message, details = undefined) {
    super(`[${code}] ${message}`);
    this.name = 'BillingTemplateError';
    this.code = code;
    this.details = details;
  }
}

export function fail(code, message, details = undefined) {
  throw new BillingTemplateError(code, message, details);
}
