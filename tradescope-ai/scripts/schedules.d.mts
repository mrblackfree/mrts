import type { Getter } from './laws.mjs';

export declare function getLargeHeaders(url: string, opts?: { userAgent?: string; timeoutMs?: number; redirects?: number }): Promise<{ status: number; text: string; error?: string }>;
export declare function parseMaerskStops(html: string): Array<{ port: string; days: number }>;
export declare function loopTransits(stops: Array<{ port: string; days: number }>, from: string, to: string): number[];
export declare function checkSchedule(
  lane: { url: string; stops: [string, string]; transitDays: number },
  get: Getter,
): Promise<{ error?: string; transient?: boolean; transits: number[]; ports?: string[]; ok?: boolean }>;
