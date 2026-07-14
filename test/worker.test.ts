import { SELF } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { handleRequest } from "../src/app";
import { MAX_UPSTREAM_BYTES } from "../src/config";
import type { AppEnv } from "../src/config";
import { sip002SsUri, TEST_UUID, TEST_VM_TCP, vmessUri } from "./helpers";

const TEST_TOKEN = "test-token-not-a-real-secret";
const TEST_UPSTREAM_URL = "https://upstream.test/subscription";
const TEST_ENV: AppEnv = {
  ORIGIN_SUBSCRIPTION_URL: TEST_UPSTREAM_URL,
  SUBSCRIPTION_TOKEN: TEST_TOKEN,
  UPSTREAM_USER_AGENT: "v2rayN",
};
let capturedLogs: string[] = [];

function request(path: string, method = "GET"): Request {
  return new Request(`https://worker.example.invalid${path}`, { method });
}

function stubUpstream(
  body: BodyInit | null,
  init: ResponseInit = {},
): ReturnType<typeof vi.fn<typeof fetch>> {
  const mock = vi.fn<typeof fetch>(async () => new Response(body, init));
  vi.stubGlobal("fetch", mock);
  return mock;
}

async function responseCode(response: Response): Promise<string> {
  const value: unknown = await response.json();
  if (
    typeof value !== "object" ||
    value === null ||
    !("error" in value) ||
    typeof value.error !== "object" ||
    value.error === null ||
    !("code" in value.error) ||
    typeof value.error.code !== "string"
  ) {
    throw new Error("Expected a structured error response");
  }
  return value.error.code;
}

