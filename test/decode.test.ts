import { describe, expect, it } from "vitest";

import { decodeBase64Utf8 } from "../src/subscription/decode";
import { detectUriList } from "../src/subscription/detect";
import { encodeBase64Utf8 } from "./helpers";

describe("decodeBase64Utf8", () => {
  it("decodes standard Base64 UTF-8 including Chinese and emoji", () => {
    const value = "节点-东京-🚀";
    expect(decodeBase64Utf8(encodeBase64Utf8(value))).toBe(value);
  });

  it("decodes URL-safe Base64 without padding", () => {
    const value = "URL safe / + 中文";
    const encoded = encodeBase64Utf8(value, { urlSafe: true, padding: false });
    expect(encoded).not.toMatch(/[+/=]/u);
    expect(decodeBase64Utf8(encoded)).toBe(value);
  });

  it("accepts whitespace inside an encoded subscription", () => {
    const value = "ss://first\r\nvmess://second\r\n";
    const encoded = encodeBase64Utf8(value);
    const wrapped = `${encoded.slice(0, 8)}\r\n${encoded.slice(8)}`;
    expect(decodeBase64Utf8(wrapped)).toBe(value);
  });

  it.each(["", "%%%", "A", "YW=Jj", "8J+Q"])(
    'rejects invalid Base64 or UTF-8: "%s"',
    (value) => {
      expect(decodeBase64Utf8(value)).toBeNull();
    },
  );
});

describe("detectUriList", () => {
  it("detects a plain LF list and ignores empty lines", () => {
    expect(detectUriList("  ss://one  \n\nvmess://two\n")).toEqual({
      format: "plain-uri-list",
      lines: ["ss://one", "vmess://two"],
    });
  });

  it("detects a URL-safe unpadded Base64 CRLF list", () => {
    const source = "ss://one\r\nvmess://two\r\n";
    const encoded = encodeBase64Utf8(source, { urlSafe: true, padding: false });
    expect(detectUriList(encoded)).toEqual({
      format: "base64-uri-list",
      lines: ["ss://one", "vmess://two"],
    });
  });

  it("does not mistake arbitrary decodable text for a subscription", () => {
    expect(
      detectUriList(encodeBase64Utf8("ordinary text\nwithout proxy URIs")),
    ).toBeNull();
  });
});
