import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { JSDOM } from "jsdom";
import { IDBFactory, IDBObjectStore } from "fake-indexeddb";
import { initialState } from "../docs/assets/storage.js";
import { todayISO } from "../docs/assets/engine.js";
import { mount, rawState } from "./dom-helper.mjs";

const tab = (ui, name) => ui.get(`[data-preference-tab="${name}"]`);
const panel = (ui, name) => ui.get(`#preference-panel-${name}`);

function selected(ui, name) {
  assert.equal(tab(ui, name).getAttribute("aria-selected"), "true");
  assert.equal(tab(ui, name).tabIndex, 0);
  assert.equal(panel(ui, name).hidden, false);
  assert.equal(ui.document.querySelectorAll('.preference-tabpanel:not([hidden])').length, 1);
}

test("preferences merge related settings into three real tabs without changing form ownership", async (t) => {
  const ui = await mount(t, new IDBFactory(), "#settings");
  assert.equal(ui.document.querySelectorAll('[role="tab"][data-preference-tab]').length, 3);
  assert.equal(ui.document.querySelectorAll('.preference-tabpanel').length, 3);
  assert.equal(ui.document.querySelector('#preference-panel-shopping'), null);
  assert.equal(ui.document.querySelector('#preference-panel-weights'), null);
  const householdNames = ["monthlyBudget", "budget", "householdSize", "nextShoppingDate", "shoppingFrequency", "lead", "shoppingDay", "horizon"];
  const productNames = ["preferredBrands", "excludedBrands", "excludedIngredients", "fragranceFree", "ecoPackaging"];
  const fields = [...ui.document.querySelectorAll('#settingsForm [name]')];
  assert.deepEqual(new Set(fields.map(field => field.name)), new Set([...householdNames, ...productNames]));
  for (const field of fields) {
    assert.equal(panel(ui, householdNames.includes(field.name) ? "household" : "products").contains(field), true);
    assert.equal(field.disabled, false);
  }
  selected(ui, "household");
  for (const name of ["products", "routines", "household"]) {
    tab(ui, name).click();
    selected(ui, name);
    assert.equal(ui.window.location.hash, "#settings");
  }
  assert.equal(ui.document.querySelector("#settingsForm #adjustmentForm"), null);
  assert.equal(ui.document.querySelector("#settingsForm #routineSentenceForm"), null);
  assert.equal(ui.document.querySelectorAll("form form").length, 0);
  assert.equal(await rawState(ui.factory), undefined);
});

test("simplified groups keep four local decorative illustrations with stable aspect ratios", async (t) => {
  const ui = await mount(t, new IDBFactory(), "#settings");
  const before = new ui.window.FormData(ui.get("#settingsForm"));
  const sources = new Set();
  const owners = { household: "household", shopping: "household", products: "products", routines: "routines" };
  assert.equal(panel(ui, "household").querySelectorAll(".preference-art").length, 2);
  assert.equal(panel(ui, "products").querySelectorAll(".preference-art").length, 1);
  assert.equal(panel(ui, "routines").querySelectorAll(".preference-art").length, 1);
  for (const [topic, owner] of Object.entries(owners)) {
    const scene = panel(ui, owner).querySelectorAll(`[aria-labelledby="preference-group-${topic}"] .preference-art`);
    assert.equal(scene.length, 1);
    assert.equal(scene[0].getAttribute("aria-hidden"), "true");
    assert.equal(scene[0].querySelector("button, a, input, [tabindex]"), null);
    const image = scene[0].querySelector("img");
    assert.equal(image.getAttribute("alt"), "");
    assert.equal(image.getAttribute("width"), "280");
    assert.equal(image.getAttribute("height"), "240");
    const source = image.getAttribute("src");
    assert.equal(source, `./images/preference-${topic}.svg`);
    sources.add(source);
    const svg = await readFile(new URL(`../docs/${source}`, import.meta.url), "utf8");
    const parsed = new JSDOM(svg, { contentType: "image/svg+xml" });
    const root = parsed.window.document.documentElement;
    assert.equal(root.localName, "svg");
    assert.equal(root.getAttribute("viewBox"), "0 0 280 240");
    assert.equal(root.querySelector("script, foreignObject, image, a, animate"), null);
    assert.equal(svg.includes("onload="), false);
    parsed.window.close();
    tab(ui, owner).click();
    selected(ui, owner);
  }
  assert.equal(sources.size, 4);
  assert.deepEqual([...new ui.window.FormData(ui.get("#settingsForm"))], [...before]);
  assert.equal(await rawState(ui.factory), undefined);
});

