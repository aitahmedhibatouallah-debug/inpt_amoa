import assert from "node:assert/strict";
import { test } from "node:test";
import { looksLikeApi } from "../src/lib/direct.ts";
import { catalogueProducts, isCatalogue } from "../src/lib/products.ts";
import { allowedBy } from "../src/lib/robots.ts";
import { isOn } from "../src/lib/url.ts";

test("robots.txt is followed", () => {
  const r = "User-agent: Bot\nDisallow: /\n\nUser-agent: *\nAllow: /\nDisallow: /wp-json/ # private\nDisallow: /*/cart\nDisallow: /*.pdf$\nAllow: /wp-json/public";
  assert.deepEqual(["/products.json?limit=250", "/wp-json/x", "/wp-json/public/1", "/fr/cart", "/a.pdf", "/a.pdf?x"].map((p) => allowedBy(r, p)), [true, false, true, false, false, true]);
  assert.ok(allowedBy("", "/x") && !allowedBy("User-agent: *\nDisallow: /", "/x") && allowedBy("User-agent: *\nDisallow:", "/x"));
  assert.ok(!allowedBy("User-agent: *\nUser-agent: Bot\nDisallow: /", "/x"));
});
test("data addresses are told from pages", () => {
  assert.deepEqual(["https://x.test/a.json?p=1", "https://x.test/api/v1/items", "https://api-x.test/", "https://x.test/pages/apical"].map(looksLikeApi), [true, true, false, false]);
});
test("a product list gives the lowest price with its proof", () => {
  const text = JSON.stringify({ products: [
    { title: "Ours & Chat", handle: "ours", variants: [{ price: "99.00", compare_at_price: null }, { price: "79.50", compare_at_price: "100.00" }] },
    { title: "Gratuit", handle: "free", variants: [{ price: "0.00", compare_at_price: null }] }, { title: "Vide", handle: "none", variants: [] }] });
  assert.ok(isCatalogue(text) && !isCatalogue("# Page"));
  const [p, ...others] = catalogueProducts(text, "https://x.test/products.json?limit=250&page=1", "MAD");
  assert.equal(others.length, 0);
  assert.deepEqual([p.key, p.name, p.price, p.oldPrice, p.currency, p.link], ["/products/ours", "Ours & Chat", 79.5, 100, "MAD", "https://x.test/products/ours"]);
  assert.ok(p.quote.split(" … ").every((x) => text.includes(x)));
});
test("products of another website are not the company's own", () => {
  assert.deepEqual(["https://www.shop.test/a", "https://fr.shop.test/a", "https://market.test/shop.test", "https://myshop.test/"].map((u) => isOn(u, "shop.test")), [true, true, false, false]);
});
