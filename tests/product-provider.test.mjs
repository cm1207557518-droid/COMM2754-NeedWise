import test from "node:test";
import assert from "node:assert/strict";
import { isValidGTIN, lookupPublicProduct, parsePublicProduct } from "../src/product-provider.js";

const barcode = "3600550578041";
const payload = () => ({ code: barcode, status: 1, product: { code: barcode, product_name: "Test wash", brands: "Label Brand", quantity: "2 x 250 ml", ingredients_text: "Aqua, Glycerin", labels_tags: [] } });
const response = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

test("GTIN retains leading zeros and rejects invalid checksums and identifiers", () => {
  assert.equal(isValidGTIN(barcode), true);
  assert.equal(isValidGTIN("0036000291452"), true);
  for (const value of ["DEMO-01", " " + barcode, barcode + " ", "3600550578042", Number(barcode), null]) assert.equal(isValidGTIN(value), false);
});

test("public label data is a bounded draft without a price or completeness assumption", () => {
  assert.deepEqual(parsePublicProduct(payload(), barcode, "open-beauty-facts"), {
    barcode, name: "Test wash", brand: "Label Brand", quantity: "2 x 250 ml", pack: 500, unit: "ml", ingredients: ["Aqua", "Glycerin"], fragrance: "unknown", source: "open-beauty-facts",
  });
});

test("unknown quantities are not guessed and explicit fragrance overrides a free-from label", () => {
  const data = payload();
  data.product.quantity = "family size";
  data.product.ingredients_text = "Aqua, Parfum";
  data.product.labels_tags = ["en:fragrance-free"];
  const result = parsePublicProduct(data, barcode, "open-beauty-facts");
  assert.equal(result.pack, null);
  assert.equal(result.unit, null);
  assert.equal(result.fragrance, "yes");
});

test("wrong codes and malformed success records are rejected rather than saved", () => {
  const wrong = payload(); wrong.product.code = "4006381333931";
  assert.throws(() => parsePublicProduct(wrong, barcode, "open-beauty-facts"), (error) => error.code === "INVALID_RESPONSE");
  const invalid = payload(); invalid.status = "1";
  assert.throws(() => parsePublicProduct(invalid, barcode, "open-beauty-facts"), (error) => error.code === "INVALID_RESPONSE");
});

test("public lookup sends only a barcode to fixed origins without credentials or redirects", async () => {
  const calls = [];
  const result = await lookupPublicProduct(barcode, { fetchImpl: async (url, options) => { calls.push({ url, options }); return response(payload()); } });
  assert.equal(result.pack, 500);
  assert.equal(calls.length, 1);
  assert.equal(new URL(calls[0].url).origin, "https://world.openbeautyfacts.org");
  assert.equal(calls[0].options.credentials, "omit");
  assert.equal(calls[0].options.redirect, "error");
  assert.equal(calls[0].options.body, undefined);
  assert.equal(calls[0].options.headers?.Authorization, undefined);
});

test("only a validated not-found record can try the alternate provider", async () => {
  const calls = [];
  const result = await lookupPublicProduct(barcode, { fetchImpl: async (url) => { calls.push(url); return calls.length === 1 ? response({ code: barcode, status: 0 }, 404) : response(payload()); } });
  assert.equal(calls.length, 2);
  assert.equal(new URL(calls[1]).origin, "https://world.openproductsfacts.org");
  assert.equal(result.source, "open-products-facts");
});

test("network, invalid JSON and unexpected content do not silently fall back", async () => {
  for (const fetchImpl of [async () => { throw new TypeError("offline"); }, async () => new Response("not json", { headers: { "content-type": "application/json" } }), async () => new Response("<html></html>", { headers: { "content-type": "text/html" } })]) {
    let calls = 0;
    await assert.rejects(lookupPublicProduct(barcode, { fetchImpl: (...args) => { calls++; return fetchImpl(...args); } }));
    assert.equal(calls, 1);
  }
});

test("cancelling an outstanding public lookup ignores a provider that resolves late", async () => {
  const controller = new AbortController();
  let finish;
  const promise = lookupPublicProduct(barcode, { signal: controller.signal, fetchImpl: () => new Promise((resolve) => { finish = resolve; }) });
  const rejected = assert.rejects(promise, (error) => error.name === "AbortError");
  controller.abort();
  finish(response(payload()));
  await rejected;
});