test("tab switches preserve drafts and save all preference fields together once", async (t) => {
  const factory = new IDBFactory();
  const before = initialState();
  await rawState(factory, before);
  const ui = await mount(t, factory, "#settings");
  ui.fill("budget", "12.50", "#settingsForm");
  ui.fill("householdSize", 2, "#settingsForm");
  ui.fill("shoppingFrequency", 10, "#settingsForm");
  tab(ui, "products").click();
  ui.change('#settingsForm [name="fragranceFree"]', true);
  const brand = ui.get('#settingsForm [name="preferredBrands"]');
  ui.change('#settingsForm [name="preferredBrands"]', true);
  const brandValue = brand.value;
  ui.change('#settingsForm [name="ecoPackaging"]', true);
  tab(ui, "routines").click();
  tab(ui, "household").click();
  assert.equal(ui.get('#settingsForm [name="budget"]').value, "12.50");
  assert.deepEqual(await rawState(factory), before);
  tab(ui, "products").click();
  ui.get('#settingsForm [type="submit"]').focus();
  ui.submit("#settingsForm");
  await ui.settled();
  selected(ui, "products");
  assert.equal(ui.document.activeElement, ui.get('#settingsForm [type="submit"]'));
  const saved = await rawState(factory);
  assert.equal(saved.revision, before.revision + 1);
  assert.equal(saved.prefs.budget, 1250);
  assert.equal(saved.prefs.householdSize, 2);
  assert.equal(saved.prefs.shoppingFrequency, 10);
  assert.equal(saved.prefs.fragranceFree, true);
  assert.ok(saved.prefs.preferredBrands.includes(brandValue));
  assert.equal(saved.prefs.priceWeight, before.prefs.priceWeight);
  assert.equal(saved.prefs.ecoPackaging, true);
  assert.equal(saved.categories[0].daily, before.categories[0].daily * 2 / before.prefs.householdSize);
  ui.submit("#settingsForm");
  await ui.settled();
  assert.equal((await rawState(factory)).categories[0].daily, saved.categories[0].daily);
});

test("saving reveals and focuses invalid fields in a hidden tab", async (t) => {
  const ui = await mount(t, new IDBFactory(), "#settings");
  ui.fill("nextShoppingDate", "", "#settingsForm");
  tab(ui, "products").click();
  ui.submit("#settingsForm");
  selected(ui, "household");
  assert.equal(ui.document.activeElement, ui.get('#settingsForm [name="nextShoppingDate"]'));
  assert.equal(await rawState(ui.factory), undefined);
  ui.fill("shoppingFrequency", 0, "#settingsForm");
  ui.fill("nextShoppingDate", todayISO(), "#settingsForm");
  tab(ui, "products").click();
  ui.submit("#settingsForm");
  selected(ui, "household");
  assert.equal(ui.document.activeElement, ui.get('#settingsForm [name="shoppingFrequency"]'));
  assert.equal(await rawState(ui.factory), undefined);
});

test("compact setup dialog previews drafts without saving and keeps the original save flow", async (t) => {
  const factory = new IDBFactory();
  const before = initialState();
  await rawState(factory, before);
  const ui = await mount(t, factory, "#settings");
  ui.fill("budget", "12.50", "#settingsForm");
  ui.fill("nextShoppingDate", "2027-01-10", "#settingsForm");
  const opener = ui.get("#preferenceImpact .workspace-detail-open");
  assert.equal(opener.textContent, "Your setup at a glance");
  assert.equal(opener.getAttribute("aria-haspopup"), "dialog");
  opener.focus();
  opener.click();
  const dialog = ui.get("#preferenceImpact dialog");
  assert.equal(dialog.open, true);
  assert.equal(dialog.querySelectorAll(".impact-facts > div").length, 3);
  assert.equal(dialog.querySelectorAll("input, select, textarea, .impact-essentials").length, 0);
  assert.equal(dialog.querySelectorAll("dd")[0].textContent, "£12.50");
  assert.equal(dialog.querySelectorAll("dd")[1].textContent, "10 Jan 2027");
  assert.equal(dialog.querySelector(".field-hint").textContent, "Save settings to apply. Review your list in Shop.");
  assert.deepEqual(await rawState(factory), before);
  dialog.querySelector("[data-workspace-close]").click();
  dialog.dispatchEvent(new ui.window.Event("close"));
  assert.equal(dialog.open, false);
  assert.equal(ui.document.activeElement, opener);
  ui.submit("#settingsForm");
  await ui.settled();
  const saved = await rawState(factory);
  assert.equal(saved.prefs.budget, 1250);
  assert.equal(saved.prefs.nextShoppingDate, "2027-01-10");
  assert.equal(saved.revision, before.revision + 1);
  assert.deepEqual(saved.categories, before.categories);
  assert.deepEqual(saved.ledger, before.ledger);
  assert.deepEqual(saved.tasks, before.tasks);
});

