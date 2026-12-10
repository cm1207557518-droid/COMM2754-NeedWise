import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { initialState } from "../src/storage.js";
import {
  preferenceOptions,
  readPreferenceSelections,
} from "../src/preference-options.js";
import { renderPreferences } from "../src/preferences-view.js";
import { catalogue } from "../src/household.js";
import { productCheck } from "../src/engine.js";

test("preference choices follow the active catalogue and include added products", () => {
  const state = initialState();
  state.categories = state.categories.filter(
    (category) => category.id === "soap",
  );
  state.prefs.preferredBrands = [];
  state.prefs.excludedBrands = [];
  state.prefs.excludedIngredients = [];
  state.customProducts = [
    {
      id: "local-soap",
      category: "soap",
      brand: "Local Shop",
      ingredients: ["Aloe"],
    },
    {
      id: "other",
      category: "deleted",
      brand: "Unavailable",
      ingredients: ["Unused"],
    },
  ];
  const options = preferenceOptions(state);
  assert.ok(options.preferredBrands.includes("Local Shop"));
  assert.ok(options.excludedBrands.includes("Gentle Home"));
  assert.deepEqual(options.excludedIngredients, ["Aloe", "Fragrance"]);
  assert.equal(options.preferredBrands.includes("Unavailable"), false);
});

test("saved choices survive catalogue changes and case variants do not duplicate them", () => {
  const state = initialState();
  state.prefs.preferredBrands = ["gentle home", "Previous Brand"];
  state.prefs.excludedBrands = ["Closed Shop"];
  state.prefs.excludedIngredients = ["fragrance", "Previous Ingredient"];
  const options = preferenceOptions(state);
  assert.ok(options.preferredBrands.includes("Previous Brand"));
  assert.ok(options.excludedBrands.includes("Closed Shop"));
  assert.ok(options.excludedIngredients.includes("Previous Ingredient"));
  assert.equal(
    options.preferredBrands.filter(
      (value) => value.toLowerCase() === "gentle home",
    ).length,
    1,
  );
  assert.ok(options.preferredBrands.includes("gentle home"));
  assert.equal(options.excludedBrands.includes("Previous Brand"), false);
});

test("form selections accept only listed values and clear unchecked preferences", () => {
  const state = initialState();
  state.prefs.preferredBrands = ["Previous Brand"];
  const before = structuredClone(state);
  const data = new FormData();
  data.append("preferredBrands", "Previous Brand");
  data.append("preferredBrands", "Gentle Home");
  data.append("preferredBrands", "Gentle Home");
  data.append("excludedIngredients", "Fragrance");
  assert.deepEqual(readPreferenceSelections(state, data), {
    preferredBrands: ["Previous Brand", "Gentle Home"],
    excludedBrands: [],
    excludedIngredients: ["Fragrance"],
  });
  data.append("excludedBrands", "Anything typed by hand");
  assert.throws(
    () => readPreferenceSelections(state, data),
    /choose brands and ingredients/,
  );
  assert.deepEqual(state, before);
});

test("preference dropdowns preserve multiple saved choices without free-text fields", () => {
  const state = initialState();
  state.prefs.preferredBrands = ["Gentle Home", "Previous <Brand>"];
  const dom = new JSDOM(renderPreferences(state));
  const document = dom.window.document;
  assert.equal(document.querySelectorAll(".preference-picker").length, 3);
  assert.equal(
    document.querySelector('input[type="text"][name="preferredBrands"]'),
    null,
  );
  assert.equal(
    document.querySelector('input[type="text"][name="excludedBrands"]'),
    null,
  );
  assert.equal(
    document.querySelector('input[type="text"][name="excludedIngredients"]'),
    null,
  );
  const data = new dom.window.FormData(document.querySelector("#settingsForm"));
  assert.deepEqual(
    data.getAll("preferredBrands").sort(),
    ["Previous <Brand>", "Gentle Home"].sort(),
  );
  assert.deepEqual(
    readPreferenceSelections(state, data).preferredBrands.sort(),
    ["Previous <Brand>", "Gentle Home"].sort(),
  );
  assert.equal(document.querySelector("Brand"), null);
  assert.equal(document.querySelector("#exportData"), null);
  assert.equal(document.querySelector("#resetData"), null);
  assert.equal(document.querySelector("#clearData"), null);
  dom.window.close();
});

test("dropdown exclusions match the same values used by recommendation filters", () => {
  const state = initialState();
  const data = new FormData();
  data.append("excludedBrands", "Gentle Home");
  data.append("excludedIngredients", "Fragrance");
  const prefs = {
    ...state.prefs,
    ...readPreferenceSelections(state, data),
    fragranceFree: false,
  };
  const soap = catalogue(state).filter(
    (product) => product.category === "soap",
  );
  const gentle = soap.find((product) => product.brand === "Gentle Home");
  const scented = soap.find((product) =>
    product.ingredients.includes("Fragrance"),
  );
  const allowed = soap.find((product) => product.id === "12");
  assert.ok(
    productCheck(gentle, prefs).reasons.some((reason) =>
      /Excluded brand/.test(reason),
    ),
  );
  assert.ok(
    productCheck(scented, prefs).reasons.some((reason) =>
      /Excluded listed ingredient/.test(reason),
    ),
  );
  assert.equal(productCheck(allowed, prefs).status, "Match");
});
import "./template-document.mjs";
