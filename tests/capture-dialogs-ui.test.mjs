import { test } from "node:test";
import assert from "node:assert/strict";
import { setImmediate as tick } from "node:timers/promises";
import { IDBFactory } from "fake-indexeddb";
import { initialState } from "../src/storage.js";
import { todayISO } from "../src/engine.js";
import { mount, rawState, until } from "./dom-helper.mjs";

async function householdUI(t, route = "inventory", setup) {
  const factory = new IDBFactory();
  const state = initialState();
  state.setupCompleted = true;
  await rawState(factory, state);
  return mount(t, factory, "#" + route, setup);
}

function closeCapture(ui, id, method = "button") {
  if (method === "cancel") {
    ui.get("#" + id).dispatchEvent(
      new ui.window.Event("cancel", { cancelable: true }),
    );
  } else ui.get(`#${id} [data-close-capture]`).click();
  assert.equal(ui.get("#" + id).open, false);
}

async function prepareReceipt(ui) {
  ui.fill("receiptText", `${todayISO()}\nHand wash 250 ml £1.00`, "#receiptTextForm");
  ui.submit("#receiptTextForm");
  await until(() => ui.document.querySelector("#receiptReviewForm"), "receipt draft");
}

async function saveReceipt(ui) {
  await prepareReceipt(ui);
  ui.change('#receiptReviewForm [name="reviewConfirmed"]', true);
  ui.submit("#receiptReviewForm");
  await ui.settled();
}

test("capture dialogs keep the current page, write nothing on open, and retain an edited receipt on close/reopen", async (t) => {
  const ui = await householdUI(t);
  const before = await rawState(ui.factory);
  ui.get('[data-open-capture="barcode"]').click();
  assert.equal(ui.get("#barcodeDialog").open, true);
  assert.equal(ui.window.location.hash, "#inventory");
  assert.equal(ui.get("#lookupForm").closest("dialog").id, "barcodeDialog");
  closeCapture(ui, "barcodeDialog");
  ui.get('[data-open-capture="receipt"]').click();
  assert.equal(ui.get("#receiptDialog").open, true);
  assert.equal(ui.window.location.hash, "#inventory");
  await prepareReceipt(ui);
  ui.fill("cost-receipt-1", "1.75", "#receiptReviewForm");
  const draft = ui.get("#receiptReviewForm");
  closeCapture(ui, "receiptDialog");
  ui.get('[data-open-capture="receipt"]').click();
  assert.equal(ui.get("#receiptReviewForm"), draft);
  assert.equal(ui.get('#receiptReviewForm [name="cost-receipt-1"]').value, "1.75");
  assert.deepEqual(await rawState(ui.factory), before);
});

test("both the close button and Escape cancel an active camera and ignore a late decode", async (t) => {
  for (const method of ["button", "cancel"]) {
    let finishDecode;
    let stopped = 0;
    const ui = await householdUI(t, "inventory", (window) => {
      window.HTMLMediaElement.prototype.play = async () => {};
      window.HTMLMediaElement.prototype.pause = () => {};
      window.HTMLCanvasElement.prototype.getContext = () => ({
        drawImage() {},
        getImageData: () => ({ data: new Uint8ClampedArray(32), width: 4, height: 2 }),
      });
      Object.defineProperty(window.navigator, "mediaDevices", {
        value: { getUserMedia: async () => ({ getTracks: () => [{ stop() { stopped++; } }] }) },
      });
      window.ZXingWASM = {
        prepareZXingModule: async () => {},
        purgeZXingModule() {},
        readBarcodes: () => new Promise((resolve) => { finishDecode = resolve; }),
      };
    });
    const before = await rawState(ui.factory);
    ui.get('[data-open-capture="barcode"]').click();
    const video = ui.get("#scannerVideo");
    Object.defineProperties(video, {
      readyState: { value: 2 }, videoWidth: { value: 4 }, videoHeight: { value: 2 },
    });
    ui.get("#startScanner").click();
    await until(() => finishDecode, "in-flight camera decode");
    closeCapture(ui, "barcodeDialog", method);
    assert.equal(stopped, 1);
    assert.equal(video.srcObject, null);
    finishDecode([{ text: "DEMO-01" }]);
    await tick();
    await tick();
    assert.equal(ui.get('#lookupForm [name="barcode"]').value, "");
    assert.equal(ui.document.querySelector("#lookupResult .lookup-product"), null);
    assert.deepEqual(await rawState(ui.factory), before);
  }
});

