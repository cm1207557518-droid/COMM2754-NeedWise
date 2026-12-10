import { renderRoutineShortcut } from "./capture-view.js?v=0.4.29";
import { todayISO } from "./engine.js?v=0.4.29";
import { preferenceOptions } from "./preference-options.js?v=0.4.29";
import { renderScenarioFields, scenarioType } from "./scenarios.js?v=0.4.29";
import { renderPreferenceImpact } from "./preference-impact.js?v=0.4.29";
import { escapeHtml, field, modeOptions } from "./ui.js?v=0.4.29";
import { workspaceTabs, workspacePager } from "./workspace-view.js?v=0.4.29";

function preferenceGroup(topic, title, content) {
  return /* HTML */ `<section class="preference-group" data-page-item aria-labelledby="preference-group-${topic}">
    <div class="preference-group-head">
      <h2 id="preference-group-${topic}">${escapeHtml(title)}</h2>
      <figure class="preference-art" aria-hidden="true">
        <img src="./images/preference-${topic}.svg" width="280" height="240"
          alt="" decoding="async" />
      </figure>
    </div>
    ${content}
  </section>`;
}

function choiceDropdown(label, name, values, selected) {
  return /* HTML */ `<div class="preference-field">
    <span id="${name}Label">${label}</span>
    <details class="preference-picker" data-workspace-detail>
      <summary aria-labelledby="${name}Label ${name}Prompt">
        <span id="${name}Prompt">${selected.length ? escapeHtml(selected.join(", ")) : "Choose from the list"}</span>
        <span class="preference-chevron" aria-hidden="true">⌄</span>
      </summary>
      <div class="preference-options" role="group" aria-labelledby="${name}Label">
        ${values.map((value) => /* HTML */ `<label class="preference-option">
          <input type="checkbox" name="${name}" value="${escapeHtml(value)}"
            ${selected.some((item) => item.trim().toLowerCase() === value.toLowerCase()) ? "checked" : ""} />
          <span>${escapeHtml(value)}</span>
        </label>`).join("") || '<p class="muted">No choices available yet.</p>'}
      </div>
    </details>
  </div>`;
}

