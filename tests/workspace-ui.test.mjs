import test from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { initialState } from "../src/storage.js";
import { recordStock } from "../src/household.js";
import { todayISO } from "../src/engine.js";
import { mount, rawState } from "./dom-helper.mjs";

const visible = (ui, selector) => [...ui.document.querySelectorAll(selector)].filter((element) => !element.closest("[hidden]"));

for (const [page, id] of [["dashboard", "home"], ["inventory", "inventory"], ["shopping", "shopping"], ["lookup", "lookup"]]) {
  test(`${page} switches exactly one workspace panel without changing saved data`, async (t) => {
    const factory = new IDBFactory();
    const before = initialState();
    await rawState(factory, before);
    const ui = await mount(t, factory, `#${page}`);
    const workspace = ui.get(`[data-workspace="${id}"]`);
    const tabs = [...workspace.querySelectorAll("[data-workspace-tab]")];
    const panels = () => visible(ui, `[data-workspace="${id}"] > [data-workspace-panel]`);
    assert.equal(panels().length, 1);
    tabs[1].click();
    assert.equal(tabs[1].getAttribute("aria-selected"), "true");
    assert.equal(tabs[0].tabIndex, -1);
    assert.equal(panels().length, 1);
    assert.equal(panels()[0].dataset.workspacePanel, tabs[1].dataset.workspaceTab);
    assert.deepEqual(await rawState(factory), before);
  });
}

test("workspace tab keys wrap without rebuilding panels", async (t) => {
  const ui = await mount(t, new IDBFactory(), "#inventory");
  const stock = ui.get('[data-workspace-tab="stock"]');
  const history = ui.get('[data-workspace-tab="history"]');
  const original = ui.get("#stockTable");
  stock.focus();
  for (const [key, target] of [["ArrowLeft", history], ["Home", stock], ["End", history], ["ArrowRight", stock]]) {
    ui.document.activeElement.dispatchEvent(new ui.window.KeyboardEvent("keydown", { key, bubbles: true }));
    assert.equal(ui.document.activeElement, target);
    assert.equal(target.getAttribute("aria-selected"), "true");
    assert.equal(ui.get("#stockTable"), original);
  }
});

test("a mobile preference page changes groups without losing form values", async (t) => {
  const factory = new IDBFactory(); const before = initialState(); await rawState(factory, before);
  const ui = await mount(t, factory, "#settings", (window) => { window.innerWidth = 390; window.innerHeight = 700; });
  const list = '[data-paged-list="household-settings"]';
  const input = ui.get('#settingsForm [name="budget"]');
  ui.fill("budget", "12.34", "#settingsForm");
  assert.equal(visible(ui, `${list} > [data-page-item]`).length, 1);
  ui.get('[data-workspace-pager="household-settings"] [data-workspace-page="1"]').click();
  assert.equal(ui.get('#settingsForm [name="nextShoppingDate"]').closest("[data-page-item]").hidden, false);
  ui.get('[data-workspace-pager="household-settings"] [data-workspace-page="-1"]').click();
  assert.equal(ui.get('#settingsForm [name="budget"]'), input);
  assert.equal(input.value, "12.34");
  assert.deepEqual(await rawState(factory), before);
});

test("an invalid field reveals its hidden preference group before focusing", async (t) => {
  const factory = new IDBFactory(); const before = initialState(); await rawState(factory, before);
  const ui = await mount(t, factory, "#settings", (window) => { window.innerWidth = 390; });
  const date = ui.get('#settingsForm [name="nextShoppingDate"]');
  assert.equal(date.closest("[data-page-item]").hidden, true);
  ui.fill("nextShoppingDate", "", "#settingsForm");
  ui.submit("#settingsForm");
  assert.equal(date.closest("[data-page-item]").hidden, false);
  assert.equal(ui.document.activeElement, date);
  assert.deepEqual(await rawState(factory), before);
});

test("the entire product catalogue is paged and retains its location across navigation", async (t) => {
  const ui = await mount(t, new IDBFactory(), "#lookup");
  ui.get('[data-workspace="lookup"] [data-workspace-tab="catalogue"]').click();
  const list = '[data-paged-list="catalogue"]';
  const total = ui.document.querySelectorAll(`${list} > [data-page-item]`).length;
  assert.ok(total > 4);
  assert.equal(visible(ui, `${list} > [data-page-item]`).length, 4);
  ui.get('[data-workspace-pager="catalogue"] [data-workspace-page="1"]').click();
  const names = visible(ui, `${list} > [data-page-item]`).map((item) => item.textContent);
  ui.get('[data-page="inventory"]').click();
  ui.get('[data-page="lookup"]').click();
  assert.equal(ui.get('[data-workspace="lookup"] [data-workspace-tab="catalogue"]').getAttribute("aria-selected"), "true");
  assert.deepEqual(visible(ui, `${list} > [data-page-item]`).map((item) => item.textContent), names);
  assert.equal(ui.document.querySelectorAll(`${list} > [data-page-item]`).length, total);
});

