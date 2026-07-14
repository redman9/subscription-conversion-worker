import { parseDocument } from "yaml";

import { decodeBase64Utf8 } from "./decode";
import type { SubscriptionFormat } from "./types";

export interface DetectedUriList {
  readonly format: Exclude<SubscriptionFormat, "mihomo-yaml">;
  readonly lines: readonly string[];
}

export function isMihomoYaml(source: string): boolean {
  try {
    const document = parseDocument(source, {
      schema: "core",
      uniqueKeys: true,
      merge: false,
      prettyErrors: false,
      logLevel: "silent",
    });
    if (document.errors.length > 0) {
      return false;
    }
    const value = document.toJS({ maxAliasCount: 100 }) as unknown;
    if (!isRecord(value)) {
      return false;
    }

    const proxies = value.proxies;
    const hasValidProxy =
      Array.isArray(proxies) &&
      proxies.some((proxy) => isValidMihomoProxy(proxy));

    const providers = value["proxy-providers"];
    const hasValidProvider =
      isRecord(providers) &&
      Object.values(providers).some((provider) =>
        isValidProxyProvider(provider),
      );

    return hasValidProxy || hasValidProvider;
  } catch {
    return false;
  }
}

export function detectUriList(source: string): DetectedUriList | null {
  const plainLines = splitNonEmptyLines(source);
  if (plainLines.some(isSupportedUri)) {
    return { format: "plain-uri-list", lines: plainLines };
  }

  const decoded = decodeBase64Utf8(source);
  if (decoded === null) {
    return null;
  }
  const decodedLines = splitNonEmptyLines(decoded);
  if (!decodedLines.some(isSupportedUri)) {
    return null;
  }
  return { format: "base64-uri-list", lines: decodedLines };
}

function splitNonEmptyLines(source: string): readonly string[] {
  return source
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

function isSupportedUri(value: string): boolean {
  const lower = value.toLowerCase();
  return lower.startsWith("ss://") || lower.startsWith("vmess://");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isValidMihomoProxy(value: unknown): boolean {
  if (
    !isRecord(value) ||
    !isNonEmptyString(value.name) ||
    !isNonEmptyString(value.type)
  ) {
    return false;
  }

  const type = value.type.trim().toLowerCase();
  if (type === "direct" || type === "reject" || type === "pass") {
    return true;
  }
  return isNonEmptyString(value.server) && isValidPort(value.port);
}

function isValidProxyProvider(value: unknown): boolean {
  if (!isRecord(value) || !isNonEmptyString(value.type)) {
    return false;
  }
  return (
    isNonEmptyString(value.url) ||
    isNonEmptyString(value.path) ||
    (Array.isArray(value.payload) && value.payload.length > 0)
  );
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function isValidPort(value: unknown): boolean {
  const port =
    typeof value === "string" && /^\d+$/u.test(value.trim())
      ? Number(value)
      : value;
  return (
    typeof port === "number" &&
    Number.isInteger(port) &&
    port >= 1 &&
    port <= 65_535
  );
}
