import { test } from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { initialState } from "../src/storage.js";
import { mount, rawState } from "./dom-helper.mjs";

function household() {
  const state = initialState();
  state.setupCompleted = true;
  state.categories.push({
    ...structuredClone(state.categories.at(-1)),
    id: "extra",
    name: "Extra cleaner",
  });
  return state;
}

function visibleRows(ui) {
  return [...ui.document.querySelectorAll(".inventory-row")]
    .filter((row) => !row.hidden);
}

test("unmeasured stock pages fall back to four rows and change no household records", async (t) => {
  const factory = new IDBFactory();
  const before = household();
  await rawState(factory, before);
  const ui = await mount(t, factory, "#inventory");
  assert.equal(visibleRows(ui).length, 4);
  assert.equal(ui.get("#stockPageRange").textContent, "1\u20134 of 7");
  assert.equal(ui.get('[data-stock-page="-1"]').disabled, true);
  ui.get('[data-stock-page="1"]').click();
  assert.deepEqual(visibleRows(ui).map((row) => row.dataset.stockRow),
    before.categories.slice(4).map((item) => item.id));
  assert.equal(ui.get("#stockPageStatus").textContent, "Page 2 of 2");
  assert.equal(ui.document.activeElement, ui.get("#stockPageStatus"));
  assert.equal(ui.get('[data-stock-page="1"]').disabled, true);
  assert.equal(ui.window.location.hash, "#inventory");
  assert.deepEqual(await rawState(factory), before);
  ui.get('[data-stock-page="-1"]').click();
  assert.equal(visibleRows(ui).length, 4);
  assert.equal(ui.get("#stockPageStatus").textContent, "Page 1 of 2");
});

test("editing stock on a later page retains that page after saving", async (t) => {
  const factory = new IDBFactory();
  await rawState(factory, household());
  const ui = await mount(t, factory, "#inventory");
  ui.get('[data-stock-page="1"]').click();
  ui.edit("extra");
  ui.fill("stock", "9");
  ui.submit();
  await ui.settled();
  assert.equal(ui.get("#stockPageStatus").textContent, "Page 2 of 2");
  const row = ui.get('[data-stock-row="extra"]');
  assert.equal(row.hidden, false);
  assert.match(row.textContent, /9/);
  assert.equal((await rawState(factory)).categories.at(-1).stock, 9);
  assert.equal(ui.get(".inventory-history").hidden, false);
  assert.equal(ui.get(".inventory-history").closest('[data-workspace-panel="history"]').hidden, true);
});

test("deleting the last page clamps to an existing stock page", async (t) => {
  const factory = new IDBFactory();
  const before = household();
  await rawState(factory, before);
  const ui = await mount(t, factory, "#inventory");
  ui.get('[data-stock-page="1"]').click();
  for (const category of before.categories.slice(4).reverse()) {
    ui.deleteItem(category.id);
    await ui.settled();
  }
  assert.equal(visibleRows(ui).length, 4);
  assert.equal(ui.get("#stockPageStatus").textContent, "Page 1 of 1");
  assert.equal(ui.get(".inventory-pagination").hidden, true);
  assert.equal((await rawState(factory)).categories.length, 4);
});

test("a new essential becomes visible on its stock page", async (t) => {
  const factory = new IDBFactory();
  await rawState(factory, initialState());
  const ui = await mount(t, factory, "#inventory");
  ui.get("[data-add-item]").click();
  ui.fill("itemName", "New essential");
  ui.fill("stock", "10");
  ui.fill("daily", "1");
  ui.submit();
  await ui.settled();
  const added = (await rawState(factory)).categories.at(-1);
  assert.equal(added.name, "New essential");
  assert.equal(ui.get(`[data-stock-row="${added.id}"]`).hidden, false);
  assert.equal(ui.get("#stockPageStatus").textContent, "Page 2 of 2");
});

test("small stock views reduce page size without saving or hiding the focused item", async (t) => {
  const factory = new IDBFactory();
  const before = household();
  await rawState(factory, before);
  const ui = await mount(t, factory, "#inventory", (window) => {
    window.innerWidth = 390;
    window.innerHeight = 850;
  });
  assert.equal(visibleRows(ui).length, 3);
  const focused = visibleRows(ui)[2].querySelector("button");
  focused.focus();
  ui.window.innerHeight = 650;
  ui.window.dispatchEvent(new ui.window.Event("resize"));
  assert.equal(visibleRows(ui).length, 2);
  assert.equal(focused.closest("[data-stock-row]").hidden, false);
  assert.equal(ui.document.activeElement, focused);
  assert.deepEqual(await rawState(factory), before);
});

