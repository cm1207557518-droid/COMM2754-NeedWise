import { predict, todayISO, money } from "./engine.js?v=0.4.29";
import { renderQuickStockDialog, renderSetupDialog } from "./quick-entry.js?v=0.4.29";
import { workspaceTabs, workspacePager } from "./workspace-view.js?v=0.4.29";
import {
  escapeHtml,
  formatNumber,
  categoryImage,
  field,
} from "./ui.js?v=0.4.29";
export function renderInventory(state) {
  const toolbar = /* HTML */ `<div class="toolbar inventory-toolbar">
      <span class="inventory-count">
        <strong>${state.categories.length}</strong> essentials
      </span>
      <div class="actions">
        <button class="secondary" data-open-capture="barcode" aria-label="Scan a product">
          <span class="inventory-action-long">Scan a product</span><span class="inventory-action-short">Scan</span>
        </button>
        <button class="secondary" data-open-capture="receipt" aria-label="Record a receipt">
          <span class="inventory-action-long">Record a receipt</span><span class="inventory-action-short">Receipt</span>
        </button>
        <button class="secondary" data-setup-household aria-label="Set up my cupboard">
          <span class="inventory-action-long">Set up my cupboard</span><span class="inventory-action-short">Cupboard</span></button
        ><button class="primary" data-add-item aria-label="Add an essential"><span class="inventory-action-long">Add an essential</span><span class="inventory-action-short">Add</span></button>
      </div>
    </div>`;
  const stock = /* HTML */ `<section class="panel inventory-panel" aria-label="Household stock overview">
      <div class="tablewrap">
        <table id="stockTable" class="inventory-table">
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
                return /* HTML */ `<tr class="inventory-row" data-stock-row="${escapeHtml(category.id)}">
                  <td>
                    <div class="table-product">
                      <div class="product-art mini">
                        ${categoryImage(category)}
                      </div>
                      <div>
                        <strong>${escapeHtml(category.name)}</strong>
                      </div>
                    </div>
                  </td>
                  <td data-label="Recorded">
                    ${formatNumber(category.stock)}
                    ${escapeHtml(category.unit)}<small class="muted"
                      >${category.stockMethod === "estimated"
                        ? "Approximate · "
                        : ""}${escapeHtml(
                        category.stockDate || todayISO(),
                      )}</small
                    >
                  </td>
                  <td data-label="Today">
                    <strong>${formatNumber(forecast.estimatedStock)}</strong>
                    ${escapeHtml(category.unit)}
                  </td>
                  <td>
                    <span
                      class="pill ${forecast.rate > 0 && forecast.status === "In stock"
                        ? ""
                        : "warn"}"
                      >${forecast.rate <= 0 ? "Check usage" : forecast.status}</span>
                    ${forecast.depletionDate
                      ? `<small class="muted">Until ${escapeHtml(forecast.depletionDate)}</small>`
                      : ""}
                  </td>
                  <td>
                    <button
                      class="secondary"
                      type="button"
                      data-quick-stock="${escapeHtml(category.id)}"
                      data-quick-kind="recount"
                    >Update</button>
                  </td>
                </tr>`;
              })
              .join("")}
          </tbody>
        </table>
      </div>
      <nav class="inventory-pagination" aria-label="Stock pages">
        <span id="stockPageRange" class="inventory-page-range"></span>
        <div class="inventory-page-controls">
          <button class="secondary" type="button" data-stock-page="-1"
            aria-controls="stockTable" aria-label="Previous stock page">
            Previous
          </button>
          <span id="stockPageStatus" role="status" aria-live="polite"
            tabindex="-1"></span>
          <button class="secondary" type="button" data-stock-page="1"
            aria-controls="stockTable" aria-label="Next stock page">
            Next
          </button>
        </div>
      </nav>
      ${!state.categories.length
        ? '<div class="empty-state"><h2>Your cupboard is ready.</h2><p>Add your first essential to start a plan.</p></div>'
        : ""}
    </section>`;
  const history = /* HTML */ `<section class="panel inventory-history" ${state.ledger.length ? "" : "hidden"}>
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
          <tbody data-paged-list="stock-history" data-page-size="7" data-mobile-size="3">
            ${state.ledger
              .map(
                (entry) =>
                  `<tr data-page-item><td data-label="Date">${entry.date}</td><td data-label="Essential">${escapeHtml(state.categories.find((c) => c.id === entry.categoryId)?.name || entry.categoryId)}<small>${entry.kind}</small></td><td data-label="Amount">${formatNumber(entry.before)} → ${formatNumber(entry.after)}</td><td data-label="Note">${escapeHtml(entry.note || "")}${entry.cost !== undefined ? " " + money(entry.cost) : ""}</td></tr>`,
              )
              .join("")}
          </tbody>
        </table>
      </div>
      ${workspacePager("stock-history", "Stock history pagination")}
      ${!state.ledger.length
        ? '<p class="muted">Purchases, usage, discarded stock and corrections will appear here.</p>'
        : ""}
    </section>${state.ledger.length ? "" : '<p class="muted">No stock changes yet.</p>'}`;
  const dialogs = /* HTML */ `<dialog id="inventoryDialog" aria-labelledby="dialogTitle">
      <form id="inventoryForm">
        <div class="dialog-header">
          <h2 id="dialogTitle">Update item</h2>
          <button class="dialog-close" type="button" data-close aria-label="Close essential editor">×</button>
        </div>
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
          'type="text" maxlength="80" required autofocus',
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
  return `${toolbar}${workspaceTabs("inventory", [
    { id: "stock", label: "Current stock", content: stock },
    { id: "history", label: `History · ${state.ledger.length}`, content: history },
  ])}${dialogs}`;
}
