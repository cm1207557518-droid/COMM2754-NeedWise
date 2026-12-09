import test from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { mount, rawState } from "./dom-helper.mjs";
import { initialState } from "../src/storage.js";
import { addDays, todayISO } from "../src/engine.js";

async function calendar(t) {
  const factory = new IDBFactory();
  const state = initialState();
  state.prefs.adjustments = [{ id: "guests", label: "Weekend guests", scenarioType: "visitors", start: todayISO(), end: addDays(todayISO(), 3), multiplier: 4 }];
  await rawState(factory, state);
  return mount(t, factory, "#calendar");
}

test("date details are initially hidden and open as a modal on the current calendar", async (t) => {
  const ui = await calendar(t);
  assert.equal(ui.get("#calendarDateDialog").open, false);
  assert.equal(ui.document.querySelector("#content > .grid2"), null);
  const date = addDays(todayISO(), 1);
  ui.get(`.calendar-day[data-calendar-date="${date}"]`).click();
  assert.equal(ui.get("#calendarDateDialog").open, true);
  assert.equal(ui.get("#calendarDateLabel").textContent, date);
  assert.equal(ui.window.location.hash, "#calendar");
  assert.equal(ui.document.activeElement, ui.get("[data-close-calendar]"));
  ui.get("[data-close-calendar]").click();
  assert.equal(ui.get("#calendarDateDialog").open, false);
  assert.equal(ui.document.activeElement.dataset.calendarDate, date);
  assert.equal(ui.document.activeElement.getAttribute("aria-pressed"), "true");
});

test("detail tabs show only their own panel and support arrow, Home and End keys", async (t) => {
  const ui = await calendar(t);
  const before = await rawState(ui.factory);
  ui.get(`.calendar-day[data-calendar-date="${todayISO()}"]`).click();
  ui.get('[data-calendar-tab="scenarios"]').click();
  assert.equal(ui.get("#calendarPanel-stock").hidden, true);
  assert.equal(ui.get("#calendarPanel-scenarios").hidden, false);
  assert.match(ui.get("#calendarPanel-scenarios").textContent, /Weekend guests/);
  const press = (key) => ui.document.activeElement.dispatchEvent(new ui.window.KeyboardEvent("keydown", { key, bubbles: true }));
  press("ArrowRight");
  assert.equal(ui.document.activeElement.dataset.calendarTab, "purchases");
  assert.equal(ui.get("#calendarPanel-purchases").hidden, false);
  press("Home");
  assert.equal(ui.document.activeElement.dataset.calendarTab, "stock");
  press("End");
  assert.equal(ui.document.activeElement.dataset.calendarTab, "purchases");
  assert.equal(ui.document.querySelectorAll('#calendarDateDialog [role="tab"][tabindex="0"]').length, 1);
  assert.deepEqual(await rawState(ui.factory), before);
});

test("Escape and native close restore the selected date without changing saved data", async (t) => {
  const ui = await calendar(t);
  const date = todayISO();
  const open = () => ui.get(`.calendar-day[data-calendar-date="${date}"]`).click();
  open();
  ui.get("#calendarDateDialog").dispatchEvent(new ui.window.Event("cancel", { cancelable: true }));
  assert.equal(ui.get("#calendarDateDialog").open, false);
  assert.equal(ui.document.activeElement.dataset.calendarDate, date);
  open();
  ui.get("#calendarDateDialog").close();
  ui.get("#calendarDateDialog").dispatchEvent(new ui.window.Event("close"));
  assert.equal(ui.document.activeElement.dataset.calendarDate, date);
});

test("saving a scenario returns to its detail tab with fresh data and a visible focus target", async (t) => {
  const ui = await calendar(t);
  ui.get(`.calendar-day[data-calendar-date="${todayISO()}"]`).click();
  ui.get('[data-calendar-tab="scenarios"]').click();
  ui.get('#calendarDateDialog [data-edit-scenario="guests"]').click();
  const oldDialog = ui.get("#calendarDateDialog");
  assert.equal(ui.get("#scenarioDialog").open, true);
  ui.fill("label", "Updated guests", "#scenarioForm");
  ui.submit("#scenarioForm");
  await ui.settled();
  assert.equal(ui.get("#calendarDateDialog").open, true);
  assert.equal(ui.get("#scenarioDialog").open, false);
  assert.equal(ui.get("#calendarPanel-scenarios").hidden, false);
  assert.match(ui.get("#calendarPanel-scenarios").textContent, /Updated guests/);
  assert.equal(ui.document.activeElement, ui.get('#calendarDateDialog [data-edit-scenario="guests"]'));
  oldDialog.dispatchEvent(new ui.window.Event("close"));
  assert.equal(ui.get("#calendarDateDialog").open, true, "A queued old close cannot hide the replacement dialog");
  assert.equal((await rawState(ui.factory)).ledger.length, 0);
});

test("an invalid scenario remains in its editor over the date details", async (t) => {
  const ui = await calendar(t);
  ui.get(`.calendar-day[data-calendar-date="${todayISO()}"]`).click();
  ui.get('[data-calendar-tab="scenarios"]').click();
  ui.get('#calendarDateDialog [data-edit-scenario="guests"]').click();
  ui.fill("end", "2020-01-01", "#scenarioForm");
  ui.submit("#scenarioForm");
  assert.equal(ui.get("#scenarioDialog").open, true);
  assert.equal(ui.get("#calendarDateDialog").open, true);
  assert.equal(ui.get("#scenarioError").hidden, false);
  assert.equal((await rawState(ui.factory)).prefs.adjustments[0].label, "Weekend guests");
});

test("adjacent-month cells show details without changing the visible month", async (t) => {
  const ui = await calendar(t);
  const heading = ui.get(".calendar-period h2").textContent;
  const adjacent = ui.get(".calendar-day.outside-month").dataset.calendarDate;
  ui.get(".calendar-day.outside-month").click();
  assert.equal(ui.get("#calendarDateLabel").textContent, adjacent);
  assert.equal(ui.get(".calendar-period h2").textContent, heading);
  ui.get("[data-close-calendar]").click();
  assert.equal(ui.document.activeElement.dataset.calendarDate, adjacent);
});

test("leaving read-only details needs no discard confirmation and does not reopen a stale modal", async (t) => {
  const ui = await calendar(t);
  let confirmations = 0;
  ui.window.confirm = () => { confirmations++; return true; };
  ui.get(`.calendar-day[data-calendar-date="${todayISO()}"]`).click();
  ui.get('[data-calendar-tab="purchases"]').click();
  ui.get('#calendarPanel-purchases [data-go="shopping"]').click();
  assert.equal(ui.window.location.hash, "#shopping");
  assert.equal(confirmations, 0);
  ui.nav("calendar");
  assert.equal(ui.get("#calendarDateDialog").open, false);
});
