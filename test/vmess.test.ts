import { describe, expect, it } from "vitest";

import type { VmessProxy } from "../src/mihomo/types";
import { parseVmessUri } from "../src/parsers/vmess";
import { encodeBase64Utf8, TEST_UUID, TEST_VM_TCP, vmessUri } from "./helpers";

function expectVmess(uri: string): VmessProxy {
  const result = parseVmessUri(uri, 1);
  expect(result.ok).toBe(true);
  if (!result.ok || result.proxy.type !== "vmess") {
    throw new Error("Expected a VMess proxy");
  }
  return result.proxy;
}

describe("parseVmessUri", () => {
  it("parses non-TLS TCP", () => {
    expect(expectVmess(vmessUri(TEST_VM_TCP))).toEqual({
      name: "Test VMess",
      type: "vmess",
      server: "vmess.example.invalid",
      port: 443,
      uuid: TEST_UUID,
      alterId: 0,
      cipher: "auto",
      udp: true,
      network: "tcp",
    });
  });

  it("maps WebSocket, TLS, Host, path, SNI, ALPN and fingerprints", () => {
    const proxy = expectVmess(
      vmessUri({
        ...TEST_VM_TCP,
        ps: "香港 WS 🚀",
        net: "ws",
        host: "host.example.invalid",
        path: "/socket",
        tls: "tls",
        sni: "sni.example.invalid",
        alpn: "h2,http/1.1",
        fingerprint: "certificate-fingerprint",
        fp: "chrome",
      }),
    );
    expect(proxy).toMatchObject({
      name: "香港 WS 🚀",
      tls: true,
      servername: "sni.example.invalid",
      alpn: ["h2", "http/1.1"],
      fingerprint: "certificate-fingerprint",
      "client-fingerprint": "chrome",
      network: "ws",
      "ws-opts": {
        path: "/socket",
        headers: { Host: "host.example.invalid" },
      },
    });
  });

  it("maps gRPC serviceName using the current Mihomo structure", () => {
    expect(
      expectVmess(
        vmessUri({
          ...TEST_VM_TCP,
          net: "grpc",
          serviceName: "grpc-service",
          tls: true,
        }),
      ),
    ).toMatchObject({
      network: "grpc",
      tls: true,
      "grpc-opts": { "grpc-service-name": "grpc-service" },
    });
  });

  it("uses path as the common gRPC service-name fallback", () => {
    expect(
      expectVmess(
        vmessUri({ ...TEST_VM_TCP, net: "grpc", path: "fallback-service" }),
      ),
    ).toMatchObject({
      "grpc-opts": { "grpc-service-name": "fallback-service" },
    });
  });

  it("accepts URL-safe Base64 without padding and UTF-8 names", () => {
    const uri = vmessUri(
      { ...TEST_VM_TCP, ps: "东京 🌐" },
      { urlSafe: true, padding: false },
    );
    expect(uri.slice(8)).not.toMatch(/[+/=]/u);
    expect(expectVmess(uri).name).toBe("东京 🌐");
  });

  it.each([
    ["vmess://%%%", "INVALID_BASE64"],
    [`vmess://${encodeBase64Utf8("not-json")}`, "INVALID_JSON"],
    [vmessUri({ ...TEST_VM_TCP, id: "not-a-uuid" }), "INVALID_UUID"],
    [vmessUri({ ...TEST_VM_TCP, port: "70000" }), "INVALID_PORT"],
    [vmessUri({ ...TEST_VM_TCP, add: "" }), "MISSING_SERVER"],
    [vmessUri({ ...TEST_VM_TCP, id: "" }), "INVALID_UUID"],
    [vmessUri({ ...TEST_VM_TCP, net: "kcp" }), "UNSUPPORTED_NETWORK"],
    [vmessUri({ ...TEST_VM_TCP, type: "http" }), "UNSUPPORTED_TCP_HEADER"],
  ])("rejects invalid VMess input with a reason code", (uri, reasonCode) => {
    expect(parseVmessUri(uri, 1)).toEqual({ ok: false, reasonCode });
  });
});