test("both close controls stop OCR and a late read cannot replace the retained receipt text", async (t) => {
  for (const method of ["button", "cancel"]) {
    let finishRead;
    let terminated = 0;
    const ui = await householdUI(t, "inventory", (window) => {
      window.Tesseract = { createWorker: async () => ({
        setParameters: async () => {},
        recognize: () => new Promise((resolve) => { finishRead = resolve; }),
        terminate: async () => { terminated++; },
      }) };
    });
    const before = await rawState(ui.factory);
    ui.get('[data-open-capture="receipt"]').click();
    ui.fill("receiptText", "My unfinished receipt text", "#receiptTextForm");
    const file = new ui.window.File(["pixels"], "receipt.png", { type: "image/png" });
    Object.defineProperty(ui.get("#receiptImage"), "files", { value: [file] });
    ui.get("#receiptRead").click();
    await until(() => finishRead, "in-flight receipt OCR");
    closeCapture(ui, "receiptDialog", method);
    await until(() => terminated > 0, "OCR worker termination");
    finishRead({ data: { text: `${todayISO()}\nHand wash 250 ml £1.00` } });
    await tick();
    await tick();
    ui.get('[data-open-capture="receipt"]').click();
    assert.equal(ui.get("#receiptText").value, "My unfinished receipt text");
    assert.equal(ui.document.querySelector("#receiptReviewForm"), null);
    assert.deepEqual(await rawState(ui.factory), before);
  }
});

test("a receipt save preserves unsaved background preference fields and choices without applying them", async (t) => {
  const ui = await householdUI(t, "settings");
  const before = await rawState(ui.factory);
  ui.fill("householdSize", 3, "#settingsForm");
  ui.fill("budget", "12.34", "#settingsForm");
  ui.fill("priceWeight", 70, "#settingsForm");
  ui.fill("mode", "preference-first", "#settingsForm");
  ui.change('#settingsForm [name="excludedBrands"][value="Everyday Home"]', true);
  // Preferences has no receipt launcher. Opening the shared native dialog
  // directly isolates save-refresh preservation of the sibling settings form.
  ui.get("#receiptDialog").showModal();
  await saveReceipt(ui);
  const after = await rawState(ui.factory);
  assert.equal(after.ledger.filter((event) => event.kind === "purchase").length, 1);
  assert.equal(after.prefs.householdSize, before.prefs.householdSize);
  assert.equal(after.prefs.priceWeight, before.prefs.priceWeight);
  assert.equal(after.prefs.budget, before.prefs.budget - 100);
  assert.deepEqual(after.prefs.excludedBrands, before.prefs.excludedBrands);
  assert.equal(ui.window.location.hash, "#settings");
  assert.equal(ui.get('#settingsForm [name="householdSize"]').value, "3");
  assert.equal(ui.get('#settingsForm [name="budget"]').value, "12.34");
  assert.equal(ui.get('#settingsForm [name="priceWeight"]').value, "70");
  assert.equal(ui.get("#priceWeightValue").textContent, "70");
  assert.equal(ui.get('#settingsForm [name="mode"]').value, "preference-first");
  assert.equal(ui.get('#settingsForm [name="excludedBrands"][value="Everyday Home"]').checked, true);
  assert.match(ui.get("#excludedBrandsPrompt").textContent, /Everyday Home/);
});

