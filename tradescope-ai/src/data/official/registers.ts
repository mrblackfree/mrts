/**
 * Which official register records belong to which partner — read by the weekly data sync (scripts/registers.mjs).
 *
 * PH_FDA: the Philippine FDA verification portal is searched with `query`; only records whose registered name is one
 * of `names` count (exactly, or as the start of a longer registered name). `licences`: which licences to operate to
 * read (food, cosmetics). `products`: a pattern for the partner's own product registrations (CPR) of this trade.
 * `link`: why the registrant is this partner, when the names differ (a brand owner, an operating company).
 *
 * Korean partners need no entry: their DART filing page (`registry` in the product data) names the company, and the
 * sync reads its DART company overview from there.
 */
export interface PhFdaSpec {
  query: string;
  names: string[];
  licences?: Array<'food' | 'cosmetics'>;
  products?: string;
  link?: string;
}

const BEEGGYMEN = {
  query: 'Beeggymen',
  names: ['BEEGGYMEN INCORPORATED', 'BEEGGYMEN TRADE CENTER'],
  link: 'freshcocebu.com names Beeggymen Trade Center as the company behind Freshco; FDA lists the FRESHCO brand under Beeggymen',
};
const SUPERVALUE = {
  query: 'Supervalue',
  names: ['SUPERVALUE INC'],
  link: 'SM Supermarket stores are licensed under Supervalue, Inc. (FDA store records at SM malls; head office at SM Retail Headquarters, Mall of Asia)',
};
const PUREGOLD = { query: 'Puregold', names: ['PUREGOLD PRICE CLUB INC'] };
const ROBINSONS = {
  query: "Robinson's Supermarket",
  names: ["ROBINSON'S SUPERMARKET CORPORATION"],
  link: 'Robinsons Retail’s supermarket arm, registered as Robinson’s Supermarket Corporation (doing business as Robinsons Supermarket, Go Mart, Easymart …)',
};

export const PH_FDA: Record<string, PhFdaSpec> = {
  // banana chips — PH sellers
  'freshco-cebu': { ...BEEGGYMEN, products: 'BANANA' },
  'sees-international': { query: "See's International", names: ["SEE'S INTERNATIONAL FOOD MANUFACTURING CORPORATION"], products: 'BANANA' },
  'four-seasons-fruits': { query: 'Four Seasons Fruits', names: ['FOUR SEASONS FRUITS CORPORATION'], products: 'BANANA' },
  'three-sisters': { query: 'THREE SISTERS', names: ['THREE SISTERS HOME MADE BANANA CHIPS'], products: 'BANANA' },
  // dried mango
  '7d-food': { query: 'FPD Food', names: ['FPD FOOD INTERNATIONAL INC'], products: 'MANGO' },
  'freshco-cebu-mango': { ...BEEGGYMEN, products: 'MANGO' },
  // coconut oil
  'franklin-baker': { query: 'Franklin Baker', names: ['FRANKLIN BAKER COMPANY OF THE PHILIPPINES', 'FRANKLIN BAKER INCORPORATED'], products: 'COCONUT OIL' },
  'peter-paul': { query: 'Peter Paul Philippine', names: ['PETER PAUL PHILIPPINE CORPORATION'], products: 'COCONUT OIL' },
  // seasoned laver — PH buyers
  'sm-markets': SUPERVALUE,
  'pk-oriental': { query: 'PK Oriental', names: ['PK ORIENTAL TRADING INC'] },
  'metro-retail': { query: 'Metro Retail', names: ['METRO RETAIL STORES GROUP INC'] },
  puregold: PUREGOLD,
  // K-beauty — PH buyers: only a cosmetics licence counts (a food LTO says nothing about selling cosmetics)
  // no cosmetics LTO is listed under this name, but Watsons files cosmetic product notifications (CPN) in its own name,
  // which only a licensed cosmetics importer/distributor can do — those count
  'watsons-ph': { query: 'Watsons', names: ['WATSONS PERSONAL CARE STORES (PHILIPPINES) INC'], licences: ['cosmetics'], products: '.' },
  'robinsons-retail': { ...ROBINSONS, licences: ['cosmetics'] },
  // instant ramen — PH buyers
  'puregold-ramen': PUREGOLD,
  'sm-markets-ramen': SUPERVALUE,
  'robinsons-ramen': ROBINSONS,
  snr: {
    query: 'Kareila',
    names: ['KAREILA MANAGEMENT CORPORATION'],
    link: 'S&R Membership Shopping is operated by Kareila Management Corporation (Puregold group); FDA lists it at the S&R warehouse addresses',
  },
  fdi: { query: 'Federated Distributors', names: ['FEDERATED DISTRIBUTORS INC'] },
};
