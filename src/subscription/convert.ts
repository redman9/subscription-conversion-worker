import { AppError } from "../errors";
import {
  buildMihomoConfig,
  deduplicateProxyNames,
} from "../mihomo/build-config";
import type { MihomoProxy } from "../mihomo/types";
import { parseShadowsocksUri } from "../parsers/ss";
import { parseVmessUri } from "../parsers/vmess";
import { detectUriList, isMihomoYaml } from "./detect";
import type { ConversionResult, InvalidNode, ParseResult } from "./types";

export function convertSubscription(source: string): ConversionResult {
  if (source.trim() === "") {
    throw new AppError("INVALID_SUBSCRIPTION", 422);
  }

  if (isMihomoYaml(source)) {
    return {
      kind: "passthrough",
      yaml: source,
      stats: {
        format: "mihomo-yaml",
        totalLines: 0,
        validNodes: 0,
        invalidNodes: 0,
        protocolCounts: {},
        invalid: [],
      },
    };
  }

  const detected = detectUriList(source);
  if (detected === null) {
    throw new AppError("INVALID_SUBSCRIPTION", 422);
  }

  const proxies: MihomoProxy[] = [];
  const invalid: InvalidNode[] = [];
  const protocolCounts: Record<string, number> = { ss: 0, vmess: 0 };

  for (const [index, line] of detected.lines.entries()) {
    const result = parseUri(line, index + 1);
    if (!result.ok) {
      invalid.push({ line: index + 1, reasonCode: result.reasonCode });
      continue;
    }
    proxies.push(result.proxy);
    protocolCounts[result.proxy.type] =
      (protocolCounts[result.proxy.type] ?? 0) + 1;
  }

  if (proxies.length === 0) {
    throw new AppError("NO_VALID_NODES", 422);
  }

  const namedProxies = deduplicateProxyNames(proxies);
  return {
    kind: "converted",
    yaml: buildMihomoConfig(namedProxies),
    proxies: namedProxies,
    stats: {
      format: detected.format,
      totalLines: detected.lines.length,
      validNodes: namedProxies.length,
      invalidNodes: invalid.length,
      protocolCounts,
      invalid,
    },
  };
}

function parseUri(uri: string, index: number): ParseResult {
  const lower = uri.toLowerCase();
  if (lower.startsWith("ss://")) {
    return parseShadowsocksUri(uri, index);
  }
  if (lower.startsWith("vmess://")) {
    return parseVmessUri(uri, index);
  }
  return { ok: false, reasonCode: "UNSUPPORTED_PROTOCOL" };
}
