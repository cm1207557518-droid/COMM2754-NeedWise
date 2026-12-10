import test from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { mount, rawState } from "./dom-helper.mjs";
import { initialState } from "../src/storage.js";
import { addDays, todayISO } from "../src/engine.js";
import { taskList } from "../src/household.js";

function fixture() {
  const state = initialState();
  state.categories = state.categories.slice(0, 3).map((category) => ({ ...category, stock: 0, daily: 1, safetyStock: 0, stockDate: todayISO(), observations: [], history: [] }));
  Object.assign(state.prefs, { horizon: 7, budget: 10000, monthlyBudget: 10000, adjustments: [] });
  state.customProducts = state.categories.map((category, index) => ({ id: `checked-${index}`, category: category.id, name: `Checked ${category.name}`, brand: `Brand ${index}`, pack: 250, price: 100, fragrance: "no", ingredients: ["Water"], ingredientsKnown: true, eco: "unknown", barcode: `TEST-${index}`, discount: 0, priceType: "snapshot", priceDate: todayISO(), source: "Reviewed label" }));
  const suggested = taskList(state);
  state.tasks = state.categories.map((category, index) => ({ ...suggested.find((task) => task.categoryId === category.id), productId: `checked-${index}`, count: 1, date: addDays(todayISO(), (index - 1) * 2), status: index === 0 ? "postponed" : "planned", manual: true, updatedAt: todayISO() + "T00:00:00.000Z" }));
  return state;
}

async function calendar(t, configure = () => {}) {
  const factory = new IDBFactory();
  const state = fixture();
  configure(state);
  await rawState(factory, state);
  const ui = await mount(t, factory, "#calendar");
  return { ...ui, source: state };
}

test("pending purchases highlight their own dates instead of creating a separate task list", async (t) => {
  const ui = await calendar(t);
  assert.doesNotMatch(ui.get("#content").textContent, /Upcoming & overdue|View date/);
  assert.ok(ui.get("#calendarExport").closest(".calendar-controls"));
  for (const [offset, status] of [[-2, "overdue"], [0, "due"], [2, "planned"]]) {
    const day = ui.get(`.calendar-day[data-calendar-date="${addDays(todayISO(), offset)}"]`);
    assert.ok(day.classList.contains("has-purchases"));
    assert.ok(day.classList.contains(`calendar-purchase-${status}`));
    assert.match(day.querySelector(".calendar-purchase-tag").textContent, status === "due" ? /1 due today/ : new RegExp(`1 ${status}`));
    assert.equal(day.dataset.calendarTabOpen, "purchases");
  }
});

test("one date includes every pending essential, regardless of the stock selector", async (t) => {
  const ui = await calendar(t, (state) => { state.tasks[0].date = todayISO(); });
  const dateSelector = `.calendar-day[data-calendar-date="${todayISO()}"]`;
  ui.change("#calendarCategory", ui.source.categories[2].id);
  const before = await rawState(ui.factory);
  assert.equal(ui.get(`${dateSelector} .calendar-purchase-tag`).textContent, "2 due today");
  assert.match(ui.get(dateSelector).getAttribute("aria-label"), /Toothpaste/);
  assert.match(ui.get(dateSelector).getAttribute("aria-label"), /Laundry detergent/);
  ui.get(dateSelector).click();
  assert.equal(ui.get("#calendarPanel-purchases").hidden, false);
  assert.equal(ui.get("#calendarPanel-stock").hidden, true);
  assert.equal(ui.get("#calendarDateTitle").textContent, "Purchases on this date");
  assert.equal(ui.document.querySelectorAll("#calendarPanel-purchases .calendar-task").length, 2);
  ui.get("[data-close-calendar]").click();
  assert.equal(ui.document.activeElement.dataset.calendarDate, todayISO());
  assert.deepEqual(await rawState(ui.factory), before);
});

test("the forecast switch changes estimated stock but never hides pending purchase reminders", async (t) => {
  const ui = await calendar(t, (state) => { state.tasks[0].date = todayISO(); });
  const day = `.calendar-day[data-calendar-date="${todayISO()}"]`;
  const amount = ui.get(`${day} .calendar-full-amount`).textContent;
  const before = await rawState(ui.factory);
  ui.change("#includePlanned", false);
  assert.notEqual(ui.get(`${day} .calendar-full-amount`).textContent, amount);
  assert.equal(ui.get(`${day} .calendar-purchase-tag`).textContent, "2 due today");
  assert.deepEqual(await rawState(ui.factory), before);
});

test("completed and cancelled purchases are not highlighted as pending", async (t) => {
  const ui = await calendar(t, (state) => {
    state.tasks[0].status = "completed";
    state.categories[0].stock = 10000;
    state.tasks[1].status = "cancelled";
  });
  for (const offset of [-2, 0]) {
    const day = ui.get(`.calendar-day[data-calendar-date="${addDays(todayISO(), offset)}"]`);
    assert.equal(day.classList.contains("has-purchases"), false);
    assert.equal(day.querySelector(".calendar-purchase-tag"), null);
  }
  assert.equal(ui.document.querySelector(".calendar-overdue-link"), null);
  assert.ok(ui.get(`.calendar-day[data-calendar-date="${addDays(todayISO(), 2)}"]`).classList.contains("has-purchases"));
});

test("a blocked task remains discoverable but is marked for review rather than usable stock", async (t) => {
  const ui = await calendar(t, (state) => {
    state.tasks[0].date = todayISO();
    state.prefs.excludedBrands = ["Brand 0"];
  });
  const day = `.calendar-day[data-calendar-date="${todayISO()}"]`;
  assert.match(ui.get(day).textContent, /Needs review/);
  assert.match(ui.get(day).getAttribute("aria-label"), /Toothpaste: needs review/);
  assert.equal(ui.get(`${day} .calendar-full-amount`).textContent.trim(), "0 ml");
  ui.get(day).click();
  assert.equal(ui.document.querySelector('#calendarPanel-purchases [data-complete-task]'), null);
  assert.ok(ui.get('#calendarPanel-purchases [data-go="shopping"]'));
  assert.equal((await rawState(ui.factory)).ledger.length, 0);
});

test("an overdue shortcut opens its actual month and restores focus without a bottom list", async (t) => {
  const overdueDate = addDays(todayISO(), -40);
  const ui = await calendar(t, (state) => { state.tasks[0].date = overdueDate; });
  const before = await rawState(ui.factory);
  ui.get(".calendar-overdue-link").click();
  assert.equal(ui.get("#calendarDateLabel").textContent, overdueDate);
  assert.equal(ui.get("#calendarPanel-purchases").hidden, false);
  assert.ok(ui.get(`.calendar-day[data-calendar-date="${overdueDate}"]`).classList.contains("calendar-purchase-overdue"));
  ui.get("[data-close-calendar]").click();
  assert.equal(ui.document.activeElement, ui.get(".calendar-overdue-link"));
  assert.deepEqual(await rawState(ui.factory), before);
});
