import { renderRoutineShortcut } from "./capture-view.js?v=0.3.2";
import { normalisedWeights, todayISO } from "./engine.js?v=0.3.2";
import { escapeHtml, pageHeading, field, modeOptions } from "./ui.js?v=0.3.2";
export function renderPreferences(state) {
  const prefs = state.prefs;
  const normal = normalisedWeights(prefs);
  const weights = [
    ["priceWeight", "Unit price", prefs.priceWeight],
    ["needWeight", "Pack fit", prefs.needWeight],
    ["preferenceWeight", "Your preferences", prefs.preferenceWeight],
    ["ecoWeight", "Packaging evidence", prefs.ecoWeight || 0],
  ];
  return /* HTML */ `${pageHeading(
      "PREFERENCES",
      "Make room for what matters.",
      "Set your household rhythm, firm exclusions and the trade-offs that shape your plan.",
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
              >Optimisation mode<select name="mode">
                ${modeOptions(prefs.mode)}
              </select></label
            >
          </div>
          <p class="field-hint">
            Usage is measured for the whole household. Changing household size
            scales initial estimates only; measured usage remains based on
            actual records. Recorded purchases count against the month’s limit
            as well as the remaining planning budget. Shopping tasks move to a
            regular shop when that still meets the refill deadline.
          </p>
        </fieldset>
        <fieldset>
          <legend>Firm exclusions and softer preferences</legend>
          <div class="formgrid">
            ${field(
              "Preferred brands (comma separated)",
              "preferredBrands",
              (prefs.preferredBrands || []).join(", "),
              'type="text" maxlength="240" placeholder="e.g. Simple, Everyday"',
            )}
            ${field(
              "Excluded brands (comma separated)",
              "excludedBrands",
              (prefs.excludedBrands || []).join(", "),
              'type="text" maxlength="240"',
            )}
            ${field(
              "Excluded ingredients (comma separated)",
              "excludedIngredients",
              (prefs.excludedIngredients || []).join(", "),
              'type="text" maxlength="240" placeholder="e.g. Fragrance"',
            )}
            <label class="checkbox-field"
              ><input
                type="checkbox"
                name="fragranceFree"
                ${prefs.fragranceFree ? "checked" : ""}
              /><span
                >Only products marked fragrance-free<small
                  >Unknown fragrance data cannot pass this filter.</small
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
                  >A soft preference. Unknown evidence earns no eco
                  points.</small
                ></span
              ></label
            >
          </div>
          <p class="field-hint">
            Brand and ingredient exclusions are hard filters. Unknown ingredient
            lists cannot pass an ingredient exclusion. These comparisons are not
            a health or allergy assessment.
          </p>
        </fieldset>
        <fieldset>
          <legend>Recommendation weights</legend>
          <p class="muted">
            Coverage and urgency come first. Your mode then controls the
            trade-off; these weights refine candidate quality. All-zero weights
            fall back to 45 / 40 / 15 / 0.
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
            Saved normalised weights: price ${Math.round(normal.price * 100)}% ·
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
    </section>
    <section class="panel">
      <h2>Your data, in your hands</h2>
      <p class="muted">
        View stock history in My inventory, or export all local records. No
        household account is required.
      </p>
      <div class="actions">
        <button class="secondary" id="exportData">Export JSON</button
        ><button class="secondary" id="resetData">Reset demo data</button
        ><button class="danger" id="clearData">Delete my local data</button>
      </div>
    </section>`;
}
