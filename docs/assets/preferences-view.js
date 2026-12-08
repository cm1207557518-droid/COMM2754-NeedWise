import { renderRoutineShortcut } from "./capture-view.js?v=0.4.5";
import { normalisedWeights, todayISO } from "./engine.js?v=0.4.5";
import { preferenceOptions } from "./preference-options.js?v=0.4.5";
import { escapeHtml, pageHeading, field, modeOptions } from "./ui.js?v=0.4.5";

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
  const normal = normalisedWeights(prefs);
  const weights = [
    ["priceWeight", "Unit price", prefs.priceWeight],
    ["needWeight", "Pack fit", prefs.needWeight],
    ["preferenceWeight", "Your preferences", prefs.preferenceWeight],
    ["ecoWeight", "Packaging evidence", prefs.ecoWeight || 0],
  ];
  return /* HTML */ `${pageHeading(
      "PREFERENCES",
      "Household preferences",
      "Set your budget, shopping routine and product preferences.",
    )}
    <section class="panel preferences-panel">
      <form id="settingsForm">
        <fieldset>
          <legend>Your household rhythm</legend>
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
              "Planning horizon (days)",
              "horizon",
              prefs.horizon,
              'type="number" min="1" max="90" required',
            )}
            ${field(
              "Household size",
              "householdSize",
              prefs.householdSize || 1,
              'type="number" min="1" max="20" required',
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
            <label
              >Shopping priority<select name="mode">
                ${modeOptions(prefs.mode)}
              </select></label
            >
          </div>
          <p class="field-hint">
            Your budget and stock cover the whole household. Purchases reduce
            the remaining budget and count towards the monthly limit.
          </p>
        </fieldset>
        <fieldset>
          <legend>Brands and ingredients</legend>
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
                >Only products marked fragrance-free<small
                  >Products without fragrance information are left out.</small
                ></span
              ></label
            >
            <label class="checkbox-field"
              ><input
                type="checkbox"
                name="ecoPackaging"
                ${prefs.ecoPackaging ? "checked" : ""}
              /><span
                >Prefer packaging with supporting evidence<small
                  >Favour products with packaging information.</small
                ></span
              ></label
            >
          </div>
          <p class="field-hint">
            Excluded brands and ingredients are left out of recommendations.
            Products with missing ingredient lists are also left out when you
            exclude an ingredient.
          </p>
        </fieldset>
        <fieldset>
          <legend>What matters most</legend>
          <p class="muted">
            Adjust the balance between price, pack size and your preferences.
            Items you need soon still come first.
          </p>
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
            Current balance: price ${Math.round(normal.price * 100)}% ·
            pack fit ${Math.round(normal.need * 100)}% · preference
            ${Math.round(normal.preference * 100)}% · packaging
            ${Math.round(normal.eco * 100)}%.
          </p>
        </fieldset>
        <button class="primary" type="submit">
          Save preferences & recalculate
        </button>
      </form>
    </section>
    <section class="panel">
      <h2>Travel, visitors and changing routines</h2>
      ${renderRoutineShortcut()}
      <p id="routineDraft" class="notice" role="status" hidden></p>
      <p class="muted">
        Add a dated multiplier for the whole household. 0 pauses consumption;
        1.5 means 50% more use. Overlapping adjustments multiply.
      </p>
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
          .join("") || '<p class="muted">No routine changes planned.</p>'}
      </div>
    </section>`;
}