test("recording a receipt from the assistant preserves the unsent question", async (t) => {
  const ui = await householdUI(t, "dashboard");
  ui.fill("question", "Keep this question for later", "#assistantForm");
  ui.get('[data-assistant-receipt]').click();
  assert.equal(ui.window.location.hash, "#dashboard");
  assert.equal(ui.get("#receiptDialog").open, true);
  await saveReceipt(ui);
  assert.equal(ui.get("#assistantQuestion").value, "Keep this question for later");
  assert.equal(ui.get("#receiptDialog").open, false);
  assert.equal((await rawState(ui.factory)).ledger.filter((event) => event.kind === "purchase").length, 1);
});

test("another tab cannot overwrite an open receipt draft or save stale purchases", async (t) => {
  const ui = await householdUI(t);
  const editor = await mount(t, ui.factory, "#inventory");
  ui.get('[data-open-capture="receipt"]').click();
  await prepareReceipt(ui);
  ui.fill("cost-receipt-1", "1.75", "#receiptReviewForm");
  ui.change('#receiptReviewForm [name="reviewConfirmed"]', true);
  const draft = ui.get("#receiptReviewForm");
  editor.get('[data-edit="soap"]').click();
  editor.fill("stock", 42);
  editor.submit();
  await editor.settled();
  const committed = await rawState(ui.factory);
  ui.focus();
  await until(() => /another (?:NeedWise )?tab/i.test(ui.status()), "newer tab warning");
  assert.equal(ui.get("#receiptDialog").open, true);
  assert.equal(ui.get("#receiptReviewForm"), draft);
  assert.equal(ui.get('#receiptReviewForm [name="cost-receipt-1"]').value, "1.75");
  assert.equal(ui.get('#receiptReviewForm button[type="submit"]').disabled, true);
  ui.submit("#receiptReviewForm");
  await ui.settled();
  assert.deepEqual(await rawState(ui.factory), committed);
});

test("each business page has one shared title and the essential editor closes from its header without saving", async (t) => {
  const ui = await householdUI(t);
  const before = await rawState(ui.factory);
  for (const route of ["inventory", "settings", "shop-setup", "shopping", "calendar", "lookup"]) {
    ui.nav(route);
    assert.equal(ui.document.querySelectorAll("main h1").length, 1, route);
    assert.equal(ui.get("main h1").id, "crumb");
    assert.equal(ui.document.querySelector("#content .setup-page-nav"), null);
    if (["inventory", "settings", "shop-setup", "shopping"].includes(route))
      assert.ok(ui.get(".workspace-header .setup-page-nav"));
  }
  ui.nav("inventory");
  ui.get("[data-add-item]").click();
  ui.fill("itemName", "Unfinished essential");
  const close = ui.get('#inventoryDialog .dialog-header [data-close]');
  assert.equal(close.getAttribute("aria-label"), "Close essential editor");
  close.click();
  assert.equal(ui.get("#inventoryDialog").open, false);
  assert.deepEqual(await rawState(ui.factory), before);

  ui.get("[data-add-item]").click();
  ui.fill("itemName", "A draft kept during conflict");
  const editor = await mount(t, ui.factory, "#inventory");
  editor.get('[data-edit="soap"]').click();
  editor.fill("stock", 42);
  editor.submit();
  await editor.settled();
  const committed = await rawState(ui.factory);
  ui.focus();
  await until(() => /another (?:NeedWise )?tab/i.test(ui.status()), "editor conflict warning");
  const conflictedClose = ui.get('#inventoryDialog .dialog-header [data-close]');
  assert.equal(ui.get("#inventoryDialog").open, true);
  assert.equal(conflictedClose.disabled, false);
  conflictedClose.click();
  assert.equal(ui.get("#inventoryDialog").open, false);
  assert.deepEqual(await rawState(ui.factory), committed);
});
