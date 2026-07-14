export interface Base64Options {
  readonly urlSafe?: boolean;
  readonly padding?: boolean;
}

export function encodeBase64Utf8(
  input: string,
  options: Base64Options = {},
): string {
  const bytes = new TextEncoder().encode(input);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  let encoded = btoa(binary);
  if (options.urlSafe) {
    encoded = encoded.replace(/\+/gu, "-").replace(/\//gu, "_");
  }
  if (options.padding === false) {
    encoded = encoded.replace(/=+$/u, "");
  }
  return encoded;
}

export function vmessUri(
  value: Readonly<Record<string, unknown>>,
  options: Base64Options = {},
): string {
  return `vmess://${encodeBase64Utf8(JSON.stringify(value), options)}`;
}

export const TEST_UUID = "11111111-2222-4333-8444-555555555555";

export const TEST_VM_TCP = {
  v: "2",
  ps: "Test VMess",
  add: "vmess.example.invalid",
  port: "443",
  id: TEST_UUID,
  aid: "0",
  scy: "auto",
  net: "tcp",
  type: "none",
  tls: "",
} as const;

export function sip002SsUri(name = "Test SS"): string {
  const userInfo = encodeBase64Utf8("aes-256-gcm:test-password", {
    padding: false,
  });
  return `ss://${userInfo}@ss.example.invalid:8388#${encodeURIComponent(name)}`;
}
