export interface LawSpec {
  url: string;
  fragments?: string[];
  sha256?: string;
}
export interface LawSpecResult {
  url: string;
  kind: 'law' | 'file' | 'page' | 'none';
  ok: boolean;
  transient?: boolean;
  seq?: string;
  effective?: string;
  version?: string;
  found?: number;
  total?: number;
  missing?: string[];
  sha256?: string;
  bytes?: number;
  error?: string;
}
export type Getter = (url: string, opts: { binary?: boolean; accept?: string; timeoutMs?: number }) => Promise<{ status: number; text?: string; buf?: Buffer; error?: string }>;
export declare function normalizeLawText(s: string): string;
export declare function htmlText(html: string): string;
export declare function parseArticle(label: string): { jo: number; br: number } | null;
export declare function parseLawUrl(url: string): { kind: 'law' | 'admrule'; name: string; article?: string } | null;
export declare function parseLawPage(html: string, kind: 'law' | 'admrule'): { seq: string; efYd?: string; notice?: string; title?: string } | null;
export declare function parseVersionLine(bodyText: string): string | undefined;
export declare function articleText(bodyText: string, label: string): string;
export declare function missingFragments(text: string, fragments: string[]): string[];
export declare function sha256(buf: Buffer): string;
export declare function checkLawSpec(spec: LawSpec, get: Getter, cache?: Map<string, string>): Promise<LawSpecResult>;
