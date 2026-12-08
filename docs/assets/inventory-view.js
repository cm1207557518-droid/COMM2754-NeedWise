import { predict, todayISO, money } from "./engine.js?v=0.4.3";
import { renderQuickStockDialog, renderSetupDialog } from "./quick-entry.js?v=0.4.3";
import {
  escapeHtml,
  formatNumber,
  categoryImage,
  pageHeading,
  field,
} from "./ui.js?v=0.4.3";
export function renderInventory(state) {
  return /* HTML */ `${pageHeading(
      "MY HOUSEHOLD",
      "A quick check is enough.",
      "Bought something, running low, or checked what is left? Keep your weekly plan useful with a small update.",
    )}
    <div class="toolbar">
      <p class="muted">${state.categories.length} household essentials</p>
      <div class="actions">
        <button class="secondary" data-open-capture="barcode">
          Scan a product
        </button>
        <button class="secondary" data-open-capture="receipt">
          Record a receipt
        </button>
        <button class="secondary" data-setup-household>
          Set up my cupboard</button
        ><button class="primary" data-add-item>Add an essential</button>
      </div>
    </div>
    <div class="quick-stock-grid">
      ${state.categories
        .map((category) => {
          const forecast = predict(category, state.prefs);
          const approximate = category.stockMethod === "estimated";
          return /* HTML */ `<article class="quick-stock-card">
            <div class="stock-card-top">
              <div class="product-art">${categoryImage(category)}</div>
              <span class="pill ${forecast.status === "In stock" ? "" : "warn"}"
                >${forecast.status}</span
              >
            </div>
            <h2>${escapeHtml(category.name)}</h2>
            <div class="quick-stock-amount">
              ${formatNumber(forecast.estimatedStock)}
              <span>${escapeHtml(category.unit)}</span>
            </div>
            <p class="muted">
              ${Number.isFinite(forecast.days)
                ? `Estimated to last about ${Math.max(0, Math.floor(forecast.days))} days`
                : "No depletion predicted"}
            </p>
            <p class="field-hint">
              ${approximate ? "Approximate snapshot" : "Recorded snapshot"}:
              ${formatNumber(category.stock)} ${escapeHtml(category.unit)} ·
              ${category.stockDate || todayISO()}
            </p>
            <div class="actions">
              <button
                class="primary"
                data-quick-stock="${escapeHtml(category.id)}"
                data-quick-kind="purchase"
              >
                I bought some</button
              ><button
                class="secondary"
                data-quick-stock="${escapeHtml(category.id)}"
                data-quick-kind="low"
              >
                Running low</button
              ><button
                class="text-button"
                data-quick-stock="${escapeHtml(category.id)}"
                data-quick-kind="recount"
              >
                Check what is left
              </button>
            </div>
          </article>`;
        })
        .join("")}
    </div>
    <details class="panel inventory-panel">
      <summary>Detailed records & precise editing</summary>
      <div class="tablewrap">
        <table>
          <thead>
            <tr>
              <th>Essential</th>
              <th>Last recorded</th>
              <th>Estimated today</th>
              <th>Outlook</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${state.categories
              .map((category) => {
                const forecast = predict(category, state.prefs);
                return /* HTML */ `<tr>
                  <td>
                    <div class="table-product">
                      <div class="product-art mini">
                        ${categoryImage(category)}
                      </div>
                      <div>
                        <strong>${escapeHtml(category.name)}</strong
                        ><small class="muted"
                          >${forecast.confidence} ·
                          ${category.observations?.length ||
                          category.history.length}
                          usage observations</small
                        >
                      </div>
                    </div>
                  </td>
                  <td>
                    ${formatNumber(category.stock)}
                    ${escapeHtml(category.unit)}<small class="muted"
                      >${category.stockMethod === "estimated"
                        ? "Approximate · "
                        : ""}${escapeHtml(
                        category.stockDate || todayISO(),
                      )}</small
                    >
                  </td>
                  <td>
                    <strong>${formatNumber(forecast.estimatedStock)}</strong>
                    ${escapeHtml(category.unit)}<small class="muted"
                      >${formatNumber(forecast.rate)} / day</small
                    >
                  </td>
                  <td>
                    <span
                      class="pill ${forecast.status === "In stock"
                        ? ""
                        : "warn"}"
                      >${forecast.status}</span
                    ><small class="muted"
                      >${forecast.depletionDate
                        ? "Until " + forecast.depletionDate
                        : "No depletion predicted"}</small
                    >
                  </td>
                  <td>
                    <div class="row-actions">
                      <button
                        class="secondary"
                        data-edit="${escapeHtml(category.id)}"
                      >
                        Update</button
                      ><button
                        class="text-button"
                        data-record="${escapeHtml(category.id)}"
                      >
                        Record use / purchase</button
                      ><button
                        class="text-button danger-text"
                        data-delete-item="${escapeHtml(category.id)}"
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>`;
              })
              .join("")}
          </tbody>
        </table>
      </div>
      ${!state.categories.length
        ? '<div class="empty-state"><h2>Your cupboard is ready.</h2><p>Add your first essential to start a plan.</p></div>'
        : ""}
    </details>
    <p class="notice">
      Recorded stock can be a measurement or an approximate proportion, as
      labelled. Estimated today subtracts predicted usage since that date.
      Checking the actual amount improves the plan.
    </p>
    <details class="panel">
      <summary>Stock history · ${state.ledger.length} records</summary>
      <div class="tablewrap">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Essential / action</th>
              <th>Before → after</th>
              <th>Note</th>
            </tr>
          </thead>
          <tbody>
            ${state.ledger
              .slice(0, 100)
              .map(
                (entry) =>
                  `<tr><td>${entry.date}</td><td>${escapeHtml(state.categories.find((c) => c.id === entry.categoryId)?.name || entry.categoryId)}<small>${entry.kind}</small></td><td>${formatNumber(entry.before)} → ${formatNumber(entry.after)}</td><td>${escapeHtml(entry.note || "")}${entry.cost !== undefined ? " " + money(entry.cost) : ""}</td></tr>`,
              )
              .join("")}
          </tbody>
        </table>
      </div>
      ${!state.ledger.length
        ? '<p class="muted">Purchases, usage, discarded stock and corrections will appear here.</p>'
        : ""}
    </details>
    <dialog id="inventoryDialog" aria-labelledby="dialogTitle">
      <form id="inventoryForm">
        <div class="eyebrow">YOUR HOUSEHOLD ESSENTIAL</div>
        <h2 id="dialogTitle">Update item</h2>
        <p class="muted" id="inventoryUnits"></p>
        <div
          id="inventorySaveStatus"
          role="status"
          aria-live="polite"
          hidden
        ></div>
        <input type="hidden" name="categoryId" />
        ${field(
          "Essential name",
          "itemName",
          "",
          'type="text" maxlength="80" required',
        )}
        <div class="formgrid">
          ${field(
            "Unit",
            "unit",
            "ml",
            'type="text" maxlength="12" required',
          )}${field(
            "Current stock",
            "stock",
            0,
            'type="number" min="0" max="100000" step="any" required',
          )}
          ${field(
            "Initial daily usage (whole household)",
            "daily",
            0,
            'type="number" min="0" max="1000" step="any" required',
          )}${field(
            "Safety stock",
            "safetyStock",
            0,
            'type="number" min="0" max="100000" step="any" required',
          )}
          ${field(
            "Snapshot date",
            "stockDate",
            todayISO(),
            `type="date" max="${todayISO()}" required`,
          )}${field(
            "Last purchase date (optional)",
            "purchaseDate",
            "",
            `type="date" max="${todayISO()}"`,
          )}
          ${field(
            "Record actual daily usage (optional)",
            "observation",
            "",
            'type="number" min="0" max="1000" step="any" placeholder="Leave blank if unknown"',
          )}
          <label
            >Priority<select name="priority">
              <option value="1">Low</option>
              <option value="2">Medium</option>
              <option value="3">High</option>
            </select></label
          >
        </div>
        <div class="actions">
          <button class="primary" type="submit">Save changes</button
          ><button class="secondary" type="button" data-close>Cancel</button>
        </div>
      </form>
    </dialog>
    <dialog id="recordDialog" aria-labelledby="recordTitle">
      <form id="recordForm">
        <h2 id="recordTitle">Record a stock event</h2>
        <p class="muted">
          Changes apply to your last recorded stock. For a fresh count, choose
          correction.
        </p>
        <input type="hidden" name="categoryId" /><input
          type="hidden"
          name="productId"
        />
        <label
          >Action<select name="kind">
            <option value="use">Used</option>
            <option value="purchase">Purchased</option>
            <option value="discard">Discarded</option>
            <option value="correction">Correction: measured total</option>
          </select></label
        >
        <div class="formgrid">
          ${field(
            "Amount (in this essential’s unit)",
            "quantity",
            "",
            'type="number" min="0" max="100000" step="any" required',
          )}${field(
            "Date",
            "date",
            todayISO(),
            `type="date" max="${todayISO()}" required`,
          )}${field(
            "Usage measured over how many days?",
            "days",
            1,
            'type="number" min="1" max="365" required',
          )}${field(
            "Purchase cost (£, optional)",
            "cost",
            "",
            'type="number" min="0" max="200" step="0.01"',
          )}
        </div>
        ${field(
          "Note / reason for correction",
          "note",
          "",
          'type="text" maxlength="160"',
        )}
        <p class="field-hint">
          Only use events train the daily consumption estimate. A purchase cost
          reduces the remaining planning budget.
        </p>
        <div class="actions">
          <button class="primary" type="submit">Save record</button
          ><button class="secondary" type="button" data-close>Cancel</button>
        </div>
      </form>
    </dialog>
    ${renderQuickStockDialog(state)}${renderSetupDialog(state)}`;
}
