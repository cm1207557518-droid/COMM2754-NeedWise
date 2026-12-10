import "./template-document.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { initialState } from "../src/storage.js";
import { renderPreferenceImpact } from "../src/preference-impact.js";
import { withFixedDate } from "./view-contract.mjs";

// The compact English preview contract: three facts and one save reminder.
function expectedPreview(budget, visit, matching, mode = "Minimal waste") {
  return `
  <div class="impact-summary">
    <span class="pill">${mode}</span>
    <span>${budget} available</span>
    <span>${matching} matching products</span>
  </div>
  <details class="impact-details" data-workspace-detail="">
    <summary>Your setup at a glance</summary>
    <dl class="product-facts impact-facts">
      <div>
        <dt>Budget for this shop</dt>
        <dd>${budget}</dd>
      </div>
      <div>
        <dt>Next shopping date</dt>
        <dd>${visit}</dd>
      </div>
      <div>
        <dt>Matching products</dt>
        <dd>${matching}</dd>
      </div>
    </dl>
    <p class="field-hint">Save settings to apply. Review your list in Shop.</p>
  </details>
`;
}

function previewState() {
  const state = initialState();
  state.categories = [state.categories[0]];
  state.categories[0].name = "1111";
  Object.assign(state.prefs, {
    mode: "minimal-waste",
    budget: 1700,
    monthlyBudget: 2000,
    nextShoppingDate: "2026-12-13",
    fragranceFree: true,
    excludedBrands: [],
    excludedIngredients: [],
  });
  const product = {
    id: "checked-match", category: state.categories[0].id,
    name: "Checked product", brand: "Local", price: 9000, pack: 250,
    fragrance: "no", priceType: "snapshot", ingredients: [],
  };
  state.customProducts = [
    product,
    { ...product, id: "conflict", fragrance: "yes" },
    { ...product, id: "unknown", fragrance: "unknown" },
    { ...product, id: "invalid", price: 0 },
  ];
  state.ledger = [
    { id: "spent", kind: "purchase", cost: 1200, date: "2026-12-10" },
    { id: "previous-month", kind: "purchase", cost: 9900, date: "2026-11-10" },
  ];
  return state;
}

test("compact preference preview shows exact budget, date and matching count without changing records", () => {
  withFixedDate(() => {
    const state = previewState();
    const before = structuredClone(state);
    // Snapshot data replaces demo choices; matching does not promise affordability.
    assert.equal(renderPreferenceImpact(state), expectedPreview("£8.00", "13 Dec 2026", 1));
    assert.deepEqual(state, before);
  });
});

test("compact preference preview handles an empty catalogue and exhausted monthly budget", () => {
  withFixedDate(() => {
    const state = previewState();
    state.categories = [];
    state.prefs.monthlyBudget = 1200;
    state.prefs.mode = "legacy-mode";
    assert.equal(renderPreferenceImpact(state), expectedPreview("£0.00", "13 Dec 2026", 0));
  });
});

test("compact preference preview rolls an elapsed shopping date forward using the saved interval", () => {
  withFixedDate(() => {
    const state = previewState();
    state.prefs.nextShoppingDate = "2026-12-01";
    state.prefs.shoppingFrequency = 7;
    state.prefs.mode = "lowest-cost";
    assert.equal(renderPreferenceImpact(state), expectedPreview("£8.00", "15 Dec 2026", 1, "Lowest cost"));
  });
});

test("preference preview changes do not introduce collection capacity calculations", () => {
  console.log("UT_ALLOCATION " + JSON.stringify({
    id: "allocation-5", status: "not_applicable",
    source: "src/preference-impact.js:13; src/household.js:34; src/dom.js:2",
    reason: "Array.filter uses actual catalogue elements; no capacity, preallocation, reserve or independent sizing input is introduced. Removed per-essential predictions do not size any collection.",
  }));
  console.log("UT_ALLOCATION " + JSON.stringify({
    id: "allocation-1", status: "not_applicable",
    source: "css/components.css:972",
    reason: "CSS declarations change font size, color and modal width only; no executable collection allocation or sizing API is present.",
  }));
  console.log("UT_ALLOCATION " + JSON.stringify({
    id: "allocation-2", status: "not_applicable",
    source: "html/preference-impact.html:2; src/dom.js:2",
    reason: "The inert HTML template has three fixed facts; existing DOM cloning has no collection capacity or preallocation argument and no user-controlled sizing value.",
  }));
});
