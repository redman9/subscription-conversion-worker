export type ErrorCode =
  | "NOT_FOUND"
  | "METHOD_NOT_ALLOWED"
  | "CONFIG_ERROR"
  | "UPSTREAM_INVALID_URL"
  | "UPSTREAM_TIMEOUT"
  | "UPSTREAM_HTTP_ERROR"
  | "UPSTREAM_TOO_LARGE"
  | "INVALID_SUBSCRIPTION"
  | "NO_VALID_NODES"
  | "INTERNAL_ERROR";

const PUBLIC_MESSAGES: Readonly<Record<ErrorCode, string>> = {
  NOT_FOUND: "Resource not found",
  METHOD_NOT_ALLOWED: "Method not allowed",
  CONFIG_ERROR: "Service configuration is invalid",
  UPSTREAM_INVALID_URL: "Failed to update subscription",
  UPSTREAM_TIMEOUT: "Failed to update subscription",
  UPSTREAM_HTTP_ERROR: "Failed to update subscription",
  UPSTREAM_TOO_LARGE: "Failed to update subscription",
  INVALID_SUBSCRIPTION: "Subscription format is invalid",
  NO_VALID_NODES: "Subscription contains no valid nodes",
  INTERNAL_ERROR: "Internal server error",
};

export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly status: number,
    options?: ErrorOptions,
  ) {
    super(PUBLIC_MESSAGES[code], options);
    this.name = "AppError";
  }
}

export function normalizeError(error: unknown): AppError {
  if (error instanceof AppError) {
    return error;
  }
  return new AppError("INTERNAL_ERROR", 500, { cause: error });
}
