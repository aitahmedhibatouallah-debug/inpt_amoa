// Reads public JSON addresses without Firecrawl. It says who it is, follows robots.txt, and stops when a site refuses.
import { allowedBy } from "./robots.ts";
import { publicUrl } from "./url.ts";

const AGENT = "competitor-app/1.0 (local price comparison)", SECONDS = 20, MOST = 8_000_000, HOPS = 3;
export const CATALOGUE_PAGES = 4, PER_PAGE = 250;

/** Each address, also after a redirection, must be public. */
async function get(address: string): Promise<{ status: number; type: string; text: string; url: string }> {
  let url = await publicUrl(address);
  for (let hop = 0; ; hop++) {
    const r = await fetch(url, { redirect: "manual", headers: { "User-Agent": AGENT }, signal: AbortSignal.timeout(SECONDS * 1000) });
    const to = r.status >= 300 && r.status < 400 ? r.headers.get("location") : null;
    if (to) {
      if (hop >= HOPS) throw new Error(`${address} redirects too many times`);
      url = await publicUrl(new URL(to, url).href);
      continue;
    }
    const parts: Uint8Array[] = [];
    let size = 0;
    if (r.body) for await (const part of r.body as unknown as AsyncIterable<Uint8Array>) {
      size += part.length;
      if (size > MOST) throw new Error(`${address} is larger than ${MOST / 1_000_000} MB`);
      parts.push(part);
    }
    return { status: r.status, type: r.headers.get("content-type") ?? "", text: Buffer.concat(parts).toString("utf8"), url };
  }
}

async function mayRead(address: string): Promise<boolean> {
  const url = new URL(address), robots = await get(`${url.origin}/robots.txt`);
  if (robots.status >= 500 || robots.status === 429) return false; // the site cannot say yes now
  return robots.status >= 400 || allowedBy(robots.text, url.pathname + url.search);
}

/** Addresses that return data, not a web page. */
export const looksLikeApi = (url: string) => /\.json$|\/(api|wp-json|graphql)(\/|$)/i.test(new URL(url).pathname);

/** A public JSON address as text with 1 field per line, so that a quote can prove a value. */
export async function readJson(address: string): Promise<string> {
  if (!(await mayRead(address))) throw new Error(`${address} may not be read by programs (robots.txt)`);
  const r = await get(address);
  if (r.status === 401 || r.status === 403) throw new Error(`${address} needs a key or a login (error ${r.status})`);
  if (r.status >= 400) throw new Error(`${address} answered with error ${r.status}`);
  try {
    return JSON.stringify(JSON.parse(r.text), null, 1);
  } catch {
    throw new Error(`${address} does not return JSON (it returns ${r.type || "an unknown type"})`);
  }
}

type Variant = { price?: unknown; compare_at_price?: unknown; available?: unknown };
type Listed = { title?: unknown; handle?: unknown; product_type?: unknown; variants?: Variant[] };

/** The public product list of a shop, 1 text per page read. null if the shop has none. Descriptions and pictures are left out. */
export async function readCatalogue(site: string): Promise<{ url: string; text: string }[] | null> {
  const origin = new URL(site).origin, pages: { url: string; text: string }[] = [];
  for (let n = 1; n <= CATALOGUE_PAGES; n++) {
    const url = `${origin}/products.json?limit=${PER_PAGE}&page=${n}`;
    if (n === 1 && !(await mayRead(url))) return null;
    const r = await get(url);
    if (r.status === 429) throw new Error("the site asked to slow down");
    if (r.status >= 400 || !/json/i.test(r.type)) return n === 1 ? null : pages;
    let products: Listed[] | undefined;
    try { products = (JSON.parse(r.text) as { products?: Listed[] }).products; } catch { return n === 1 ? null : pages; }
    if (!Array.isArray(products) || !products.length) return n === 1 ? null : pages;
    pages.push({ url, text: JSON.stringify({ products: products.map((p) => ({ title: p.title, handle: p.handle, product_type: p.product_type,
      variants: (p.variants ?? []).map((v) => ({ price: v.price, compare_at_price: v.compare_at_price, available: v.available })) })) }) });
    if (products.length < PER_PAGE) break;
    await new Promise((done) => setTimeout(done, 1000)); // gently
  }
  return pages;
}
