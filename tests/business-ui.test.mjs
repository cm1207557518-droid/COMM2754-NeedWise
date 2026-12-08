import { test } from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { initialState } from "../src/storage.js";
import { mount, rawState } from "./dom-helper.mjs";

test("dismissing due reminders survives navigation without completing a purchase", async (t) => {
  const factory = new IDBFactory();
  const before = initialState();
  await rawState(factory, before);
  const ui = await mount(t, factory, "#inventory");
  assert.ok(ui.get(".due-banner"));
  ui.get("[data-dismiss-reminders]").click();
  assert.equal(ui.document.querySelector(".due-banner"), null);
  ui.nav("calendar");
  assert.equal(ui.document.querySelector(".due-banner"), null);
  ui.nav("settings");
  assert.equal(ui.document.querySelector(".due-banner"), null);
  assert.deepEqual(await rawState(factory), before);

  // A different set of due purchases should still receive a fresh reminder.
  ui.nav("inventory");
  ui.get('[data-edit="shampoo"]').click();
  ui.fill("stock", 0);
  ui.submit();
  await ui.settled();
  assert.ok(ui.get(".due-banner"));
  const saved = await rawState(factory);
  assert.equal(saved.ledger.filter((event) => event.kind === "purchase").length, 0);
});

test("calendar has accessible period arrows and no link back to itself", async (t) => {
  const ui = await mount(t, new IDBFactory(), "#calendar");
  assert.equal(ui.document.querySelector('.due-banner [data-go="calendar"]'), null);
  const period = ui.get(".calendar-period h2").textContent;
  const next = ui.get('[data-calendar-step="1"]');
  assert.match(next.getAttribute("aria-label"), /Next/);
  assert.equal(next.textContent.trim(), "→");
  next.click();
  assert.notEqual(ui.get(".calendar-period h2").textContent, period);
  const previous = ui.get('[data-calendar-step="-1"]');
  assert.match(previous.getAttribute("aria-label"), /Previous/);
  previous.click();
  assert.equal(ui.get(".calendar-period h2").textContent, period);
  assert.equal(await rawState(ui.factory), undefined);
});

test("stock count and business actions replace promotional and method panels", async (t) => {
  const ui = await mount(t, new IDBFactory(), "#inventory");
  assert.match(ui.get(".inventory-count").textContent, /6 essentials/);
  for (const selector of [".aside-note", ".aside-foot", ".page-footer", ".page-guide", '[data-page="about"]']) {
    assert.equal(ui.document.querySelector(selector), null);
  }
  assert.ok(ui.get('[data-open-capture="barcode"]')); 
  assert.ok(ui.get('[data-open-capture="receipt"]'));
});

test("catalogue selections update the dropdown and save exact filter values", async (t) => {
  const ui = await mount(t, new IDBFactory(), "#settings");
  const option = ui.get('[name="excludedBrands"]');
  option.checked = true;
  option.dispatchEvent(new ui.window.Event("input", { bubbles: true }));
  option.dispatchEvent(new ui.window.Event("change", { bubbles: true }));
  assert.equal(ui.get("#excludedBrandsPrompt").textContent, option.value);
  assert.equal(await rawState(ui.factory), undefined);
  ui.submit("#settingsForm");
  await ui.settled();
  assert.deepEqual((await rawState(ui.factory)).prefs.excludedBrands, [option.value]);
});
