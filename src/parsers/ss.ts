import type { ShadowsocksProxy } from "../mihomo/types";
import {
  decodeBase64Utf8,
  safeDecodeURIComponent,
} from "../subscription/decode";
import type { ParseResult } from "../subscription/types";

interface HostAndPort {
  readonly host: string;
  readonly port: number;
}

type PluginResult =
  | Readonly<{
      ok: true;
      plugin?: ShadowsocksProxy["plugin"];
      pluginOptions?: NonNullable<ShadowsocksProxy["plugin-opts"]>;
    }>
  | Readonly<{ ok: false; reasonCode: string }>;

export function parseShadowsocksUri(
  uri: string,
  fallbackIndex: number,
): ParseResult {
  if (!uri.toLowerCase().startsWith("ss://")) {
    return { ok: false, reasonCode: "UNSUPPORTED_PROTOCOL" };
  }

  const withoutScheme = uri.slice(5);
  const hashIndex = withoutScheme.indexOf("#");
  const rawName = hashIndex === -1 ? "" : withoutScheme.slice(hashIndex + 1);
  const withoutFragment =
    hashIndex === -1 ? withoutScheme : withoutScheme.slice(0, hashIndex);
  const queryIndex = withoutFragment.indexOf("?");
  const core =
    queryIndex === -1 ? withoutFragment : withoutFragment.slice(0, queryIndex);
  const query = queryIndex === -1 ? "" : withoutFragment.slice(queryIndex + 1);

  const name = decodeName(rawName, `SS-${fallbackIndex}`);
  if (name === null) {
    return { ok: false, reasonCode: "INVALID_NAME_ENCODING" };
  }

  const decodedCore = decodeCore(core);
  if (decodedCore === null) {
    return { ok: false, reasonCode: "INVALID_CREDENTIALS" };
  }

  const atIndex = decodedCore.lastIndexOf("@");
  if (atIndex <= 0 || atIndex === decodedCore.length - 1) {
    return { ok: false, reasonCode: "INVALID_AUTHORITY" };
  }

  const credentials = parseCredentials(decodedCore.slice(0, atIndex));
  const endpoint = parseHostAndPort(decodedCore.slice(atIndex + 1));
  if (credentials === null) {
    return { ok: false, reasonCode: "INVALID_CREDENTIALS" };
  }
  if (endpoint === null) {
    return { ok: false, reasonCode: "INVALID_ENDPOINT" };
  }

  const plugin = parsePlugin(query);
  if (!plugin.ok) {
    return plugin;
  }

  const proxy: ShadowsocksProxy = {
    name,
    type: "ss",
    server: endpoint.host,
    port: endpoint.port,
    cipher: credentials.method,
    password: credentials.password,
    udp: true,
    ...(plugin.plugin === undefined ? {} : { plugin: plugin.plugin }),
    ...(plugin.pluginOptions === undefined
      ? {}
      : { "plugin-opts": plugin.pluginOptions }),
  };

  return { ok: true, proxy };
}

function decodeName(rawName: string, fallback: string): string | null {
  if (rawName === "") {
    return fallback;
  }
  const decoded = safeDecodeURIComponent(rawName);
  if (decoded === null) {
    return null;
  }
  return decoded.trim() || fallback;
}

function decodeCore(core: string): string | null {
  if (core.includes("@")) {
    const atIndex = core.lastIndexOf("@");
    const rawUserInfo = core.slice(0, atIndex);
    const authority = core.slice(atIndex + 1);
    const componentDecoded = safeDecodeURIComponent(rawUserInfo);
    if (componentDecoded === null) {
      return null;
    }
    const userInfo = componentDecoded.includes(":")
      ? componentDecoded
      : decodeBase64Utf8(componentDecoded);
    return userInfo === null ? null : `${userInfo}@${authority}`;
  }

  return decodeBase64Utf8(core);
}

function parseCredentials(
  value: string,
): { readonly method: string; readonly password: string } | null {
  const separator = value.indexOf(":");
  if (separator <= 0 || separator === value.length - 1) {
    return null;
  }

  const method = value.slice(0, separator).trim();
  const password = value.slice(separator + 1);
  return method === "" || password === "" ? null : { method, password };
}

function parseHostAndPort(authority: string): HostAndPort | null {
  let rawHost: string;
  let rawPort: string;

  if (authority.startsWith("[")) {
    const closingBracket = authority.indexOf("]");
    if (closingBracket <= 1 || authority.charAt(closingBracket + 1) !== ":") {
      return null;
    }
    rawHost = authority.slice(1, closingBracket);
    rawPort = authority.slice(closingBracket + 2);
  } else {
    const separator = authority.lastIndexOf(":");
    if (separator <= 0) {
      return null;
    }
    rawHost = authority.slice(0, separator);
    rawPort = authority.slice(separator + 1);
  }

  const host = safeDecodeURIComponent(rawHost);
  if (host === null || host.trim() === "") {
    return null;
  }
  if (!/^\d{1,5}$/u.test(rawPort)) {
    return null;
  }
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    return null;
  }

  return { host: host.trim(), port };
}

function parsePlugin(query: string): PluginResult {
  if (query === "") {
    return { ok: true };
  }

  const pluginValue = new URLSearchParams(query).get("plugin");
  if (!pluginValue) {
    return { ok: true };
  }

  const segments = pluginValue.split(";");
  const pluginName = segments[0]?.trim().toLowerCase();
  if (!pluginName) {
    return { ok: false, reasonCode: "INVALID_PLUGIN" };
  }

  const options = new Map<string, string>();
  for (const segment of segments.slice(1)) {
    const separator = segment.indexOf("=");
    const key = (separator === -1 ? segment : segment.slice(0, separator))
      .trim()
      .toLowerCase();
    const value = separator === -1 ? "" : segment.slice(separator + 1).trim();
    if (key !== "") {
      options.set(key, value);
    }
  }

  if (
    pluginName === "obfs-local" ||
    pluginName === "simple-obfs" ||
    pluginName === "obfs"
  ) {
    const mode = options.get("obfs") || options.get("mode");
    if (mode !== "http" && mode !== "tls") {
      return { ok: false, reasonCode: "UNSUPPORTED_PLUGIN_OPTIONS" };
    }
    const host = options.get("obfs-host") || options.get("host");
    return {
      ok: true,
      plugin: "obfs",
      pluginOptions: {
        mode,
        ...(host ? { host } : {}),
      },
    };
  }

  if (pluginName === "v2ray-plugin") {
    const mode = options.get("mode") || "websocket";
    if (mode !== "websocket") {
      return { ok: false, reasonCode: "UNSUPPORTED_PLUGIN_OPTIONS" };
    }

    const host = options.get("host");
    const path = options.get("path");
    return {
      ok: true,
      plugin: "v2ray-plugin",
      pluginOptions: {
        mode,
        ...(options.has("tls") ? { tls: parseFlag(options.get("tls")) } : {}),
        ...(host ? { host } : {}),
        ...(path ? { path } : {}),
        ...(options.has("mux") ? { mux: parseFlag(options.get("mux")) } : {}),
        ...(options.has("skip-cert-verify")
          ? { "skip-cert-verify": parseFlag(options.get("skip-cert-verify")) }
          : {}),
      },
    };
  }

  return { ok: false, reasonCode: "UNSUPPORTED_PLUGIN" };
}

function parseFlag(value: string | undefined): boolean {
  return (
    value === undefined ||
    value === "" ||
    value === "1" ||
    value.toLowerCase() === "true"
  );
}
