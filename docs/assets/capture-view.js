import { escapeHtml, field } from "./ui.js?v=0.4.4";
import { todayISO } from "./engine.js?v=0.4.4";

export function renderReceiptPanel(state) {
  return /* HTML */ `<details class="panel receipt-panel" id="receiptCapture">
    <summary>Receipt assistant · add several purchases together</summary>
    <p class="muted">
      Read an English or Simplified Chinese receipt on this device, or paste its
      text. Review every selected row before recording purchases. Prices are
      entered in GBP.
    </p>
    <div class="formgrid">
      <label class="file-label"
        >Receipt photo<input id="receiptImage" type="file" accept="image/*"
      /></label>
      <div class="actions">
        <button type="button" class="secondary" id="receiptRead">
          Read photo locally</button
        ><button type="button" class="text-button" id="receiptCancel">
          Cancel reading
        </button>
      </div>
    </div>
    <p class="field-hint">
      The first photo read loads a local OCR model. Clear, upright photos work
      best. Photo reading can make mistakes; household records change only after
      confirmation.
    </p>
    <p id="receiptStatus" role="status" aria-live="polite">
      Ready for a photo or pasted text.
    </p>
    <form id="receiptTextForm">
      <label
        >Receipt text<textarea
          name="receiptText"
          id="receiptText"
          rows="6"
          maxlength="30000"
          placeholder="2026-12-07&#10;Hand wash 250 ml £2.50&#10;2 x Toilet paper 4 rolls £4.40&#10;TOTAL £6.90"
          required
        ></textarea>
      </label>
      <div class="actions">
        <button id="receiptParse" class="primary" type="submit">
          Prepare rows for review
        </button>
      </div>
    </form>
    <div id="receiptReview" aria-live="polite"></div>
    ${!state.categories.length
      ? '<p class="notice">Add an essential in My inventory before linking a receipt item to stock.</p>'
      : ""}
  </details>`;
}

export function renderReceiptReview(rows, state) {
  if (!rows.length) return "";
  return /* HTML */ `<form id="receiptReviewForm" novalidate>
    <h3>Check each purchase</h3>
    <p class="muted">
      Untick unrelated lines. Enter each pack’s amount in the essential’s unit
      and the total paid for that line. No product match means the details need
      your review.
    </p>
    <div class="receipt-review-list">
      ${rows
        .map(
          (row) =>
            /* HTML */ `<fieldset class="receipt-row">
              <legend>
                <label class="checkbox-field"
                  ><input
                    type="checkbox"
                    name="selected"
                    value="${escapeHtml(row.id)}"
                    ${row.categoryId && row.pack && row.totalCost !== undefined
                      ? "checked"
                      : ""}
                  /><span>Record this line</span></label
                >
              </legend>
              <p class="receipt-raw">Read: ${escapeHtml(row.rawline)}</p>
              <div class="formgrid">
                ${field(
                  "Item name",
                  "name-" + row.id,
                  row.name,
                  'type="text" maxlength="120"',
                )}
                <label
                  >Essential / stock unit<select
                    name="category-${escapeHtml(row.id)}"
                  >
                    <option value="">Choose an essential</option>
                    ${state.categories
                      .map(
                        (category) =>
                          /* HTML */ `<option
                            value="${escapeHtml(category.id)}"
                            ${category.id === row.categoryId ? "selected" : ""}
                          >
                            ${escapeHtml(category.name)}
                            (${escapeHtml(category.unit)})
                          </option>`,
                      )
                      .join("")}
                  </select></label
                >
                ${field(
                  "Amount per pack (selected unit)",
                  "pack-" + row.id,
                  row.pack ?? "",
                  'type="number" min="0.01" max="100000" step="any"',
                )}
                ${field(
                  "Packs bought",
                  "count-" + row.id,
                  row.count ?? 1,
                  'type="number" min="1" max="100" step="1"',
                )}
                ${field(
                  "Total paid for this line (£)",
                  "cost-" + row.id,
                  row.totalCost === undefined
                    ? ""
                    : (row.totalCost / 100).toFixed(2),
                  'type="number" min="0" max="200" step="0.01"',
                )}
                ${field(
                  "Purchase date",
                  "date-" + row.id,
                  row.date || todayISO(),
                  `type="date" max="${todayISO()}"`,
                )}
              </div>
              <p class="field-hint">${escapeHtml(row.needsReview.join(" "))}</p>
            </fieldset>`,
        )
        .join("")}
    </div>
    <p class="notice">
      Save records already-made purchases, adds stock and deducts the reviewed
      totals from your budgets. The selected rows are saved together; a
      validation or storage conflict keeps the previous records unchanged.
    </p>
    <label class="checkbox-field"
      ><input name="rememberProducts" type="checkbox" checked /><span
        >Remember reviewed, evenly priced items as local product options.</span
      ></label
    >
    <label class="checkbox-field"
      ><input name="reviewConfirmed" type="checkbox" required /><span
        >I checked the selected items, units, dates and GBP totals.</span
      ></label
    >
    <div class="actions">
      <button class="primary" type="submit">Record selected purchases</button
      ><button class="secondary" type="button" id="receiptDiscard">
        Discard this draft
      </button>
    </div>
  </form>`;
}

export function renderRoutineShortcut() {
  return /* HTML */ `<details class="routine-shortcut">
    <summary>Describe a routine change in one sentence</summary>
    <p class="muted">
      A local language shortcut drafts the dates and usage multiplier for your
      review. It uses supported rules, rather than a chat model.
    </p>
    <form id="routineSentenceForm">
      <label
        >Your sentence<input
          name="sentence"
          type="text"
          maxlength="500"
          placeholder="全家下周出门7天 / guests next week, 1.5x usage"
          required
      /></label>
      <div class="actions">
        <button class="secondary" type="submit">
          Prepare a routine change
        </button>
      </div>
    </form>
    <p id="routineSentenceStatus" role="status" aria-live="polite">
      Review the filled-in dates and multiplier below, then choose Add scenario.
    </p>
  </details>`;
}
