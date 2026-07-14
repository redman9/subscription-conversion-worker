export type PluginOptionValue = string | boolean;

export interface ShadowsocksProxy {
  readonly name: string;
  readonly type: "ss";
  readonly server: string;
  readonly port: number;
  readonly cipher: string;
  readonly password: string;
  readonly udp: true;
  readonly plugin?: "obfs" | "v2ray-plugin";
  readonly "plugin-opts"?: Readonly<Record<string, PluginOptionValue>>;
}

export interface VmessProxy {
  readonly name: string;
  readonly type: "vmess";
  readonly server: string;
  readonly port: number;
  readonly uuid: string;
  readonly alterId: number;
  readonly cipher: string;
  readonly udp: true;
  readonly tls?: true;
  readonly servername?: string;
  readonly alpn?: readonly string[];
  readonly fingerprint?: string;
  readonly "client-fingerprint"?: string;
  readonly network: "tcp" | "ws" | "grpc";
  readonly "ws-opts"?: Readonly<{
    path?: string;
    headers?: Readonly<{ Host: string }>;
  }>;
  readonly "grpc-opts"?: Readonly<{
    "grpc-service-name": string;
  }>;
}

export type MihomoProxy = ShadowsocksProxy | VmessProxy;
