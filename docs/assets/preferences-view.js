import { renderRoutineShortcut } from "./capture-view.js?v=0.4.19";
import { todayISO } from "./engine.js?v=0.4.19";
import { preferenceOptions } from "./preference-options.js?v=0.4.19";
import { escapeHtml, field, modeOptions } from "./ui.js?v=0.4.19";

function preferenceArtwork(topic) {
  return /* HTML */ `<figure class="preference-art" aria-hidden="true">
    <img src="./images/preference-${topic}.svg" width="280" height="240"
      alt="" decoding="async" />
  </figure>`;
}

function choiceDropdown(label, name, values, selected) {
  return /* HTML */ `<div class="preference-field">
    <span id="${name}Label">${label}</span>
    <details class="preference-picker">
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
    ["household", "Household & budget"],
    ["shopping", "Shopping rhythm"],
    ["products", "Product preferences"],
    ["weights", "What matters most"],
    ["routines", "Routine changes"],
  ];
  const weights = [
    ["priceWeight", "Unit price", prefs.priceWeight],
    ["needWeight", "Pack fit", prefs.needWeight],
    ["preferenceWeight", "Your preferences", prefs.preferenceWeight],
    ["ecoWeight", "Packaging evidence", prefs.ecoWeight || 0],
  ];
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
          <div class="preference-fields">
          <div class="formgrid">
            ${field(
              "Monthly budget limit (£)",
              "monthlyBudget",
              (prefs.monthlyBudget ?? 3500) / 100,
              'type="number" min="0" max="200" step="0.01" required',
            )}
            ${field(
              "Remaining planning budget (£)",
              "budget",
              prefs.budget / 100,
              'type="number" min="0" max="200" step="0.01" required',
            )}
            ${field(
              "Household size",
              "householdSize",
              prefs.householdSize || 1,
              'type="number" min="1" max="20" required',
            )}
            <label>Shopping priority<select name="mode">
              ${modeOptions(prefs.mode)}
            </select></label>
          </div>
          </div>
          ${preferenceArtwork("household")}
        </section>
        <section class="preference-tabpanel" id="preference-panel-shopping" hidden
          role="tabpanel" aria-labelledby="preference-tab-shopping">
          <div class="preference-fields">
          <div class="formgrid">
            ${field(
              "Next shopping date",
              "nextShoppingDate",
              prefs.nextShoppingDate || todayISO(),
              `type="date" min="${todayISO()}" required`,
            )}
            ${field(
              "Shopping interval (days)",
              "shoppingFrequency",
              prefs.shoppingFrequency || 7,
              'type="number" min="1" max="30" required',
            )}
            ${field(
              "Reminder lead time (days)",
              "lead",
              prefs.lead,
              'type="number" min="0" max="14" required',
            )}
            <label
              >Usual shopping day<select name="shoppingDay">
                <option
                  value="-1"
                  ${prefs.shoppingDay === -1 || prefs.shoppingDay === undefined
                    ? "selected"
                    : ""}
                >
                  Any day
                </option>
                ${[
                  "Sunday",
                  "Monday",
                  "Tuesday",
                  "Wednesday",
                  "Thursday",
                  "Friday",
                  "Saturday",
                ]
                  .map(
                    (day, i) =>
                      /* HTML */ `<option
                        value="${i}"
                        ${prefs.shoppingDay === i ? "selected" : ""}
                      >
                        ${day}
                      </option>`,
                  )
                  .join("")}
              </select></label
            >
            ${field(
              "Planning horizon (days)",
              "horizon",
              prefs.horizon,
              'type="number" min="1" max="90" required',
            )}
          </div>
          </div>
          ${preferenceArtwork("shopping")}
        </section>
        <section class="preference-tabpanel" id="preference-panel-products" hidden
          role="tabpanel" aria-labelledby="preference-tab-products">
          <div class="preference-fields">
          <div class="formgrid">
            ${choiceDropdown(
              "Preferred brands",
              "preferredBrands",
              options.preferredBrands,
              prefs.preferredBrands || [],
            )}
            ${choiceDropdown(
              "Excluded brands",
              "excludedBrands",
              options.excludedBrands,
              prefs.excludedBrands || [],
            )}
            ${choiceDropdown(
              "Excluded ingredients",
              "excludedIngredients",
              options.excludedIngredients,
              prefs.excludedIngredients || [],
            )}
            <label class="checkbox-field"
              ><input
                type="checkbox"
                name="fragranceFree"
                ${prefs.fragranceFree ? "checked" : ""}
              /><span
                >Fragrance-free only<small
                  >Unknown fragrance information is excluded.</small
                ></span
              ></label
            >
            <label class="checkbox-field"
              ><input
                type="checkbox"
                name="ecoPackaging"
                ${prefs.ecoPackaging ? "checked" : ""}
              /><span
                >Prefer evidenced packaging</span
              ></label
            >
          </div>
          <p class="field-hint">
            Ingredient exclusions also leave out products with unknown ingredients.
          </p>
          </div>
          ${preferenceArtwork("products")}
        </section>
        <section class="preference-tabpanel" id="preference-panel-weights" hidden
          role="tabpanel" aria-labelledby="preference-tab-weights">
          <div class="preference-fields">
          <div class="weight-grid">
            ${weights
              .map(
                ([name, label, value]) =>
                  /* HTML */ `<label class="weight-card"
                    ><span class="weight-title"
                      ><span>${label}</span
                      ><output id="${name}Value" for="${name}"
                        >${value}</output
                      ></span
                    ><input
                      id="${name}"
                      name="${name}"
                      type="range"
                      min="0"
                      max="100"
                      step="1"
                      value="${value}"
                  /></label>`,
              )
              .join("")}
          </div>
          <p class="field-hint">
            Higher values give more priority. Urgent essentials still come first.
          </p>
          </div>
          ${preferenceArtwork("weights")}
        </section>
        <div class="preference-save" id="preferenceSave">
          <span>Routine changes save separately.</span>
          <button class="primary" type="submit">Save preferences</button>
        </div>
      </form>
    <section class="preference-tabpanel" id="preference-panel-routines" hidden
      role="tabpanel" aria-labelledby="preference-tab-routines">
      <div class="preference-fields">
      ${renderRoutineShortcut()}
      <p id="routineDraft" class="notice" role="status" hidden></p>
      <form id="adjustmentForm" class="formgrid">
        ${field(
          "Scenario name",
          "label",
          "",
          'type="text" maxlength="60" placeholder="Holiday / guests" required',
        )}${field(
          "Start date",
          "start",
          todayISO(),
          'type="date" required',
        )}${field(
          "End date",
          "end",
          todayISO(),
          'type="date" required',
        )}${field(
          "Consumption multiplier",
          "multiplier",
          0,
          'type="number" min="0" max="5" step="0.1" required',
        )}<button class="primary" type="submit">Add scenario</button>
      </form>
      <p class="field-hint">0 pauses use; 1 is normal; 1.5 is 50% more. Overlapping changes multiply.</p>
      <details class="routine-history" ${(prefs.adjustments || []).length ? "" : "hidden"}>
        <summary>Saved changes <span class="pill">${(prefs.adjustments || []).length}</span></summary>
        <div class="scenario-list">
        ${(prefs.adjustments || [])
          .map(
            (item) =>
              /* HTML */ `<div class="line">
                <div>
                  <strong>${escapeHtml(item.label)}</strong
                  ><small
                    >${item.start} – ${item.end} · ×${item.multiplier}</small
                  >
                </div>
                <button
                  class="secondary"
                  data-remove-adjustment="${escapeHtml(item.id)}"
                >
                  Remove
                </button>
              </div>`,
          )
          .join("")}
        </div>
      </details>
      </div>
      ${preferenceArtwork("routines")}
    </section>
  </section>`;
}
