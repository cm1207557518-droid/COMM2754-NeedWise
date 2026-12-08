import { test } from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { addDays, todayISO } from "../src/engine.js";
import {
  initialState,
  load,
  save,
  StorageConflictError,
} from "../src/storage.js";
import { completeTask, modifyTask, recordStock } from "../src/household.js";
import {
  startMission,
  missionChecks,
  confirmMissionCheck,
  prepareMission,
  startMissionShopping,
  missionSummary,
  setMissionUnavailable,
  finishMission,
} from "../src/mission.js";

function household() {
  const state = initialState();
  state.categories = [
    {
      id: "soap",
      name: "Hand wash",
      unit: "ml",
      stock: 10,
      daily: 10,
      stockDate: todayISO(),
      stockMethod: "estimated",
      priority: 3,
      history: [],
      observations: [],
      safetyStock: 0,
    },
  ];
  state.prefs = {
    ...state.prefs,
    budget: 1000,
    monthlyBudget: 1000,
    horizon: 7,
    nextShoppingDate: todayISO(),
    fragranceFree: false,
    preferredBrands: [],
    excludedBrands: [],
    excludedIngredients: [],
  };
  return state;
}

function readyTrip() {
  const state = household();
  startMission(state);
  for (const check of missionChecks(state))
    confirmMissionCheck(state, check.categoryId);
  prepareMission(state);
  return state;
}

test("one trip moves from stock checks to an actual purchase and a saved review", () => {
  const state = household();
  assert.equal(missionSummary(state).stage, "idle");
  startMission(state, todayISO(), "Weekend essentials");
  assert.equal(state.mission.note, "Weekend essentials");
  assert.equal(missionChecks(state).length, 1);
  assert.throws(() => prepareMission(state), /stock checks/);
  confirmMissionCheck(state, "soap");
  assert.equal(missionSummary(state).canPrepare, true);
  prepareMission(state);
  const item = state.mission.plan[0];
  assert.equal(item.name, "Hand wash");
  assert.equal(state.mission.stage, "ready");
  startMissionShopping(state);
  assert.equal(missionSummary(state).pendingCount, 1);
  assert.throws(() => finishMission(state), /remaining purchases/);
  const beforeStock = state.categories[0].stock;
  const beforeBudget = state.prefs.budget;
  completeTask(state, item.taskId);
  const result = missionSummary(state);
  assert.equal(result.purchasedCount, 1);
  assert.equal(result.pendingCount, 0);
  assert.equal(result.actualCost, item.cost);
  assert.equal(state.categories[0].stock, beforeStock + item.count * item.pack);
  assert.equal(state.prefs.budget, beforeBudget - item.cost);
  assert.equal(state.ledger[0].missionId, state.mission.id);
  const once = structuredClone(state);
  assert.throws(() => completeTask(state, item.taskId), /already recorded/);
  assert.deepEqual(state, once);
  finishMission(state);
  assert.equal(missionSummary(state).stage, "completed");
  assert.equal(missionSummary(state).plannedCost, item.cost);
  assert.equal(missionSummary(state).actualCost, item.cost);
});

test("stock edited after confirmation must be reviewed again", () => {
  const state = readyTrip();
  recordStock(state, { categoryId: "soap", kind: "correction", quantity: 15 });
  const check = missionChecks(state)[0];
  assert.match(check.reason, /changed after/);
  assert.equal(missionSummary(state).canStartShopping, false);
  assert.throws(
    () => startMissionShopping(state),
    /checked stock record changed/,
  );
  confirmMissionCheck(state, "soap");
  prepareMission(state);
  startMissionShopping(state);
  assert.equal(state.mission.stage, "shopping");
});

test("editing a ready list requires an explicit new confirmation before shopping", () => {
  const state = readyTrip();
  const item = state.mission.plan[0];
  const snapshot = structuredClone(state.mission.plan);
  modifyTask(state, { id: item.taskId, count: item.count + 1 });
  assert.equal(missionSummary(state).planChanged, true);
  assert.deepEqual(state.mission.plan, snapshot);
  assert.throws(() => startMissionShopping(state), /plan changed/);
  prepareMission(state);
  assert.equal(state.mission.plan[0].count, item.count + 1);
  assert.equal(missionSummary(state).planChanged, false);
  startMissionShopping(state);
});

test("marking not bought changes the trip outcome without creating stock or spending", () => {
  const state = readyTrip();
  startMissionShopping(state);
  const beforeBudget = state.prefs.budget;
  const beforeStock = state.categories[0].stock;
  setMissionUnavailable(state, "soap");
  assert.equal(missionSummary(state).unavailableCount, 1);
  assert.equal(missionSummary(state).canFinish, true);
  setMissionUnavailable(state, "soap", false);
  assert.equal(missionSummary(state).pendingCount, 1);
  setMissionUnavailable(state, "soap");
  finishMission(state);
  assert.equal(state.categories[0].stock, beforeStock);
  assert.equal(state.prefs.budget, beforeBudget);
  assert.equal(state.ledger.length, 0);
  assert.equal(missionSummary(state).items[0].status, "unavailable");
});

test("receipt purchases are recognised, but a second real purchase remains recordable", () => {
  const state = readyTrip();
  startMissionShopping(state);
  const item = state.mission.plan[0];
  recordStock(state, {
    categoryId: "soap",
    kind: "purchase",
    quantity: item.pack,
    productId: item.productId,
    cost: 125,
    note: "Reviewed receipt",
  });
  assert.equal(missionSummary(state).items[0].status, "purchased");
  assert.equal(missionSummary(state).actualCost, 125);
  assert.throws(
    () => completeTask(state, item.taskId),
    /already recorded for this shop/,
  );
  recordStock(state, {
    categoryId: "soap",
    kind: "purchase",
    quantity: 10,
    cost: 50,
    note: "A separate purchase",
  });
  assert.equal(state.ledger.length, 2);
  assert.equal(missionSummary(state).actualCost, 175);
});

