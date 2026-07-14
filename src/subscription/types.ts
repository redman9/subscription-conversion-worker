import type { MihomoProxy } from "../mihomo/types";

export type SubscriptionFormat =
  "mihomo-yaml" | "base64-uri-list" | "plain-uri-list";

export interface InvalidNode {
  readonly line: number;
  readonly reasonCode: string;
}

export interface ConversionStats {
  readonly format: SubscriptionFormat;
  readonly totalLines: number;
  readonly validNodes: number;
  readonly invalidNodes: number;
  readonly protocolCounts: Readonly<Record<string, number>>;
  readonly invalid: readonly InvalidNode[];
}

export type ConversionResult =
  | Readonly<{
      kind: "passthrough";
      yaml: string;
      stats: ConversionStats;
    }>
  | Readonly<{
      kind: "converted";
      yaml: string;
      proxies: readonly MihomoProxy[];
      stats: ConversionStats;
    }>;

export type ParseResult =
  | Readonly<{ ok: true; proxy: MihomoProxy }>
  | Readonly<{ ok: false; reasonCode: string }>;
