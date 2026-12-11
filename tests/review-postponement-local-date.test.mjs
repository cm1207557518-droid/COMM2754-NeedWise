import test from "node:test";
import assert from "node:assert/strict";
import * as sourceHousehold from "../src/household.js";
import * as publishedHousehold from "../docs/assets/household.js";

function browserOffset(t, hours) {
  const offset = hours * 60 * 60 * 1000;
  // Model the browser's calendar explicitly without relying on the test host.
  for (const [local, utc] of [
    ["getFullYear", "getUTCFullYear"],
    ["getMonth", "getUTCMonth"],
    ["getDate", "getUTCDate"],
  ]) {
    t.mock.method(Date.prototype, local, function () {
      return new Date(this.getTime() + offset)[utc]();
    });
  }
}

function postponedState(updatedAt = "2020-12-10T12:00:00.000Z") {
  const originalTask = {
    id: "auto-soap-0", categoryId: "soap", productId: "local-soap",
    count: 1, date: "2020-12-10",
  };
  const selection = {
    missionId: "old-trip", task: originalTask,
    productName: "Old confirmed hand wash", pack: 100, unit: "ml",
    quantity: 100, cost: 100,
  };
  return {
    categories: [{ id: "soap", name: "Hand wash", unit: "ml", stock: 10,
      stockDate: "2020-12-10", stockMethod: "measured" }],
    prefs: { budget: 3000, monthlyBudget: 5000 },
    customProducts: [], ledger: [], events: [], revision: 7,
    tasks: [{ ...originalTask, date: "2020-12-11", status: "postponed",
      manual: true, updatedAt, missionSelection: selection }],
    mission: {
      id: "new-trip", stage: "shopping", startedAt: "2020-12-11",
      unavailableCategoryIds: [],
      plan: [{ taskId: originalTask.id, categoryId: originalTask.categoryId,
        productId: originalTask.productId, count: 1, date: "2020-12-11",
        productName: "New confirmed hand wash", pack: 200, unit: "ml", cost: 300 }],
    },
  };
}