test("new trips retain household records and separate their actual spending", () => {
  const state = readyTrip();
  startMissionShopping(state);
  completeTask(state, state.mission.plan[0].taskId);
  finishMission(state);
  const previousMissionId = state.mission.id;
  const records = structuredClone(state.ledger);
  const categories = structuredClone(state.categories);
  startMission(state);
  assert.notEqual(state.mission.id, previousMissionId);
  assert.deepEqual(state.ledger, records);
  assert.deepEqual(state.categories, categories);
  assert.equal(missionSummary(state).actualCost, 0);
  assert.throws(() => startMission(state), /Finish the current/);
});

test("deleting an inventory item keeps its trip history and allows a not-bought outcome", async (t) => {
  useDatabase(t);
  const state = readyTrip();
  startMissionShopping(state);
  recordStock(state, { categoryId: "soap", kind: "delete", quantity: 0 });
  setMissionUnavailable(state, "soap");
  finishMission(state);
  const saved = await save(state);
  assert.equal(saved.categories.length, 0);
  assert.equal(saved.mission.plan[0].name, "Hand wash");
  assert.equal(missionSummary(saved).unavailableCount, 1);
  assert.equal(missionSummary(await load()).items[0].status, "unavailable");
});

test("the trip includes only purchases due by the next shopping visit", () => {
  const state = household();
  state.categories.push({
    id: "toothpaste",
    name: "Toothpaste",
    unit: "ml",
    stock: 120,
    daily: 10,
    stockDate: todayISO(),
    stockMethod: "measured",
    priority: 2,
    history: [],
    observations: [],
    safetyStock: 0,
  });
  state.prefs.horizon = 14;
  state.prefs.nextShoppingDate = addDays(todayISO(), 1);
  startMission(state);
  for (const check of missionChecks(state))
    confirmMissionCheck(state, check.categoryId);
  prepareMission(state);
  assert.ok(
    state.mission.plan.every((item) => item.date <= state.mission.shoppingDate),
  );
  assert.ok(
    !state.mission.plan.some((item) => item.categoryId === "toothpaste"),
  );
});

test("only a few important stock checks are requested, including missing usage", () => {
  const state = initialState();
  state.categories[0].daily = 0;
  state.categories[0].history = [];
  startMission(state);
  const checks = missionChecks(state);
  assert.ok(checks.length <= 3);
  assert.equal(checks[0].categoryId, state.categories[0].id);
  assert.equal(checks[0].needsUsage, true);
  assert.throws(
    () => confirmMissionCheck(state, checks[0].categoryId),
    /positive daily-use estimate/,
  );
  state.categories[0].daily = 1;
  for (const check of checks) confirmMissionCheck(state, check.categoryId);
  assert.equal(missionChecks(state).length, 0);
});

function useDatabase(t) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "indexedDB");
  Object.defineProperty(globalThis, "indexedDB", {
    value: new IDBFactory(),
    configurable: true,
    writable: true,
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "indexedDB", previous);
    else delete globalThis.indexedDB;
  });
}

async function oldRecord(value, version) {
  const database = await new Promise((resolve, reject) => {
    const request = indexedDB.open("needwise-v01", version);
    request.onupgradeneeded = () => request.result.createObjectStore("state");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return new Promise((resolve, reject) => {
    const tx = database.transaction("state", "readwrite");
    tx.objectStore("state").put(value, "household");
    tx.oncomplete = () => {
      database.close();
      resolve();
    };
    tx.onabort = () => {
      database.close();
      reject(tx.error);
    };
  });
}

test("a saved trip resumes and a stale tab cannot replace its newer progress", async (t) => {
  useDatabase(t);
  const state = readyTrip();
  const saved = await save(state);
  const stale = structuredClone(saved);
  const current = await load();
  assert.deepEqual(current.mission, saved.mission);
  startMissionShopping(current);
  const latest = await save(current);
  stale.mission.note = "An old page";
  await assert.rejects(save(stale), StorageConflictError);
  assert.deepEqual((await load()).mission, latest.mission);
});

test("version 4 data gains an empty mission without rewriting or losing records", async (t) => {
  useDatabase(t);
  const old = household();
  delete old.mission;
  old.revision = 4;
  await oldRecord(old, 4);
  const migrated = await load();
  assert.equal(migrated.mission, null);
  assert.deepEqual(migrated.categories, old.categories);
  startMission(migrated);
  const saved = await save(migrated);
  await assert.rejects(
    oldRecord(old, 4),
    (error) => error.name === "VersionError",
  );
  assert.deepEqual(await load(), saved);
});

test("invalid mission fields are rejected without changing the stored trip", async (t) => {
  useDatabase(t);
  const saved = await save(readyTrip());
  const corrupt = [
    (mission) => {
      mission.stage = "paid";
    },
    (mission) => {
      mission.plan[0].cost = -1;
    },
    (mission) => {
      mission.unavailableCategoryIds = ["not-in-plan"];
    },
    (mission) => {
      mission.checks[0].stockDate = "2026-02-31";
    },
    (mission) => {
      mission.stage = "completed";
      mission.completedAt = null;
    },
  ];
  for (const change of corrupt) {
    const invalid = structuredClone(saved);
    change(invalid.mission);
    await assert.rejects(save(invalid), /Saved NeedWise data is invalid/);
    assert.deepEqual(await load(), saved);
  }
});
