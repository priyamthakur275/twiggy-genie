export class CommerceError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400,
    public readonly code: string = "COMMERCE_ERROR",
    public readonly details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "CommerceError";
  }
}
