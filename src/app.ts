import { loadConfig, SERVICE_NAME, type AppEnv } from "./config";
import { AppError, normalizeError } from "./errors";
import { logConversion, logInvalidNode, logRequestError } from "./logging";
import { tokenMatches } from "./security/token";
import { convertSubscription } from "./subscription/convert";
import { fetchSubscription } from "./upstream/fetch-subscription";

const JSON_CONTENT_TYPE = "application/json; charset=utf-8";
const YAML_CONTENT_TYPE = "text/yaml; charset=utf-8";

export async function handleRequest(
  request: Request,
  env: AppEnv,
): Promise<Response> {
  const requestId = crypto.randomUUID();
  const startedAt = Date.now();
  const isHead = request.method === "HEAD";

  try {
    if (request.method !== "GET" && request.method !== "HEAD") {
      throw new AppError("METHOD_NOT_ALLOWED", 405);
    }

    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/healthz") {
      return jsonResponse({ ok: true, service: SERVICE_NAME }, 200);
    }

    const candidateToken = extractSubscriptionToken(url.pathname);
    if (candidateToken === null) {
      throw new AppError("NOT_FOUND", 404);
    }

    const config = loadConfig(env);
    if (!(await tokenMatches(candidateToken, config.subscriptionToken))) {
      throw new AppError("NOT_FOUND", 404);
    }

    const upstream = await fetchSubscription(config);
    const conversion = convertSubscription(upstream.body);
    for (const invalidNode of conversion.stats.invalid) {
      logInvalidNode(requestId, invalidNode.line, invalidNode.reasonCode);
    }

    logConversion({
      event: "subscription_converted",
      requestId,
      format: conversion.stats.format,
      totalLines: conversion.stats.totalLines,
      validNodes: conversion.stats.validNodes,
      invalidNodes: conversion.stats.invalidNodes,
      protocolCounts: conversion.stats.protocolCounts,
      durationMs: Date.now() - startedAt,
    });

    const headers = subscriptionHeaders(upstream.headers);
    return new Response(isHead ? null : conversion.yaml, {
      status: 200,
      headers,
    });
  } catch (error: unknown) {
    const normalized = normalizeError(error);
    logRequestError(requestId, normalized.code, Date.now() - startedAt);
    return errorResponse(normalized, requestId, isHead);
  }
}

function extractSubscriptionToken(pathname: string): string | null {
  const prefix = "/sub/";
  if (!pathname.startsWith(prefix)) {
    return null;
  }
  const token = pathname.slice(prefix.length);
  return token !== "" && !token.includes("/") ? token : null;
}

function subscriptionHeaders(upstreamHeaders: Headers): Headers {
  const headers = new Headers({
    "Content-Type": YAML_CONTENT_TYPE,
    "Content-Disposition": 'inline; filename="subscription.yaml"',
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  for (const name of [
    "subscription-userinfo",
    "profile-update-interval",
  ] as const) {
    const value = upstreamHeaders.get(name);
    if (value) {
      headers.set(name, value);
    }
  }
  return headers;
}

function jsonResponse(
  value: unknown,
  status: number,
  additionalHeaders?: HeadersInit,
): Response {
  const headers = new Headers(additionalHeaders);
  headers.set("Content-Type", JSON_CONTENT_TYPE);
  headers.set("Cache-Control", "no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(JSON.stringify(value), { status, headers });
}

function errorResponse(
  error: AppError,
  requestId: string,
  head: boolean,
): Response {
  const headers = new Headers();
  if (error.status === 405) {
    headers.set("Allow", "GET, HEAD");
  }
  const payload = {
    error: {
      code: error.code,
      message: error.message,
      requestId,
    },
  };
  if (!head) {
    return jsonResponse(payload, error.status, headers);
  }
  headers.set("Content-Type", JSON_CONTENT_TYPE);
  headers.set("Cache-Control", "no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(null, { status: error.status, headers });
}
