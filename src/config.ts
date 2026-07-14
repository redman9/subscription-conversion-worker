import { AppError } from "./errors";

export const SERVICE_NAME = "subscription-conversion-worker";
export const DEFAULT_UPSTREAM_USER_AGENT = "v2rayN";
export const UPSTREAM_TIMEOUT_MS = 10_000;
export const MAX_UPSTREAM_BYTES = 2 * 1024 * 1024;
export const MAX_REDIRECTS = 3;

/**
 * Regular Worker secrets are intentionally absent from wrangler.jsonc. This
 * augments Wrangler's generated Env without replacing or hand-writing it.
 */
export type AppEnv = Env &
  Readonly<{
    ORIGIN_SUBSCRIPTION_URL: string;
    SUBSCRIPTION_TOKEN: string;
    UPSTREAM_USER_AGENT?: string;
  }>;

export interface AppConfig {
  readonly subscriptionUrl: URL;
  readonly subscriptionToken: string;
  readonly upstreamUserAgent: string;
}

export function loadConfig(env: AppEnv): AppConfig {
  const rawUrl = env.ORIGIN_SUBSCRIPTION_URL?.trim();
  const token = env.SUBSCRIPTION_TOKEN?.trim();

  if (!rawUrl || !token) {
    throw new AppError("CONFIG_ERROR", 500);
  }

  let subscriptionUrl: URL;
  try {
    subscriptionUrl = new URL(rawUrl);
  } catch {
    throw new AppError("CONFIG_ERROR", 500);
  }

  if (
    subscriptionUrl.protocol !== "https:" ||
    subscriptionUrl.username !== "" ||
    subscriptionUrl.password !== ""
  ) {
    throw new AppError("CONFIG_ERROR", 500);
  }

  return {
    subscriptionUrl,
    subscriptionToken: token,
    upstreamUserAgent:
      env.UPSTREAM_USER_AGENT?.trim() || DEFAULT_UPSTREAM_USER_AGENT,
  };
}
