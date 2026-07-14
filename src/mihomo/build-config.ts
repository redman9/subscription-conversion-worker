import { stringify } from "yaml";

import type { MihomoProxy } from "./types";

const RESERVED_NAMES = ["PROXY", "AUTO", "DIRECT"] as const;

export function deduplicateProxyNames(
  proxies: readonly MihomoProxy[],
): readonly MihomoProxy[] {
  const usedNames = new Set<string>(RESERVED_NAMES);

  return proxies.map((proxy) => {
    const baseName =
      proxy.name.trim() || (proxy.type === "ss" ? "SS" : "VMess");
    let name = baseName;
    let suffix = 2;
    while (usedNames.has(name)) {
      name = `${baseName} (${suffix})`;
      suffix += 1;
    }
    usedNames.add(name);
    return { ...proxy, name };
  });
}

export function buildMihomoConfig(proxies: readonly MihomoProxy[]): string {
  if (proxies.length === 0) {
    throw new Error("Cannot build an empty Mihomo configuration");
  }

  const names = proxies.map((proxy) => proxy.name);
  const config = {
    "mixed-port": 7890,
    "allow-lan": false,
    mode: "rule",
    "log-level": "info",
    ipv6: false,
    "unified-delay": true,
    "tcp-concurrent": true,
    proxies,
    "proxy-groups": [
      {
        name: "PROXY",
        type: "select",
        proxies: ["AUTO", "DIRECT", ...names],
      },
      {
        name: "AUTO",
        type: "url-test",
        proxies: names,
        url: "https://www.gstatic.com/generate_204",
        interval: 300,
        tolerance: 50,
      },
    ],
    rules: ["MATCH,PROXY"],
  };

  return stringify(config, { lineWidth: 0 });
}
