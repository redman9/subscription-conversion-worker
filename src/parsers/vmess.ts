import type { VmessProxy } from "../mihomo/types";
import { decodeBase64Utf8 } from "../subscription/decode";
import type { ParseResult } from "../subscription/types";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

export function parseVmessUri(uri: string, fallbackIndex: number): ParseResult {
  if (!uri.toLowerCase().startsWith("vmess://")) {
    return { ok: false, reasonCode: "UNSUPPORTED_PROTOCOL" };
  }

  const json = decodeBase64Utf8(uri.slice(8));
  if (json === null) {
    return { ok: false, reasonCode: "INVALID_BASE64" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(json) as unknown;
  } catch {
    return { ok: false, reasonCode: "INVALID_JSON" };
  }
  if (!isRecord(parsed)) {
    return { ok: false, reasonCode: "INVALID_JSON" };
  }

  const server = getString(parsed, "add")?.trim();
  const uuid = getString(parsed, "id")?.trim();
  const port = parsePort(parsed.port);
  if (!server) {
    return { ok: false, reasonCode: "MISSING_SERVER" };
  }
  if (
    !uuid ||
    !UUID_PATTERN.test(uuid) ||
    /^0{8}-0{4}-0{4}-0{4}-0{12}$/u.test(uuid)
  ) {
    return { ok: false, reasonCode: "INVALID_UUID" };
  }
  if (port === null) {
    return { ok: false, reasonCode: "INVALID_PORT" };
  }

  const network = parseNetwork(getString(parsed, "net"));
  if (network === null) {
    return { ok: false, reasonCode: "UNSUPPORTED_NETWORK" };
  }
  const transportType = getString(parsed, "type")?.toLowerCase();
  if (network === "tcp" && transportType && transportType !== "none") {
    return { ok: false, reasonCode: "UNSUPPORTED_TCP_HEADER" };
  }

  const tls = parseTls(parsed.tls);
  if (tls === null) {
    return { ok: false, reasonCode: "UNSUPPORTED_TLS_MODE" };
  }

  const name = getString(parsed, "ps")?.trim() || `VMess-${fallbackIndex}`;
  const alterId = parseNonNegativeInteger(parsed.aid) ?? 0;
  const cipher = getString(parsed, "scy")?.trim() || "auto";
  const servername = firstNonEmpty(
    getString(parsed, "sni"),
    getString(parsed, "servername"),
  );
  const alpn = parseAlpn(parsed.alpn);
  const fingerprint = getString(parsed, "fingerprint")?.trim();
  const clientFingerprint = firstNonEmpty(
    getString(parsed, "client-fingerprint"),
    getString(parsed, "fp"),
  );

  const wsOptions =
    network === "ws" ? buildWebSocketOptions(parsed) : undefined;
  const grpcOptions = network === "grpc" ? buildGrpcOptions(parsed) : undefined;

  const proxy: VmessProxy = {
    name,
    type: "vmess",
    server,
    port,
    uuid,
    alterId,
    cipher,
    udp: true,
    ...(tls ? { tls: true as const } : {}),
    ...(servername ? { servername } : {}),
    ...(alpn.length > 0 ? { alpn } : {}),
    ...(fingerprint ? { fingerprint } : {}),
    ...(clientFingerprint ? { "client-fingerprint": clientFingerprint } : {}),
    network,
    ...(wsOptions === undefined ? {} : { "ws-opts": wsOptions }),
    ...(grpcOptions === undefined ? {} : { "grpc-opts": grpcOptions }),
  };

  return { ok: true, proxy };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getString(
  record: Readonly<Record<string, unknown>>,
  key: string,
): string | undefined {
  const value = record[key];
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return undefined;
}

function parsePort(value: unknown): number | null {
  const port = parseNonNegativeInteger(value);
  return port !== null && port >= 1 && port <= 65_535 ? port : null;
}

function parseNonNegativeInteger(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isInteger(value) && value >= 0 ? value : null;
  }
  if (typeof value === "string" && /^\d+$/u.test(value.trim())) {
    const number = Number(value);
    return Number.isSafeInteger(number) ? number : null;
  }
  return null;
}

function parseNetwork(value: string | undefined): VmessProxy["network"] | null {
  const network = (value || "tcp").toLowerCase();
  return network === "tcp" || network === "ws" || network === "grpc"
    ? network
    : null;
}

function parseTls(value: unknown): boolean | null {
  if (
    value === undefined ||
    value === "" ||
    value === "none" ||
    value === false ||
    value === "false"
  ) {
    return false;
  }
  if (
    value === "tls" ||
    value === true ||
    value === "true" ||
    value === 1 ||
    value === "1"
  ) {
    return true;
  }
  return null;
}

function firstNonEmpty(
  ...values: readonly (string | undefined)[]
): string | undefined {
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed) {
      return trimmed;
    }
  }
  return undefined;
}

function parseAlpn(value: unknown): readonly string[] {
  const candidates = Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : typeof value === "string"
      ? value.split(",")
      : [];
  return candidates.map((item) => item.trim()).filter((item) => item !== "");
}

function buildWebSocketOptions(
  record: Readonly<Record<string, unknown>>,
): VmessProxy["ws-opts"] | undefined {
  const path = getString(record, "path")?.trim();
  const host = getString(record, "host")?.trim();
  if (!path && !host) {
    return undefined;
  }
  return {
    ...(path ? { path } : {}),
    ...(host ? { headers: { Host: host } } : {}),
  };
}

function buildGrpcOptions(
  record: Readonly<Record<string, unknown>>,
): VmessProxy["grpc-opts"] | undefined {
  const serviceName = firstNonEmpty(
    getString(record, "serviceName"),
    getString(record, "path"),
  );
  return serviceName ? { "grpc-service-name": serviceName } : undefined;
}
