import {
  MAX_REDIRECTS,
  MAX_UPSTREAM_BYTES,
  UPSTREAM_TIMEOUT_MS,
  type AppConfig,
} from "../config";
import { AppError } from "../errors";

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const PASSTHROUGH_HEADERS = [
  "subscription-userinfo",
  "profile-update-interval",
] as const;

export interface UpstreamSubscription {
  readonly body: string;
  readonly headers: Headers;
}

export async function fetchSubscription(
  config: AppConfig,
): Promise<UpstreamSubscription> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    const response = await fetchWithRedirects(
      config.subscriptionUrl,
      config.upstreamUserAgent,
      controller.signal,
    );
    if (!response.ok) {
      throw new AppError("UPSTREAM_HTTP_ERROR", 502);
    }

    const body = await readBoundedText(response, MAX_UPSTREAM_BYTES);
    return { body, headers: pickSubscriptionHeaders(response.headers) };
  } catch (error: unknown) {
    if (error instanceof AppError) {
      throw error;
    }
    if (
      controller.signal.aborted ||
      (error instanceof Error && error.name === "AbortError")
    ) {
      throw new AppError("UPSTREAM_TIMEOUT", 504, { cause: error });
    }
    throw new AppError("UPSTREAM_HTTP_ERROR", 502, { cause: error });
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchWithRedirects(
  initialUrl: URL,
  userAgent: string,
  signal: AbortSignal,
): Promise<Response> {
  let currentUrl = new URL(initialUrl);
  const visited = new Set<string>();

  for (
    let redirectCount = 0;
    redirectCount <= MAX_REDIRECTS;
    redirectCount += 1
  ) {
    validateHttpsUrl(currentUrl);
    if (visited.has(currentUrl.href)) {
      throw new AppError("UPSTREAM_HTTP_ERROR", 502);
    }
    visited.add(currentUrl.href);

    const response = await fetch(currentUrl, {
      method: "GET",
      headers: {
        Accept: "text/yaml, text/plain;q=0.9, */*;q=0.1",
        "User-Agent": userAgent,
      },
      redirect: "manual",
      signal,
    });

    if (!REDIRECT_STATUSES.has(response.status)) {
      return response;
    }
    await response.body?.cancel();
    if (redirectCount === MAX_REDIRECTS) {
      throw new AppError("UPSTREAM_HTTP_ERROR", 502);
    }

    const location = response.headers.get("location");
    if (!location) {
      throw new AppError("UPSTREAM_HTTP_ERROR", 502);
    }
    let redirected: URL;
    try {
      redirected = new URL(location, currentUrl);
    } catch {
      throw new AppError("UPSTREAM_INVALID_URL", 502);
    }
    validateHttpsUrl(redirected);
    currentUrl = redirected;
  }

  throw new AppError("UPSTREAM_HTTP_ERROR", 502);
}

function validateHttpsUrl(url: URL): void {
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "") {
    throw new AppError("UPSTREAM_INVALID_URL", 502);
  }
}

async function readBoundedText(
  response: Response,
  maximumBytes: number,
): Promise<string> {
  const declaredLength = response.headers.get("content-length");
  if (declaredLength !== null && /^\d+$/u.test(declaredLength)) {
    const parsedLength = Number(declaredLength);
    if (!Number.isSafeInteger(parsedLength) || parsedLength > maximumBytes) {
      await response.body?.cancel();
      throw new AppError("UPSTREAM_TOO_LARGE", 502);
    }
  }

  if (response.body === null) {
    return "";
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      totalBytes += value.byteLength;
      if (totalBytes > maximumBytes) {
        await reader.cancel();
        throw new AppError("UPSTREAM_TOO_LARGE", 502);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(
      bytes,
    );
  } catch (error: unknown) {
    throw new AppError("INVALID_SUBSCRIPTION", 422, { cause: error });
  }
}

function pickSubscriptionHeaders(upstream: Headers): Headers {
  const selected = new Headers();
  for (const name of PASSTHROUGH_HEADERS) {
    const value = upstream.get(name);
    if (value && value.length <= 1024) {
      selected.set(name, value);
    }
  }
  return selected;
}
