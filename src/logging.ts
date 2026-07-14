export interface ConversionLog {
  readonly event: "subscription_converted";
  readonly requestId: string;
  readonly format: string;
  readonly totalLines: number;
  readonly validNodes: number;
  readonly invalidNodes: number;
  readonly protocolCounts: Readonly<Record<string, number>>;
  readonly durationMs: number;
}

export function logConversion(event: ConversionLog): void {
  console.info(JSON.stringify(event));
}

export function logInvalidNode(
  requestId: string,
  line: number,
  reasonCode: string,
): void {
  console.warn(
    JSON.stringify({
      event: "invalid_subscription_node",
      requestId,
      line,
      reasonCode,
    }),
  );
}

export function logRequestError(
  requestId: string,
  code: string,
  durationMs: number,
): void {
  console.error(
    JSON.stringify({
      event: "request_failed",
      requestId,
      code,
      durationMs,
    }),
  );
}
