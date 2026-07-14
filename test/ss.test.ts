import { describe, expect, it } from "vitest";

import type { ShadowsocksProxy } from "../src/mihomo/types";
import { parseShadowsocksUri } from "../src/parsers/ss";
import { encodeBase64Utf8 } from "./helpers";

function expectSs(uri: string): ShadowsocksProxy {
  const result = parseShadowsocksUri(uri, 1);
  expect(result.ok).toBe(true);
  if (!result.ok || result.proxy.type !== "ss") {
    throw new Error("Expected a Shadowsocks proxy");
  }
  return result.proxy;
}

describe("parseShadowsocksUri", () => {
  it("parses standard SIP002 with unpadded Base64 user info and a domain", () => {
    const credentials = encodeBase64Utf8("aes-256-gcm:test-password", {
      padding: false,
    });
    expect(
      expectSs(`ss://${credentials}@ss.example.invalid:8388#JMS-US`),
    ).toMatchObject({
      name: "JMS-US",
      server: "ss.example.invalid",
      port: 8388,
      cipher: "aes-256-gcm",
      password: "test-password",
      udp: true,
    });
  });

  it("parses a URL-safe Base64 user info value", () => {
    const credentials = encodeBase64Utf8(
      "chacha20-ietf-poly1305:test?password",
      {
        urlSafe: true,
        padding: false,
      },
    );
    expect(expectSs(`ss://${credentials}@192.0.2.10:443#IPv4`).password).toBe(
      "test?password",
    );
  });

  it("parses the legacy whole-authority Base64 format", () => {
    const authority = encodeBase64Utf8(
      "aes-128-gcm:legacy-password@legacy.example.invalid:1443",
    );
    expect(expectSs(`ss://${authority}#Legacy`)).toMatchObject({
      name: "Legacy",
      server: "legacy.example.invalid",
      port: 1443,
      cipher: "aes-128-gcm",
      password: "legacy-password",
    });
  });

  it("parses plaintext and percent-encoded user info with special password characters", () => {
    const uri =
      "ss://aes-256-gcm:p%40ss%3Aword%2Fwith%3Fchars@plain.example.invalid:443#Plain";
    expect(expectSs(uri).password).toBe("p@ss:word/with?chars");
  });

  it("preserves Chinese and emoji names", () => {
    const credentials = encodeBase64Utf8("aes-256-gcm:test-password");
    expect(
      expectSs(
        `ss://${credentials}@name.example.invalid:443#${encodeURIComponent("香港 🚀")}`,
      ).name,
    ).toBe("香港 🚀");
  });

  it("parses bracketed IPv6 endpoints", () => {
    const credentials = encodeBase64Utf8("aes-256-gcm:test-password");
    expect(
      expectSs(`ss://${credentials}@[2001:db8::1]:443#IPv6`),
    ).toMatchObject({
      server: "2001:db8::1",
      port: 443,
    });
  });

  it.each(["obfs-local", "simple-obfs"])(
    'maps the "%s" plugin to Mihomo obfs',
    (plugin) => {
      const credentials = encodeBase64Utf8("aes-256-gcm:test-password");
      const value = encodeURIComponent(
        `${plugin};obfs=tls;obfs-host=cover.example.invalid`,
      );
      expect(
        expectSs(
          `ss://${credentials}@plugin.example.invalid:443?plugin=${value}#Obfs`,
        ),
      ).toMatchObject({
        plugin: "obfs",
        "plugin-opts": { mode: "tls", host: "cover.example.invalid" },
      });
    },
  );

  it("maps v2ray-plugin websocket options", () => {
    const credentials = encodeBase64Utf8("aes-256-gcm:test-password");
    const value = encodeURIComponent(
      "v2ray-plugin;mode=websocket;tls;host=ws.example.invalid;path=/proxy;mux=false",
    );
    expect(
      expectSs(
        `ss://${credentials}@plugin.example.invalid:443?plugin=${value}#V2Ray`,
      ),
    ).toMatchObject({
      plugin: "v2ray-plugin",
      "plugin-opts": {
        mode: "websocket",
        tls: true,
        host: "ws.example.invalid",
        path: "/proxy",
        mux: false,
      },
    });
  });

  it.each([
    ["ss://aes-256-gcm:test@host.example.invalid:0#Bad", "INVALID_ENDPOINT"],
    [
      "ss://aes-256-gcm:test@host.example.invalid:65536#Bad",
      "INVALID_ENDPOINT",
    ],
    ["ss://aes-256-gcm:@host.example.invalid:443#Bad", "INVALID_CREDENTIALS"],
    [
      "ss://aes-256-gcm:test@host.example.invalid:443?plugin=unknown#Bad",
      "UNSUPPORTED_PLUGIN",
    ],
  ])(
    "rejects invalid input without returning credentials: %s",
    (uri, reasonCode) => {
      expect(parseShadowsocksUri(uri, 1)).toEqual({ ok: false, reasonCode });
    },
  );
});
