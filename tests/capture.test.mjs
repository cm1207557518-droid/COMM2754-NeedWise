import { test } from "node:test";
import assert from "node:assert/strict";
import { setImmediate as tick } from "node:timers/promises";
import { JSDOM } from "jsdom";
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { parseReceiptText, parseRoutineSentence } from "../src/capture.js";
import { renderReceiptReview } from "../src/capture-view.js";

const categories = [
  { id: "soap", name: "Hand wash", unit: "ml" },
  { id: "paper", name: "Toilet paper", unit: "rolls" },
  { id: "laundry", name: "Laundry detergent", unit: "ml" },
];
const products = [
  {
    id: "soap-1",
    category: "soap",
    name: "Plain Hand Wash",
    pack: 300,
    price: 250,
  },
];
const today = "2026-12-07";

test("receipt lines produce reviewable purchases while totals, payment and discounts stay out", () => {
  const rows = parseReceiptText(
    "SHOP\n07/12/2026\nHand wash 250 ml £2.50\n2 x Toilet paper 4 rolls £4.40\nTOTAL £6.90\nVAT 20% 1.15\nVISA ****1234 6.90\nDiscount -1.00",
    products,
    categories,
    today,
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[0].categoryId, "soap");
  assert.equal(rows[0].pack, 250);
  assert.equal(rows[0].totalCost, 250);
  assert.equal(rows[1].count, 2);
  assert.equal(rows[1].pack, 4);
  assert.equal(rows[1].totalCost, 440);
  assert.equal(rows[1].unitPrice, 220);
  assert.equal(rows[0].date, today);
  assert.ok(rows.every((row) => row.needsReview.length > 0));
  assert.equal(
    parseReceiptText(
      "Hand wash 250 ml £2.50\nHand wash 250 ml -2.50\nRefund 2.50",
      products,
      categories,
      today,
    ).length,
    1,
  );
});

test("exact local products can suggest their pack but unknown pack and foreign currency remain unresolved", () => {
  const [saved, unknown, foreign] = parseReceiptText(
    "Plain Hand Wash £2.50\nMystery cleaner £1.20\n洗衣液 1 升 ¥28.00",
    products,
    categories,
    today,
  );
  assert.equal(saved.productId, "soap-1");
  assert.equal(saved.pack, 300);
  assert.equal(unknown.categoryId, "");
  assert.equal(unknown.pack, undefined);
  assert.equal(foreign.categoryId, "laundry");
  assert.equal(foreign.pack, 1000);
  assert.equal(foreign.totalCost, undefined);
  assert.match(foreign.needsReview.join(" "), /non-GBP/);
});

test("mismatched saved pack sizes are flagged, and empty or unstructured text is not invented into stock", () => {
  const [row] = parseReceiptText(
    "Plain Hand Wash 500 ml £2.50",
    products,
    categories,
    today,
  );
  assert.equal(row.productId, undefined);
  assert.equal(row.pack, 500);
  assert.match(row.needsReview.join(" "), /differs/);
  assert.throws(
    () =>
      parseReceiptText("THANK YOU\nTOTAL 5.00", products, categories, today),
    /No product lines/,
  );
  assert.throws(() => parseReceiptText(""), /Paste or read/);
});

test("receipt review escapes source text, keeps unknown rows unselected and requires confirmation", () => {
  const rows = parseReceiptText(
    "<img src=x onerror=bad> £1.00",
    products,
    categories,
    today,
  );
  const html = renderReceiptReview(rows, { categories });
  assert.ok(html.includes("&lt;img"));
  assert.doesNotMatch(html, /<img src=x/);
  const dom = new JSDOM(html);
  assert.equal(
    dom.window.document.querySelector('[name="selected"]').checked,
    false,
  );
  assert.equal(
    dom.window.document.querySelector('[name="reviewConfirmed"]').required,
    true,
  );
  assert.equal(dom.window.document.querySelector("form").noValidate, true);
  dom.window.close();
});

test("supported travel and visitor sentences draft inclusive dates and a visible multiplier", () => {
  const travel = parseRoutineSentence("全家下周出门7天", today);
  assert.equal(travel.start, "2026-12-14");
  assert.equal(travel.end, "2026-12-20");
  assert.equal(travel.multiplier, 0);
  assert.match(travel.reason, /everyone is away/);
  assert.equal(
    parseRoutineSentence("全家下周出门七天", today).end,
    "2026-12-20",
  );
  const guests = parseRoutineSentence(
    "guests 2026-12-14 to 2026-12-20, 1.5x usage",
    today,
  );
  assert.equal(guests.multiplier, 1.5);
  assert.equal(guests.start, "2026-12-14");
  assert.equal(guests.end, "2026-12-20");
  const chinese = parseRoutineSentence("12月14日至20日来客，多用50%", today);
  assert.equal(chinese.multiplier, 1.5);
  assert.equal(chinese.end, "2026-12-20");
});

test("ambiguous or invalid routine requests stay editable instead of inventing a schedule", () => {
  assert.throws(
    () => parseRoutineSentence("guests next week", today),
    /include how much/,
  );
  assert.throws(
    () => parseRoutineSentence("明天出门", today),
    /clear date range/,
  );
  assert.throws(
    () => parseRoutineSentence("全家下周出门几天", today),
    /specific duration/,
  );
  assert.throws(
    () => parseRoutineSentence("away 2026-02-30 to 2026-03-04", today),
    /invalid/,
  );
  assert.throws(
    () => parseRoutineSentence("guests next week 6x usage", today),
    /between 0 and 5/,
  );
  assert.equal(
    parseRoutineSentence("全家12月30日至1月2日出门", today).end,
    "2027-01-02",
  );
});