for (const [label, household] of [
  ["source", sourceHousehold], ["published", publishedHousehold],
]) {
  const { completeTask, postponeMissionSelection, taskPurchase } = household;

  test(`${label}: UTC-08 previous local-day postponement uses the next confirmed trip`, (t) => {
    browserOffset(t, -8);
    const state = postponedState("2020-12-11T02:30:00.000Z");
    const before = structuredClone(state);
    const purchase = taskPurchase(state, "auto-soap-0", "2020-12-11", "mission");
    assert.equal(purchase.cost, 300);
    assert.equal(purchase.pack, 200);
    assert.equal(purchase.quantity, 200);
    assert.equal(purchase.productName, "New confirmed hand wash");
    assert.deepEqual(state, before);
  });

  test(`${label}: UTC+08 same local-day foreign postponement remains blocked`, (t) => {
    browserOffset(t, 8);
    const state = postponedState("2020-12-10T23:00:00.000Z");
    const before = structuredClone(state);
    assert.throws(() => taskPurchase(state, "auto-soap-0", "2020-12-11", "mission"),
      /another trip/);
    assert.deepEqual(state, before);
  });

  test(`${label}: local midnight is excluded while the preceding minute is accepted`, (t) => {
    for (const [offset, preceding, midnight] of [
      [-8, "2020-12-11T07:59:00.000Z", "2020-12-11T08:00:00.000Z"],
      [8, "2020-12-10T15:59:00.000Z", "2020-12-10T16:00:00.000Z"],
    ]) {
      browserOffset(t, offset);
      const previous = postponedState(preceding);
      assert.equal(taskPurchase(previous, "auto-soap-0", "2020-12-11", "mission").cost, 300);
      const sameDay = postponedState(midnight);
      assert.throws(() => taskPurchase(sameDay, "auto-soap-0", "2020-12-11", "mission"),
        /another trip/);
      t.mock.restoreAll();
    }
  });

  test(`${label}: historical damaged or out-of-range timestamps do not authorize reuse`, (t) => {
    browserOffset(t, -8);
    for (const updatedAt of [undefined, null, "", "not-a-timestamp",
      "+010000-12-10T12:00:00.000Z", "-000001-12-10T12:00:00.000Z"]) {
      for (const legacyEdit of [false, true]) {
        const state = postponedState();
        state.tasks[0].updatedAt = updatedAt;
        if (legacyEdit) {
          delete state.tasks[0].missionSelection;
          state.tasks[0].count = 2;
        }
        const before = structuredClone(state);
        assert.throws(() => taskPurchase(state, "auto-soap-0", "2020-12-11", "mission"),
          legacyEdit ? /confirmation/ : /another trip/);
        assert.deepEqual(state, before);
      }
    }
  });

  test(`${label}: a previous local day cannot bypass malformed or mismatched snapshots`, (t) => {
    browserOffset(t, -8);
    for (const [damage, expected] of [
      [(state) => { state.tasks[0].missionSelection.quantity = -1; }, /no longer matches/],
      [(state) => { state.tasks[0].missionSelection.cost = null; }, /no longer matches/],
      [(state) => { state.tasks[0].missionSelection.unit = "packs"; }, /no longer matches/],
      [(state) => { state.tasks[0].missionSelection.task.date = "2020-02-30"; }, /no longer matches/],
      [(state) => { state.tasks[0].missionSelection.missionId = null; }, /another trip/],
      [(state) => { state.tasks[0].missionSelection.task.count = 2; }, /no longer matches/],
      [(state) => { state.mission.plan[0].count = 2; }, /another trip/],
      [(state) => { state.mission.plan[0].productId = "different-product"; }, /another trip/],
    ]) {
      const state = postponedState("2020-12-11T02:30:00.000Z");
      damage(state);
      const before = structuredClone(state);
      assert.throws(() => taskPurchase(state, "auto-soap-0", "2020-12-11", "mission"), expected);
      assert.deepEqual(state, before);
    }
  });

  test(`${label}: general foreign selections remain blocked despite an earlier local day`, (t) => {
    browserOffset(t, -8);
    for (const change of [
      (state) => { state.tasks[0].status = "planned"; },
      (state) => { state.tasks[0].manual = false; },
      (state) => { state.tasks[0].missionSelection.missionId = ""; },
    ]) {
      const state = postponedState("2020-12-11T02:30:00.000Z");
      change(state);
      const before = structuredClone(state);
      assert.throws(() => taskPurchase(state, "auto-soap-0", "2020-12-11", "mission"),
        /another trip/);
      assert.deepEqual(state, before);
    }
  });

  test(`${label}: repeated postponement preserves frozen terms and long-term task fields`, () => {
    const state = postponedState();
    state.mission.id = "old-trip";
    state.mission.startedAt = "2020-12-10";
    const before = structuredClone(state);
    const selection = state.tasks[0].missionSelection;
    postponeMissionSelection(state, { id: "auto-soap-0", date: "2020-12-30" }, "2020-12-10");
    postponeMissionSelection(state, { id: "auto-soap-0", date: "2021-01-10" }, "2020-12-10");
    assert.equal(state.tasks[0].date, "2021-01-10");
    assert.equal(state.tasks[0].status, "postponed");
    assert.equal(state.tasks[0].missionSelection, selection);
    assert.deepEqual(selection, before.tasks[0].missionSelection);
    assert.deepEqual(Object.keys(state.tasks[0]).sort(), Object.keys(before.tasks[0]).sort());
    for (const key of ["categories", "ledger", "prefs", "mission", "revision"])
      assert.deepEqual(state[key], before[key]);
  });

  test(`${label}: a UTC+08 same-day legacy edit can reuse its confirmed product terms`, (t) => {
    browserOffset(t, 8);
    const state = postponedState("2020-12-10T23:00:00.000Z");
    delete state.tasks[0].missionSelection;
    state.tasks[0].count = 2;
    const before = structuredClone(state);
    const purchase = taskPurchase(state, "auto-soap-0", "2020-12-11", "mission");
    assert.equal(purchase.cost, 600);
    assert.equal(purchase.quantity, 400);
    assert.deepEqual(state, before);
  });

  test(`${label}: a UTC-08 previous-day legacy edit still requires confirmation`, (t) => {
    browserOffset(t, -8);
    const state = postponedState("2020-12-11T02:30:00.000Z");
    delete state.tasks[0].missionSelection;
    state.tasks[0].count = 2;
    const before = structuredClone(state);
    assert.throws(() => taskPurchase(state, "auto-soap-0", "2020-12-11", "mission"),
      /confirmation/);
    assert.deepEqual(state, before);
  });

  test(`${label}: cross-day purchase records the new trip once without altering its plan`, (t) => {
    browserOffset(t, -8);
    const state = postponedState("2020-12-11T02:30:00.000Z");
    const mission = structuredClone(state.mission);
    completeTask(state, "auto-soap-0", "2020-12-11", "mission");
    assert.equal(state.categories[0].stock, 210);
    assert.equal(state.ledger.length, 1);
    assert.equal(state.ledger[0].cost, 300);
    assert.equal(state.ledger[0].quantity, 200);
    assert.equal(state.ledger[0].missionId, "new-trip");
    assert.equal(state.prefs.budget, 2700);
    assert.equal(state.tasks[0].status, "completed");
    assert.equal(state.revision, 7);
    assert.deepEqual(state.mission, mission);
    const beforeDuplicate = structuredClone(state);
    assert.throws(() => completeTask(state, "auto-soap-0", "2020-12-11", "mission"),
      /already recorded/);
    assert.deepEqual(state, beforeDuplicate);
  });
}