test("history pagination keeps every recorded event reachable", async (t) => {
  const state = initialState();
  for (let index = 0; index < 19; index++) recordStock(state, {
    kind: "correction", categoryId: state.categories[0].id, quantity: index,
    date: todayISO(), note: `History record ${index}`,
  });
  const factory = new IDBFactory(); await rawState(factory, state);
  const ui = await mount(t, factory, "#inventory");
  ui.get('[data-workspace-tab="history"]').click();
  const list = '[data-paged-list="stock-history"]';
  const seen = new Set();
  while (true) {
    for (const row of visible(ui, `${list} > [data-page-item]`)) seen.add(row.textContent);
    const next = ui.get('[data-workspace-pager="stock-history"] [data-workspace-page="1"]');
    if (next.disabled) break;
    next.click();
  }
  assert.equal(seen.size, 19);
  assert.equal(ui.document.querySelectorAll(`${list} > [data-page-item]`).length, 19);
  assert.deepEqual(await rawState(factory), state);
});

test("mobile menu manages background access, keyboard boundaries and page navigation", async (t) => {
  const ui = await mount(t, new IDBFactory(), "#dashboard", (window) => { window.innerWidth = 390; });
  const menu = ui.get("#workspaceMenu");
  menu.click();
  assert.equal(menu.getAttribute("aria-expanded"), "true");
  assert.equal(ui.get("#main").inert, true);
  assert.equal(ui.get("#workspaceSidebar").getAttribute("aria-modal"), "true");
  const links = [...ui.get("#workspaceSidebar").querySelectorAll("a,button:not(:disabled)")];
  links.at(-1).focus();
  links.at(-1).dispatchEvent(new ui.window.KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
  assert.equal(ui.document.activeElement, links[0]);
  links[0].dispatchEvent(new ui.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  assert.equal(menu.getAttribute("aria-expanded"), "false");
  assert.equal(ui.document.activeElement, menu);
  assert.equal(ui.get("#main").inert, false);
  menu.click();
  ui.get('[data-page="settings"]').click();
  assert.equal(ui.get("#main").inert, false);
  assert.equal(ui.document.body.classList.contains("mobile-nav-open"), false);
  assert.ok(ui.get("#settingsForm"));
});

test("preference options open as a modal and keep selections in the original form", async (t) => {
  const factory = new IDBFactory(); const before = initialState(); await rawState(factory, before);
  const ui = await mount(t, factory, "#settings");
  ui.get('[data-preference-tab="products"]').click();
  const picker = ui.get('[name="preferredBrands"]').closest(".preference-picker");
  const opener = picker.querySelector(".workspace-detail-open");
  assert.equal(picker.querySelector("summary"), null);
  opener.click();
  const dialog = picker.querySelector("dialog");
  assert.equal(dialog.open, true);
  const checkbox = picker.querySelector('[name="preferredBrands"]');
  checkbox.click();
  assert.equal(checkbox.form.id, "settingsForm");
  assert.ok(picker.querySelector('[id$="Prompt"]').textContent.includes(checkbox.value) === checkbox.checked);
  picker.querySelector("[data-workspace-close]").click();
  dialog.dispatchEvent(new ui.window.Event("close"));
  assert.equal(dialog.open, false);
  assert.equal(ui.document.activeElement, opener);
  assert.deepEqual(await rawState(factory), before);
});

test("read-only details never trigger a discard warning on page navigation", async (t) => {
  const ui = await mount(t, new IDBFactory(), "#dashboard");
  ui.get('[data-workspace="home"] [data-workspace-tab="manual"]').click();
  ui.get(".workspace-context > button").click();
  assert.equal(ui.get(".workspace-context dialog").open, true);
  let confirmations = 0;
  ui.window.confirm = () => { confirmations++; return true; };
  ui.get('[data-page="inventory"]').click();
  assert.equal(confirmations, 0);
  assert.ok(ui.get("#stockTable"));
});

test("switching mobile preference tabs paginates the newly visible groups", async (t) => {
  const factory = new IDBFactory(); const before = initialState(); await rawState(factory, before);
  const ui = await mount(t, factory, "#settings", (window) => { window.innerWidth = 390; });
  ui.get('[data-preference-tab="products"]').click();
  const list = '[data-paged-list="product-settings"]';
  assert.equal(visible(ui, `${list} > [data-page-item]`).length, 1);
  assert.equal(ui.get('[data-workspace-pager="product-settings"]').hidden, false);
  ui.get('[data-workspace-pager="product-settings"] [data-workspace-page="1"]').click();
  const slider = ui.get('#settingsForm [name="priceWeight"]');
  assert.equal(slider.closest("[data-page-item]").hidden, false);
  ui.fill("priceWeight", 88, "#settingsForm");
  ui.submit("#settingsForm"); await ui.settled();
  assert.equal((await rawState(factory)).prefs.priceWeight, 88);
  assert.equal((await rawState(factory)).prefs.budget, before.prefs.budget);
  assert.equal(ui.get('#settingsForm [name="priceWeight"]').closest("[data-page-item]").hidden, false);
});

test("shopping comparisons and extra tools are modal without losing purchase controls", async (t) => {
  const ui = await mount(t, new IDBFactory(), "#shopping");
  ui.get('[data-workspace="shopping"] [data-workspace-tab="suggestions"]').click();
  const card = ui.get('.plan-card:not([hidden])');
  assert.ok(card.querySelector('[data-complete-task][data-purchase-source="task"]'));
  card.querySelector('.workspace-detail-open').click();
  const comparison = card.querySelector('dialog');
  assert.equal(comparison.open, true);
  assert.ok(comparison.querySelector('.candidate-list'));
  comparison.querySelector('[data-workspace-close]').click();
  ui.get('.shopping-tools > button').click();
  assert.equal(ui.get('.shopping-tools dialog').open, true);
  assert.equal(ui.get('#calendarExport').closest('dialog'), ui.get('.shopping-tools dialog'));
});