test("empty stock hides pagination and empty history", async (t) => {
  const factory = new IDBFactory();
  const state = initialState();
  state.categories = [];
  await rawState(factory, state);
  const ui = await mount(t, factory, "#inventory");
  assert.equal(visibleRows(ui).length, 0);
  assert.equal(ui.get(".inventory-pagination").hidden, true);
  assert.equal(ui.get(".inventory-history").hidden, true);
  assert.ok(ui.get("[data-add-item]"));
});

test("stock pages shrink to fit the measured space below notifications", async (t) => {
  const factory = new IDBFactory();
  const before = household();
  await rawState(factory, before);
  let panelTop = 350;
  const ui = await mount(t, factory, "#inventory", (window) => {
    Object.defineProperty(window.HTMLElement.prototype, "clientWidth", {
      configurable: true,
      get() { return this.classList.contains("inventory-panel") ? 900 : 0; },
    });
    window.Element.prototype.getBoundingClientRect = function () {
      const top = this.classList.contains("inventory-panel") ? panelTop
        : this.tagName === "TBODY" ? panelTop + 56 : 0;
      const height = this.classList.contains("inventory-row") ? 72
        : this.tagName === "THEAD" ? 40
          : this.classList.contains("inventory-pagination") ? 58 : 0;
      return { x: 0, y: top, left: 0, right: 900, top,
        bottom: top + height, width: 900, height };
    };
  });
  assert.equal(visibleRows(ui).length, 4);
  panelTop = 420;
  ui.window.dispatchEvent(new ui.window.Event("resize"));
  assert.equal(visibleRows(ui).length, 3);
  assert.equal(ui.get("#stockPageStatus").textContent, "Page 1 of 3");
  assert.deepEqual(await rawState(factory), before);
});

test("tall measured stock views show all essentials and retain the focused item on resize", async (t) => {
  const factory = new IDBFactory();
  const before = household();
  await rawState(factory, before);
  const ui = await mount(t, factory, "#inventory", (window) => {
    window.innerWidth = 2000;
    window.innerHeight = 1047;
    Object.defineProperty(window.HTMLElement.prototype, "clientWidth", {
      configurable: true,
      get() { return this.classList.contains("inventory-panel") ? 1700 : 0; },
    });
    window.Element.prototype.getBoundingClientRect = function () {
      const top = this.classList.contains("inventory-panel") ? 180
        : this.tagName === "TBODY" ? 236 : 0;
      const height = this.classList.contains("inventory-row") ? 72
        : this.classList.contains("inventory-pagination") ? 58 : 0;
      return { x: 0, y: top, top, left: 0, right: 1700,
        bottom: top + height, width: 1700, height };
    };
  });
  assert.equal(visibleRows(ui).length, 7);
  assert.equal(ui.get(".inventory-pagination").hidden, true);
  const focused = visibleRows(ui).at(-1).querySelector("button");
  focused.focus();
  ui.window.innerHeight = 650;
  ui.window.dispatchEvent(new ui.window.Event("resize"));
  assert.equal(visibleRows(ui).length, 3);
  assert.equal(ui.get("#stockPageStatus").textContent, "Page 2 of 2");
  assert.equal(focused.closest("[data-stock-row]").hidden, false);
  assert.equal(ui.document.activeElement, focused);
  ui.window.innerHeight = 1047;
  ui.window.dispatchEvent(new ui.window.Event("resize"));
  assert.equal(visibleRows(ui).length, 7);
  assert.deepEqual(await rawState(factory), before);
});

test("the compact overview removes repeated explanations but keeps uncertainty visible", async (t) => {
  const factory = new IDBFactory();
  const state = initialState();
  state.categories[0].daily = 0;
  state.categories[0].stockMethod = "estimated";
  await rawState(factory, state);
  const ui = await mount(t, factory, "#inventory");
  const panel = ui.get(".inventory-panel");
  assert.doesNotMatch(panel.textContent, /usage observations|Initial estimate|No depletion predicted/);
  assert.equal(ui.document.querySelector("#content > .notice"), null);
  assert.match(ui.get('[data-stock-row="toothpaste"]').textContent, /Approximate/);
  assert.match(ui.get('[data-stock-row="toothpaste"] .pill').textContent, /Check usage/);
  assert.equal(ui.get('[data-stock-row="toothpaste"] .pill').classList.contains("warn"), true);
});
