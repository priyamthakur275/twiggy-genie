export class CommerceError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400,
    public readonly code: string = "COMMERCE_ERROR",
    public readonly details?: Record<string, unknown>,
    /** More precise reason for the audit log only. Never sent to the client. */
    public readonly auditCode?: string
  ) {
    super(message);
    this.name = "CommerceError";
  }
}