test("preference save keeps an unsubmitted routine draft without saving it", async (t) => {
  const ui = await mount(t, new IDBFactory(), "#settings");
  tab(ui, "routines").click();
  ui.fill("label", "Guests", "#adjustmentForm");
  ui.fill("multiplier", 1.5, "#adjustmentForm");
  tab(ui, "household").click();
  ui.fill("budget", 13, "#settingsForm");
  ui.submit("#settingsForm");
  await ui.settled();
  selected(ui, "household");
  tab(ui, "routines").click();
  assert.equal(ui.get('#adjustmentForm [name="label"]').value, "Guests");
  assert.equal(ui.get('#adjustmentForm [name="multiplier"]').value, "1.5");
  assert.equal((await rawState(ui.factory)).prefs.adjustments.length, 0);
  ui.submit("#adjustmentForm");
  await ui.settled();
  selected(ui, "routines");
  assert.equal(ui.get('#adjustmentForm [name="label"]').value, "");
  assert.equal((await rawState(ui.factory)).prefs.adjustments[0].label, "Guests");
  assert.equal(ui.get(".routine-history").hidden, false);
});

test("saving and removing routines do not overwrite unsubmitted preferences or routine entries", async (t) => {
  const factory = new IDBFactory();
  const before = initialState();
  await rawState(factory, before);
  const ui = await mount(t, factory, "#settings");
  ui.fill("budget", 11, "#settingsForm");
  tab(ui, "products").click();
  ui.change('#settingsForm [name="ecoPackaging"]', !before.prefs.ecoPackaging);
  ui.change('#settingsForm [name="fragranceFree"]', !before.prefs.fragranceFree);
  tab(ui, "routines").click();
  assert.equal(ui.get("#settingsForm").hidden, true);
  ui.fill("label", "Holiday", "#adjustmentForm");
  ui.submit("#adjustmentForm");
  await ui.settled();
  selected(ui, "routines");
  assert.equal((await rawState(factory)).prefs.budget, before.prefs.budget);
  assert.equal(ui.get('#settingsForm [name="budget"]').value, "11");
  assert.equal(ui.get('#settingsForm [name="ecoPackaging"]').checked, !before.prefs.ecoPackaging);
  assert.equal(ui.get('#settingsForm [name="fragranceFree"]').checked, !before.prefs.fragranceFree);
  ui.fill("label", "Next visit", "#adjustmentForm");
  ui.get('[data-workspace="routines"] [data-workspace-tab="saved"]').click();
  ui.get("[data-remove-adjustment]").focus();
  ui.get("[data-remove-adjustment]").click();
  await ui.settled();
  selected(ui, "routines");
  assert.equal(ui.document.activeElement, tab(ui, "routines"));
  assert.equal(ui.get('#adjustmentForm [name="label"]').value, "Next visit");
  assert.equal((await rawState(factory)).prefs.adjustments.length, 0);
  assert.equal(ui.get(".routine-history").hidden, true);
});

test("keyboard tab navigation wraps and keeps one tab in the tab order", async (t) => {
  const ui = await mount(t, new IDBFactory(), "#settings");
  const press = (key) => ui.document.activeElement.dispatchEvent(
    new ui.window.KeyboardEvent("keydown", { key, bubbles: true }),
  );
  tab(ui, "household").focus();
  for (const [key, name] of [["ArrowRight", "products"], ["End", "routines"],
    ["ArrowRight", "household"], ["ArrowLeft", "routines"], ["Home", "household"]]) {
    press(key);
    selected(ui, name);
    assert.equal(ui.document.activeElement, tab(ui, name));
    assert.equal(ui.document.querySelectorAll('[data-preference-tab][tabindex="0"]').length, 1);
  }
});

test("a failed preference save keeps the selected tab, entries and focus", async (t) => {
  const ui = await mount(t, new IDBFactory(), "#settings");
  tab(ui, "products").click();
  ui.change('#settingsForm [name="ecoPackaging"]', true);
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function () { throw new Error("Simulated write failure"); };
  t.after(() => { IDBObjectStore.prototype.put = put; });
  ui.get('#settingsForm [type="submit"]').focus();
  ui.submit("#settingsForm");
  await ui.settled();
  selected(ui, "products");
  assert.match(ui.status(), /Save failed/);
  assert.equal(ui.get('#settingsForm [name="ecoPackaging"]').checked, true);
  assert.equal(ui.document.activeElement, ui.get('#settingsForm [type="submit"]'));
  assert.equal(await rawState(ui.factory), undefined);
});
