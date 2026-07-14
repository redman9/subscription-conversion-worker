import { parse } from "yaml";
import { describe, expect, it } from "vitest";

import { AppError } from "../src/errors";
import { convertSubscription } from "../src/subscription/convert";
import {
  encodeBase64Utf8,
  sip002SsUri,
  TEST_VM_TCP,
  vmessUri,
} from "./helpers";

function expectAppError(action: () => unknown, code: AppError["code"]): void {
  try {
    action();
  } catch (error: unknown) {
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe(code);
    return;
  }
  throw new Error(`Expected ${code}`);
}

describe("convertSubscription", () => {
  it("validates and passes through existing Mihomo YAML without changing semantics", () => {
    const source = [
      "proxies:",
      "  - name: Existing",
      "    type: ss",
      "    server: existing.example.invalid",
      "    port: 443",
      "    cipher: aes-256-gcm",
      "    password: test-password",
      "",
    ].join("\n");
    const result = convertSubscription(source);
    expect(result.kind).toBe("passthrough");
    expect(result.yaml).toBe(source);
    expect(result.stats.format).toBe("mihomo-yaml");
  });

  it("recognizes a valid proxy-provider Mihomo configuration", () => {
    const source = [
      "proxy-providers:",
      "  jms:",
      "    type: http",
      "    url: https://provider.example.invalid/list.yaml",
      "    path: ./providers/jms.yaml",
    ].join("\n");
    expect(convertSubscription(source).kind).toBe("passthrough");
  });

  it("does not mistake arbitrary YAML with proxy-shaped keys for Mihomo", () => {
    expectAppError(
      () =>
        convertSubscription("proxies:\n  - name: Incomplete\n    type: ss\n"),
      "INVALID_SUBSCRIPTION",
    );
    expectAppError(
      () =>
        convertSubscription(
          "proxy-providers:\n  fake:\n    arbitrary: value\n",
        ),
      "INVALID_SUBSCRIPTION",
    );
  });

  it("converts a plain list while skipping one bad node", () => {
    const source = [
      sip002SsUri("Duplicate"),
      "ss://invalid",
      vmessUri({ ...TEST_VM_TCP, ps: "VM" }),
    ].join("\r\n");
    const result = convertSubscription(source);
    expect(result.kind).toBe("converted");
    expect(result.stats).toMatchObject({
      format: "plain-uri-list",
      totalLines: 3,
      validNodes: 2,
      invalidNodes: 1,
      protocolCounts: { ss: 1, vmess: 1 },
    });
    expect(parse(result.yaml).proxies).toHaveLength(2);
  });

  it("converts a Base64 URL list", () => {
    const source = encodeBase64Utf8(
      `${sip002SsUri()}\n${vmessUri(TEST_VM_TCP)}\n`,
      {
        urlSafe: true,
        padding: false,
      },
    );
    const result = convertSubscription(source);
    expect(result.kind).toBe("converted");
    expect(result.stats.format).toBe("base64-uri-list");
    expect(result.stats.validNodes).toBe(2);
  });

  it("deduplicates names and keeps every generated group reference valid", () => {
    const source = `${sip002SsUri("Same")}\n${sip002SsUri("Same")}`;
    const result = convertSubscription(source);
    const config = parse(result.yaml) as {
      proxies: Array<{ name: string }>;
      "proxy-groups": Array<{ name: string; proxies: string[] }>;
    };
    const names = config.proxies.map((proxy) => proxy.name);
    expect(names).toEqual(["Same", "Same (2)"]);
    const auto = config["proxy-groups"].find((group) => group.name === "AUTO");
    const proxy = config["proxy-groups"].find(
      (group) => group.name === "PROXY",
    );
    expect(auto?.proxies).toEqual(names);
    expect(proxy?.proxies).toEqual(["AUTO", "DIRECT", ...names]);
  });

  it("rejects empty, unrelated, and all-invalid subscriptions", () => {
    expectAppError(() => convertSubscription("   \n"), "INVALID_SUBSCRIPTION");
    expectAppError(
      () => convertSubscription("ordinary text"),
      "INVALID_SUBSCRIPTION",
    );
    expectAppError(
      () => convertSubscription("ss://invalid\nvmess://%%%"),
      "NO_VALID_NODES",
    );
  });
});
