/** Carries the message, status and correlation ID of a failed operator request. */
export class OperatorApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly correlationId?: string,
  ) {
    super(message);
    this.name = 'OperatorApiError';
  }
}