async function receiptRuntime(t, createWorker) {
  const dom = new JSDOM(
    "<!doctype html><html><head></head><body></body></html>",
    { url: "https://needwise.test/COMM2754-NeedWise/" },
  );
  const previous = { window: globalThis.window, document: globalThis.document };
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  if (createWorker) dom.window.Tesseract = { createWorker };
  const module = await import("../src/capture.js?test=" + Math.random());
  t.after(() => {
    module.stopReceiptRecognition();
    dom.window.close();
    globalThis.window = previous.window;
    globalThis.document = previous.document;
  });
  const file = new dom.window.File(["pixels"], "receipt.png", {
    type: "image/png",
  });
  return { module, file, window: dom.window };
}

test("receipt worker paths are local, text is returned as a draft, and the worker is released", async (t) => {
  let settings,
    languages,
    terminations = 0;
  const worker = {
    setParameters: async () => {},
    recognize: async () => ({ data: { text: "Hand wash 250 ml 2.50" } }),
    terminate: async () => {
      terminations++;
    },
  };
  const { module, file } = await receiptRuntime(
    t,
    async (langs, mode, options) => {
      languages = langs;
      settings = options;
      return worker;
    },
  );
  assert.match(await module.recognizeReceipt(file), /Hand wash/);
  assert.deepEqual(languages, ["eng", "chi_sim"]);
  assert.match(
    settings.workerPath,
    /^https:\/\/needwise.test\/COMM2754-NeedWise\/vendor\/ocr\/worker.min.js$/,
  );
  assert.match(settings.corePath, /tesseract-core-lstm.wasm.js$/);
  assert.match(
    settings.langPath,
    /needwise.test\/COMM2754-NeedWise\/vendor\/ocr$/,
  );
  assert.equal(settings.cacheMethod, "none");
  assert.equal(terminations, 1);
});

test("cancelling during OCR or worker creation rejects promptly and releases a late worker", async (t) => {
  let finishCreate,
    terminations = 0;
  const worker = {
    setParameters: async () => {},
    recognize: async () => new Promise(() => {}),
    terminate: async () => {
      terminations++;
    },
  };
  const { module, file } = await receiptRuntime(
    t,
    () =>
      new Promise((resolve) => {
        finishCreate = resolve;
      }),
  );
  const signal = new AbortController();
  const reading = module.recognizeReceipt(file, () => {}, signal.signal);
  await tick();
  signal.abort();
  await assert.rejects(reading, { name: "AbortError" });
  finishCreate(worker);
  await tick();
  assert.equal(terminations, 1);
});

test("invalid files do not load a worker, and a missing local script offers a text fallback", async (t) => {
  const { module, file, window } = await receiptRuntime(t);
  await assert.rejects(
    module.recognizeReceipt({ type: "application/pdf", size: 20 }),
    /JPG or PNG/,
  );
  await assert.rejects(
    module.recognizeReceipt({ type: "image/png", size: 11 * 1024 * 1024 }),
    /smaller than 10 MB/,
  );
  const reading = module.recognizeReceipt(file);
  await tick();
  window.document
    .querySelector("script")
    .dispatchEvent(new window.Event("error"));
  await assert.rejects(reading, /Paste|paste/);
});

test("the bundled OCR model reads real receipt image pixels without a network request", async () => {
  const file = new URL(
    "../docs/vendor/ocr/tesseract-core-lstm.wasm.js",
    import.meta.url,
  );
  const filename = fileURLToPath(file);
  const moduleObject = { exports: {} };
  vm.runInNewContext(await readFile(file, "utf8"), {
    module: moduleObject,
    exports: moduleObject.exports,
    require: createRequire(import.meta.url),
    process,
    __filename: filename,
    __dirname: dirname(filename),
    console,
    WebAssembly,
    TextDecoder,
    TextEncoder,
    Buffer,
    Uint8Array,
    Uint32Array,
    Int8Array,
    Int32Array,
    ArrayBuffer,
    setTimeout,
    clearTimeout,
  });
  const core = await moduleObject.exports({
    print: () => {},
    printErr: () => {},
  });
  for (const lang of ["eng", "chi_sim"])
    core.FS.writeFile(
      "/" + lang + ".traineddata",
      gunzipSync(
        await readFile(
          new URL(
            "../docs/vendor/ocr/" + lang + ".traineddata.gz",
            import.meta.url,
          ),
        ),
      ),
    );
  const api = new core.TessBaseAPI();
  try {
    assert.equal(api.Init(null, "eng+chi_sim", 1), 0);
    core.FS.writeFile(
      "/input",
      await readFile(new URL("./fixtures/receipt-sample.png", import.meta.url)),
    );
    assert.equal(api.SetImageFile(0, 0), 0);
    api.SetPageSegMode(6);
    const recognised = api.GetUTF8Text();
    assert.match(recognised, /Hand wash\s+250\s*ml\s+2\.50/);
    assert.match(recognised, /4\.40/);
    const rows = parseReceiptText(recognised, products, categories, today);
    assert.equal(rows[0].totalCost, 250);
    assert.equal(rows[0].pack, 250);
  } finally {
    api.End();
    core.destroy(api);
  }
});
import "./template-document.mjs";