beforeEach(() => {
  capturedLogs = [];
  const capture = (...values: unknown[]): void => {
    capturedLogs.push(values.map(String).join(" "));
  };
  vi.spyOn(console, "info").mockImplementation(capture);
  vi.spyOn(console, "warn").mockImplementation(capture);
  vi.spyOn(console, "error").mockImplementation(capture);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Worker API", () => {
  it("wires the module Worker and exposes a minimal health check", async () => {
    const response = await SELF.fetch("https://worker.example.invalid/healthz");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      service: "subscription-conversion-worker",
    });
    expect(response.headers.get("content-type")).toBe(
      "application/json; charset=utf-8",
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("returns converted YAML for a valid token and only selected upstream headers", async () => {
    const upstream = stubUpstream(sip002SsUri("API Node"), {
      headers: {
        "Subscription-Userinfo": "upload=1; download=2; total=3",
        "Profile-Update-Interval": "24",
        "Set-Cookie": "private=value",
        "Access-Control-Allow-Origin": "*",
        Server: "upstream-server",
      },
    });

    const response = await handleRequest(
      request(`/sub/${TEST_TOKEN}?url=https://attacker.invalid`),
      TEST_ENV,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(
      "text/yaml; charset=utf-8",
    );
    expect(response.headers.get("content-disposition")).toBe(
      'inline; filename="subscription.yaml"',
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("subscription-userinfo")).toBe(
      "upload=1; download=2; total=3",
    );
    expect(response.headers.get("profile-update-interval")).toBe("24");
    expect(response.headers.has("set-cookie")).toBe(false);
    expect(response.headers.has("access-control-allow-origin")).toBe(false);
    expect(response.headers.has("server")).toBe(false);
    expect(await response.text()).toContain("proxy-groups:");

    expect(upstream).toHaveBeenCalledTimes(1);
    expect(String(upstream.mock.calls[0]?.[0])).toBe(TEST_UPSTREAM_URL);
    expect(upstream.mock.calls[0]?.[1]).toMatchObject({
      method: "GET",
      redirect: "manual",
    });
  });

  it("supports HEAD with GET headers and no body", async () => {
    stubUpstream(sip002SsUri(), {
      headers: { "profile-update-interval": "24" },
    });
    const response = await handleRequest(
      request(`/sub/${TEST_TOKEN}`, "HEAD"),
      TEST_ENV,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(
      "text/yaml; charset=utf-8",
    );
    expect(response.headers.get("profile-update-interval")).toBe("24");
    expect(await response.text()).toBe("");
  });

  it("returns indistinguishable JSON 404 responses for bad or missing tokens", async () => {
    const upstream = stubUpstream(sip002SsUri());
    const bad = await handleRequest(request("/sub/wrong-token"), TEST_ENV);
    const missing = await handleRequest(request("/sub/"), TEST_ENV);
    expect(bad.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(await responseCode(bad)).toBe("NOT_FOUND");
    expect(await responseCode(missing)).toBe("NOT_FOUND");
    expect(upstream).not.toHaveBeenCalled();
  });

  it("returns 405 for unsupported methods and 404 for unknown paths", async () => {
    const post = await handleRequest(
      request(`/sub/${TEST_TOKEN}`, "POST"),
      TEST_ENV,
    );
    const unknown = await handleRequest(request("/unknown"), TEST_ENV);
    expect(post.status).toBe(405);
    expect(post.headers.get("allow")).toBe("GET, HEAD");
    expect(await responseCode(post)).toBe("METHOD_NOT_ALLOWED");
    expect(unknown.status).toBe(404);
    expect(await responseCode(unknown)).toBe("NOT_FOUND");
  });

  it("follows a bounded HTTPS redirect", async () => {
    const upstream = vi.fn<typeof fetch>(async (input) => {
      if (String(input) === TEST_UPSTREAM_URL) {
        return new Response("redirect", {
          status: 302,
          headers: { Location: "https://redirect.example.invalid/final" },
        });
      }
      return new Response(sip002SsUri("Redirected"));
    });
    vi.stubGlobal("fetch", upstream);

    const response = await handleRequest(
      request(`/sub/${TEST_TOKEN}`),
      TEST_ENV,
    );
    expect(response.status).toBe(200);
    expect(upstream).toHaveBeenCalledTimes(2);
  });

  it("rejects a redirect that downgrades to HTTP", async () => {
    stubUpstream("redirect", {
      status: 302,
      headers: { Location: "http://redirect.example.invalid/final" },
    });
    const response = await handleRequest(
      request(`/sub/${TEST_TOKEN}`),
      TEST_ENV,
    );
    expect(response.status).toBe(502);
    expect(await responseCode(response)).toBe("UPSTREAM_INVALID_URL");
  });

  it("maps upstream failures and oversized responses to safe errors", async () => {
    stubUpstream("upstream body must not escape", { status: 500 });
    const failed = await handleRequest(request(`/sub/${TEST_TOKEN}`), TEST_ENV);
    expect(failed.status).toBe(502);
    expect(await responseCode(failed)).toBe("UPSTREAM_HTTP_ERROR");

    stubUpstream(null, {
      headers: { "Content-Length": String(MAX_UPSTREAM_BYTES + 1) },
    });
    const oversized = await handleRequest(
      request(`/sub/${TEST_TOKEN}`),
      TEST_ENV,
    );
    expect(oversized.status).toBe(502);
    expect(await responseCode(oversized)).toBe("UPSTREAM_TOO_LARGE");
  });

  it("enforces the size limit while streaming without Content-Length", async () => {
    const chunk = new Uint8Array(MAX_UPSTREAM_BYTES + 1);
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(chunk);
        controller.close();
      },
    });
    stubUpstream(body);
    const response = await handleRequest(
      request(`/sub/${TEST_TOKEN}`),
      TEST_ENV,
    );
    expect(response.status).toBe(502);
    expect(await responseCode(response)).toBe("UPSTREAM_TOO_LARGE");
  });

  it("returns 422 for invalid subscriptions", async () => {
    stubUpstream("ordinary text that is not a subscription");
    const response = await handleRequest(
      request(`/sub/${TEST_TOKEN}`),
      TEST_ENV,
    );
    expect(response.status).toBe(422);
    expect(await responseCode(response)).toBe("INVALID_SUBSCRIPTION");
  });

  it("aborts an upstream fetch after the configured timeout", async () => {
    vi.useFakeTimers();
    const pendingFetch = vi.fn<typeof fetch>(
      (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            "abort",
            () => reject(new DOMException("Aborted", "AbortError")),
            { once: true },
          );
        }),
    );
    vi.stubGlobal("fetch", pendingFetch);

    const responsePromise = handleRequest(
      request(`/sub/${TEST_TOKEN}`),
      TEST_ENV,
    );
    await vi.advanceTimersByTimeAsync(10_001);
    const response = await responsePromise;
    expect(response.status).toBe(504);
    expect(await responseCode(response)).toBe("UPSTREAM_TIMEOUT");
  });

  it("never includes secrets or node credentials in errors or structured logs", async () => {
    const source = [
      sip002SsUri("Logged"),
      vmessUri({ ...TEST_VM_TCP, id: TEST_UUID }),
      "ss://invalid",
    ].join("\n");
    stubUpstream(source);
    const response = await handleRequest(
      request(`/sub/${TEST_TOKEN}`),
      TEST_ENV,
    );
    expect(response.status).toBe(200);

    const logged = capturedLogs.join("\n");
    expect(logged).toContain("subscription_converted");
    expect(logged).not.toContain(TEST_TOKEN);
    expect(logged).not.toContain(TEST_UPSTREAM_URL);
    expect(logged).not.toContain("test-password");
    expect(logged).not.toContain(TEST_UUID);
    expect(logged).not.toContain("ss://");
    expect(logged).not.toContain("vmess://");

    const bad = await handleRequest(request("/sub/wrong-token"), TEST_ENV);
    const badBody = await bad.text();
    expect(badBody).not.toContain(TEST_TOKEN);
    expect(badBody).not.toContain(TEST_UPSTREAM_URL);
  });
});