export function renderPreferences(state) {
  const prefs = state.prefs;
  const options = preferenceOptions(state);
  const tabs = [
    ["household", "Household"],
    ["products", "Products"],
    ["routines", "Scenarios"],
  ];
  const household = preferenceGroup("household", "Household & budget", /* HTML */ `
    <div class="formgrid">
      ${field("Monthly budget limit (£)", "monthlyBudget", (prefs.monthlyBudget ?? 3500) / 100,
        'type="number" min="0" max="200" step="0.01" required')}
      ${field("Remaining planning budget (£)", "budget", prefs.budget / 100,
        'type="number" min="0" max="200" step="0.01" required')}
      ${field("Household size", "householdSize", prefs.householdSize || 1,
        'type="number" min="1" max="20" required')}
      <label>Shopping priority<select name="mode">${modeOptions(prefs.mode)}</select></label>
    </div>`);
  const shopping = preferenceGroup("shopping", "Shopping rhythm", /* HTML */ `
    <div class="formgrid">
      ${field("Next shopping date", "nextShoppingDate", prefs.nextShoppingDate || todayISO(),
        `type="date" min="${todayISO()}" required`)}
      ${field("Shopping interval (days)", "shoppingFrequency", prefs.shoppingFrequency || 7,
        'type="number" min="1" max="30" required')}
      ${field("Reminder lead time (days)", "lead", prefs.lead,
        'type="number" min="0" max="14" required')}
      <label>Usual shopping day<select name="shoppingDay">
        <option value="-1" ${prefs.shoppingDay === -1 || prefs.shoppingDay === undefined ? "selected" : ""}>Any day</option>
        ${["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
          .map((day, index) => /* HTML */ `<option value="${index}" ${prefs.shoppingDay === index ? "selected" : ""}>${day}</option>`).join("")}
      </select></label>
      ${field("Planning horizon (days)", "horizon", prefs.horizon,
        'type="number" min="1" max="90" required')}
    </div>`);
  const products = preferenceGroup("products", "Brands & ingredients", /* HTML */ `
    <div class="formgrid">
      ${choiceDropdown("Preferred brands", "preferredBrands", options.preferredBrands, prefs.preferredBrands || [])}
      ${choiceDropdown("Excluded brands", "excludedBrands", options.excludedBrands, prefs.excludedBrands || [])}
      ${choiceDropdown("Excluded ingredients", "excludedIngredients", options.excludedIngredients, prefs.excludedIngredients || [])}
      <label class="checkbox-field">
        <input type="checkbox" name="fragranceFree" ${prefs.fragranceFree ? "checked" : ""} />
        <span>Fragrance-free only<small>Unknown fragrance information is excluded.</small></span>
      </label>
      <label class="checkbox-field">
        <input type="checkbox" name="ecoPackaging" ${prefs.ecoPackaging ? "checked" : ""} />
        <span>Prefer evidenced packaging</span>
      </label>
    </div>
    <p class="field-hint">Ingredient exclusions also leave out products with unknown ingredients.</p>`);
  const weights = preferenceGroup("weights", "What matters most", /* HTML */ `
    <div class="weight-grid">
      ${[
        ["priceWeight", "Unit price", prefs.priceWeight],
        ["needWeight", "Pack fit", prefs.needWeight],
        ["preferenceWeight", "Your preferences", prefs.preferenceWeight],
        ["ecoWeight", "Packaging evidence", prefs.ecoWeight || 0],
      ].map(([name, label, value]) => /* HTML */ `<label class="weight-card">
        <span class="weight-title"><span>${label}</span><output id="${name}Value" for="${name}">${value}</output></span>
        <input id="${name}" name="${name}" type="range" min="0" max="100" step="1" value="${value}" />
      </label>`).join("")}
    </div>
    <p id="weightModeHint" class="field-hint">Editing a slider uses Custom weights. Firm filters, budget and stock coverage still come first. Packaging weight needs the packaging option switched on.</p>`);
  const routineForm = /* HTML */ `
    <p id="routineDraft" class="notice" role="status" hidden></p>
    <form id="adjustmentForm" class="formgrid">
      ${renderScenarioFields({ start: todayISO(), end: todayISO(), scenarioType: "custom", multiplier: 1 })}
      <button class="primary" type="submit">Add scenario</button>
    </form>
    <details data-workspace-detail><summary>Describe a scenario</summary>${renderRoutineShortcut()}</details>`;
  const routineHistory = /* HTML */ `<div class="routine-history" ${(prefs.adjustments || []).length ? "" : "hidden"}>
      <div class="scenario-list" data-paged-list="routines" data-page-size="5" data-mobile-size="3">
        ${(prefs.adjustments || []).map((item) => /* HTML */ `<div class="line" data-page-item>
          <div><strong>${escapeHtml(item.label)}</strong><small>${item.start} – ${item.end} · ${scenarioType(item)} · ×${item.multiplier}</small></div>
          <button class="secondary" data-edit-scenario="${escapeHtml(item.id)}">Edit</button>
          <button class="secondary" data-remove-adjustment="${escapeHtml(item.id)}">Remove</button>
        </div>`).join("")}
      </div>
      ${workspacePager("routines", "Scenario pagination")}
    </div>${(prefs.adjustments || []).length ? "" : '<p class="muted">No scenarios yet. Add one when you travel or have visitors.</p>'}`;
  const routines = preferenceGroup("routines", "Travel & visitors", workspaceTabs("routines", [
    { id: "create", label: "Add scenario", content: routineForm },
    { id: "saved", label: "Saved scenarios", content: routineHistory },
  ]));
  return /* HTML */ `<section class="panel preferences-panel" id="preferencesWorkspace">
    <div class="preference-tabs" role="tablist" aria-label="Preference settings">
      ${tabs.map(([id, label], index) => /* HTML */ `<button type="button"
        id="preference-tab-${id}" role="tab" data-preference-tab="${id}"
        aria-controls="preference-panel-${id}" aria-selected="${index === 0}"
        tabindex="${index === 0 ? 0 : -1}">${label}</button>`).join("")}
    </div>
    <form id="settingsForm" novalidate>
      <section class="preference-tabpanel" id="preference-panel-household"
        role="tabpanel" aria-labelledby="preference-tab-household">
        <div class="preference-groups" data-paged-list="household-settings" data-page-size="2" data-mobile-size="1">${household}${shopping}</div>
        ${workspacePager("household-settings", "Household and shopping settings pagination")}
      </section>
      <section class="preference-tabpanel" id="preference-panel-products" hidden
        role="tabpanel" aria-labelledby="preference-tab-products">
        <div class="preference-groups" data-paged-list="product-settings" data-page-size="2" data-mobile-size="1">${products}${weights}</div>
        ${workspacePager("product-settings", "Product preference pagination")}
      </section>
      <div class="preference-save" id="preferenceSave">
        <div id="preferenceImpact" class="preference-impact" aria-live="polite">${renderPreferenceImpact(state)}</div>
        <button class="primary" type="submit">Save preferences</button>
      </div>
    </form>
    <section class="preference-tabpanel" id="preference-panel-routines" hidden
      role="tabpanel" aria-labelledby="preference-tab-routines">${routines}</section>
  </section>`;
}
