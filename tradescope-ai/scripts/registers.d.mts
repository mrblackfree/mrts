import type { Getter } from './laws.mjs';

export interface FdaRecordOut {
  id: string;
  kind: 'food' | 'cosmetics';
  name?: string;
  activity?: string;
  product?: string;
  brand?: string;
  company?: string;
  validUntil?: string;
  cancelled: boolean;
}
export interface FdaSpecIn {
  query: string;
  names: string[];
  licences?: Array<'food' | 'cosmetics'>;
  products?: string;
}
export declare const FDA_SEARCH: string;
export declare function normName(s: string): string;
export declare function fdaDate(s: string): string | undefined;
export declare function pickFdaRecords(json: unknown, spec: FdaSpecIn): { lto: FdaRecordOut[]; ltoTotal: number; cpr: FdaRecordOut[]; cprTotal: number };
export declare function parseDartFiling(html: string): { corpCode: string; title?: string } | null;
export declare function parseDartCompany(html: string): Record<string, string> | null;
export declare function siteHost(s: string): string | undefined;
export declare function parsePseCompany(html: string): { name: string; sector?: string; subsector?: string; incorporated?: string; address?: string; website?: string } | null;
export declare function checkPse(url: string, get: Getter): Promise<{ name?: string; incorporated?: string; website?: string; error?: string } & Record<string, string | undefined>>;
export declare function checkFda(spec: FdaSpecIn, get: Getter): Promise<{ error?: string; lto?: FdaRecordOut[]; cpr?: FdaRecordOut[]; cprTotal?: number }>;
export declare function checkDart(filingUrl: string, get: Getter): Promise<Record<string, string | undefined> & { error?: string }>;
