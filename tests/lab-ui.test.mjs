import { test } from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { initialState } from "../src/storage.js";
import { mount, rawState } from "./dom-helper.mjs";

async function labUI(t) {
  const factory = new IDBFactory();
  const state = initialState();
  state.setupCompleted = true;
  await rawState(factory, state);
  return mount(t, factory, "#lab");
}

test("interactive lab exposes three computed strategies and trace evidence", async (t) => {
  const ui = await labUI(t);
  assert.equal(ui.document.querySelectorAll("[data-lab-strategy]").length, 3);
  assert.equal(ui.document.querySelectorAll(".lab-trace-table").length, 3);
  assert.match(ui.get("#labResults").textContent, /monthly cap/);
  assert.match(
    ui.get("#content").textContent,
    /not a trace of the internal search/,
  );
  assert.match(ui.get("#content").textContent, /inventory order/);
});

test("changing experiment inputs recalculates without writing or creating a household draft", async (t) => {
  const ui = await labUI(t);
  const before = await rawState(ui.factory);
  const old = ui.get("#labResults").textContent;
  ui.fill("budget", 1, "#labExperimentForm");
  ui.fill("horizon", 60, "#labExperimentForm");
  ui.fill("multiplier", 2, "#labExperimentForm");
  assert.notEqual(ui.get("#labResults").textContent, old);
  assert.match(ui.get("#labResults").textContent, /£1\.00 available/);
  assert.match(ui.get("#labResults").textContent, /60\s+days/);
  ui.submit("#labExperimentForm");
  assert.deepEqual(await rawState(ui.factory), before);
  let asked = false;
  ui.window.confirm = () => {
    asked = true;
    return false;
  };
  ui.nav("shopping");
  assert.equal(asked, false);
  assert.match(ui.get("h1").textContent, /confidence/);
});

test("invalid experiment values preserve the last valid result and saved household", async (t) => {
  const ui = await labUI(t);
  const before = await rawState(ui.factory);
  const valid = ui.get("#labResults").textContent;
  ui.fill("horizon", 0, "#labExperimentForm");
  assert.equal(ui.get("#labResults").textContent, valid);
  assert.match(
    ui.get("#labStatus").textContent,
    /previous results are unchanged/,
  );
  assert.deepEqual(await rawState(ui.factory), before);
});
