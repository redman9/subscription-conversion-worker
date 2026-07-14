import { parse } from "yaml";
import { describe, expect, it } from "vitest";

import {
  buildMihomoConfig,
  deduplicateProxyNames,
} from "../src/mihomo/build-config";
import type { MihomoProxy, ShadowsocksProxy } from "../src/mihomo/types";

function ss(name: string, port = 8388): ShadowsocksProxy {
  return {
    name,
    type: "ss",
    server: "ss.example.invalid",
    port,
    cipher: "aes-256-gcm",
    password: "test-password",
    udp: true,
  };
}

describe("deduplicateProxyNames", () => {
  it("preserves order and avoids duplicates, reserved groups, and generated-name collisions", () => {
    const names = deduplicateProxyNames([
      ss("JMS-US"),
      ss("JMS-US", 8389),
      ss("JMS-US (2)", 8390),
      ss("PROXY", 8391),
    ]).map((proxy) => proxy.name);
    expect(names).toEqual([
      "JMS-US",
      "JMS-US (2)",
      "JMS-US (2) (2)",
      "PROXY (2)",
    ]);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe("buildMihomoConfig", () => {
  it("builds parseable YAML with complete proxy-group references", () => {
    const proxies: readonly MihomoProxy[] = [
      ss("Name: [safe]"),
      ss("Second", 8389),
    ];
    const yaml = buildMihomoConfig(proxies);
    const config = parse(yaml) as Record<string, unknown>;
    expect(config.proxies).toHaveLength(2);
    expect(config.rules).toEqual(["MATCH,PROXY"]);

    const groups = config["proxy-groups"] as Array<Record<string, unknown>>;
    expect(groups[0]).toMatchObject({
      name: "PROXY",
      type: "select",
      proxies: ["AUTO", "DIRECT", "Name: [safe]", "Second"],
    });
    expect(groups[1]).toMatchObject({
      name: "AUTO",
      type: "url-test",
      proxies: ["Name: [safe]", "Second"],
      interval: 300,
      tolerance: 50,
    });
  });

  it("generates a valid configuration for one node", () => {
    const config = parse(buildMihomoConfig([ss("Only")])) as Record<
      string,
      unknown
    >;
    expect(config.proxies).toHaveLength(1);
  });

  it("does not generate an empty configuration", () => {
    expect(() => buildMihomoConfig([])).toThrow(
      "Cannot build an empty Mihomo configuration",
    );
  });
});
