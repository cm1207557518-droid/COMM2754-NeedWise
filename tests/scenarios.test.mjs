import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import {
  readScenario,
  scenarioType,
  scenariosOn,
  scenarioMultiplier,
} from "../src/scenarios.js";
import { renderConsumptionCalendar } from "../src/calendar-view.js";
import { initialState } from "../src/storage.js";
import { todayISO, addDays, estimateDemand } from "../src/engine.js";

const date = todayISO();
const visitors = () => ({
  id: "guests",
  label: "Guests",
  scenarioType: "visitors",
  start: date,
  end: addDays(date, 2),
  multiplier: 4,
});

test("scenario ranges include both endpoints and old multiplier-only records stay custom", () => {
  const prefs = { adjustments: [visitors()] };
  assert.equal(scenariosOn(prefs, addDays(date, -1)).length, 0);
  assert.equal(scenariosOn(prefs, date).length, 1);
  assert.equal(scenariosOn(prefs, addDays(date, 2)).length, 1);
  assert.equal(scenariosOn(prefs, addDays(date, 3)).length, 0);
  assert.equal(scenarioType({ multiplier: 4 }), "custom");
});

test("overlapping factors multiply without truncating and an away pause is zero", () => {
  const prefs = { adjustments: [visitors(), { ...visitors(), id: "other" }] };
  assert.equal(scenarioMultiplier(prefs, date), 16);
  prefs.adjustments.push({
    ...visitors(),
    id: "away",
    scenarioType: "away",
    multiplier: 0,
  });
  assert.equal(scenarioMultiplier(prefs, date), 0);
});

test("scenario input rejects invalid dates and factors and normalises an explicit pause", () => {
  assert.equal(
    readScenario({ ...visitors(), scenarioType: "away", multiplier: "4" })
      .multiplier,
    0,
  );
  assert.equal(readScenario({ ...visitors(), multiplier: "" }).multiplier, 4);
  for (const change of [
    { start: "2026-02-30" },
    { end: addDays(date, -1) },
    { multiplier: "6" },
    { multiplier: "NaN" },
    { scenarioType: "unrecognised" },
  ])
    assert.throws(() => readScenario({ ...visitors(), ...change }));
});

test("calendar uses labels rather than full backgrounds or ambiguous percentage bars", () => {
  const state = initialState();
  state.prefs.adjustments = [visitors()];
  const dom = new JSDOM(
    renderConsumptionCalendar(state, {
      date,
      month: date.slice(0, 7),
      categoryId: state.categories[0].id,
      view: "week",
      includePlan: true,
    }),
  );
  const day = dom.window.document.querySelector(
    `[data-calendar-date="${date}"]`,
  );
  assert.ok(day.querySelector(".scenario-visitors .scenario-swatch"));
  assert.equal(day.querySelector(".track"), null);
  assert.equal(day.classList.contains("predicted-empty"), false);
  assert.equal(day.classList.contains("planned-refill"), false);
  assert.equal(scenarioMultiplier(state.prefs, date), 4);
  const base = { ...state.prefs, adjustments: [] };
  assert.equal(
    estimateDemand(state.categories[0], state.prefs, 1, date),
    estimateDemand(state.categories[0], base, 1, date) * 4,
  );
  dom.window.close();
});

test("planned refill switch never hides scenario labels or counts another essential", () => {
  const state = initialState();
  state.prefs.adjustments = [
    visitors(),
    { ...visitors(), id: "overlap", scenarioType: "custom", multiplier: 1.5 },
  ];
  state.categories[0].stock = 10000;
  const options = {
    date,
    month: date.slice(0, 7),
    categoryId: state.categories[0].id,
    view: "day",
  };
  for (const includePlan of [false, true]) {
    const dom = new JSDOM(
      renderConsumptionCalendar(state, { ...options, includePlan }),
    );
    const day = dom.window.document.querySelector(
      `[data-calendar-date="${date}"]`,
    );
    assert.ok(day.querySelector(".calendar-scenario-summary"));
    assert.equal(day.querySelector(".calendar-status-planned"), null);
    assert.equal(
      dom.window.document.querySelectorAll(".scenario-detail").length,
      2,
    );
    dom.window.close();
  }
});
import "./template-document.mjs";
