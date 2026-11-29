import type { Server } from 'node:http';

export interface HomeRelayConfig {
  gatewayUrl: string;
  gatewayKey: string;
  relaySecret: string;
  models: string[];
  port: number;
  ssh: { host: string; port?: number; key: string; socket: string } | null;
}
export declare function loadConfig(file: string): HomeRelayConfig;
export declare function createRelay(cfg: HomeRelayConfig, opts?: { log?: (line: string) => void }): Server;
export declare function retryDelay(failures: number, random?: () => number): number;
