import { money, predict, productCheck } from "./engine.js?v=0.4.10";
import { catalogue } from "./household.js?v=0.4.10";
import { unitPrice } from "./format.js?v=0.4.10";
import { renderReceiptPanel } from "./capture-view.js?v=0.4.10";
import {
  escapeHtml,
  formatNumber,
  categoryImage,
  field,
} from "./ui.js?v=0.4.10";
export function sameBarcode(left, right) {
  const normalise = (value) =>
    /^\d{12,13}$/.test(value)
      ? value.padStart(13, "0")
      : value.trim().toUpperCase();
  return normalise(left) === normalise(right);
}
export function renderLookupResult(id, state) {
  const products = catalogue(state);
  const product = products.find(
    (item) => sameBarcode(item.barcode, id) || item.id === id,
  );
  if (!product)
    return /* HTML */ `<div class="notice note-warn">
      <strong>Barcode read: ${escapeHtml(id)}</strong>
      <p>
        No match in your local catalogue. Add the product below; no external
        product database was queried.
      </p>
    </div>`;
  const category = state.categories.find(
    (item) => item.id === product.category,
  );
  if (!category)
    return '<p class="notice">This product’s essential was removed. Add an essential before using this product.</p>';
  const forecast = predict(category, state.prefs);
  const check = productCheck(product, state.prefs);
  const alternatives = products.filter(
    (item) =>
      item.category === category.id &&
      item.id !== product.id &&
      productCheck(item, state.prefs).status === "Match",
  );
  const recommendation =
    state.prefs.fragranceFree && product.fragrance !== "no"
      ? "Does not meet your fragrance-free requirement."
      : check.status === "Conflict"
        ? "Excluded by your current firm preferences."
        : check.status === "Unknown"
          ? "Information is missing. This product cannot establish a match with your current filters."
          : forecast.need === 0
            ? "You already have enough for the planning period."
            : "Potentially relevant to your current forecast gap.";
  return /* HTML */ `<article class="lookup-product">
    <div class="lookup-product-head">
      <div class="product-art large">${categoryImage(category)}</div>
      <div>
        <span class="eyebrow">${escapeHtml(product.barcode)}</span>
        <h3>${escapeHtml(product.name)}</h3>
        <p class="lookup-price">
          ${money(product.price)}
          <span class="muted"
            >/ ${product.pack} ${escapeHtml(category.unit)}</span
          >
        </p>
      </div>
    </div>
    <div class="notice">
      <strong>${recommendation}</strong>
      <p>
        <span class="pill ${check.status === "Match" ? "" : "warn"}"
          >${check.status}</span
        >
        ${escapeHtml(
          check.reasons.join(" ") || "Passes the current firm filters.",
        )}
      </p>
    </div>
    <dl class="product-facts">
      <div>
        <dt>Brand</dt>
        <dd>${escapeHtml(product.brand || "Unknown")}</dd>
      </div>
      <div>
        <dt>Comparable price</dt>
        <dd>${escapeHtml(unitPrice(product, category.unit))}</dd>
      </div>
      <div>
        <dt>Fragrance</dt>
        <dd>
          ${product.fragrance === "no"
            ? "Fragrance-free attribute"
            : product.fragrance === "yes"
              ? "Fragranced"
              : "Unknown"}
        </dd>
      </div>
      <div>
        <dt>Ingredients</dt>
        <dd>
          ${escapeHtml(
            product.ingredients.join(", ") || "Unknown / not supplied",
          )}
        </dd>
      </div>
      <div>
        <dt>Packaging evidence</dt>
        <dd>${escapeHtml(product.eco || "unknown")}</dd>
      </div>
      <div>
        <dt>Source / price date</dt>
        <dd>
          ${escapeHtml(product.source || "Local record")} ·
          ${escapeHtml(product.priceDate || "Date not supplied")} ·
          ${escapeHtml(product.priceType || "demo")}
        </dd>
      </div>
    </dl>
    <p class="field-hint">
      Match only describes the data supplied and your current filters. Unknown
      is not a safety guarantee; ingredient and packaging attributes need
      checking against the real label.
    </p>
    <button class="primary" data-record-product="${escapeHtml(product.id)}">
      Record this purchase
    </button>
    <details class="reason-details">
      <summary>Alternative products</summary>
      ${alternatives
        .map(
          (item) =>
            /* HTML */ `<div class="line">
              <span>${escapeHtml(item.name)} · ${money(item.price)}</span
              ><button class="secondary" data-lookup="${escapeHtml(item.id)}">
                Inspect
              </button>
            </div>`,
        )
        .join("") ||
      "<p>No alternative with a Match result is available in the local catalogue.</p>"}
    </details>
  </article>`;
}
function renderManualProduct(state, lookupId) {
  return /* HTML */ `<details class="panel" id="manualProduct">
    <summary>Add a product</summary>
    <p class="muted">Enter the pack amount and price from the label or receipt.</p>
    ${state.categories.length
      ? /* HTML */ `<form id="productForm">
          <div class="formgrid">
            ${field("Barcode or your own identifier", "barcode", lookupId || "", 'type="text" maxlength="500" required')}
            ${field("Product name", "productName", "", 'type="text" maxlength="100" required')}
            <label>Essential / stock unit
              <select name="category" required>
                ${state.categories.map((category) => /* HTML */ `<option value="${escapeHtml(category.id)}">${escapeHtml(category.name)} (${escapeHtml(category.unit)})</option>`).join("")}
              </select>
            </label>
            ${field("Brand (leave blank if unknown)", "brand", "", 'type="text" maxlength="80"')}
            ${field("Amount per pack (in selected unit)", "pack", "", 'type="number" min="0.01" max="100000" step="any" required')}
            ${field("Pack price (£)", "price", "", 'type="number" min="0.01" max="200" step="0.01" required')}
            <label>Fragrance attribute
              <select name="fragrance">
                <option value="unknown">Unknown</option>
                <option value="no">Marked fragrance-free</option>
                <option value="yes">Fragranced</option>
              </select>
            </label>
            <label>Packaging evidence
              <select name="eco">
                <option value="unknown">Unknown</option>
                <option value="yes">Supporting evidence supplied</option>
                <option value="no">No supporting claim</option>
              </select>
            </label>
            ${field("Ingredients (comma separated)", "ingredients", "", 'type="text" maxlength="1200"')}
            ${field("Price / label source", "source", "", 'type="text" maxlength="180" placeholder="Shop or label you checked" required')}
            <label class="checkbox-field">
              <input name="ingredientsKnown" type="checkbox" />
              <span>I have supplied the complete ingredient list</span>
            </label>
          </div>
          <button class="primary" type="submit">Save local product</button>
        </form>`
      : '<p>Add an essential before adding a product.</p><button class="primary" data-go="inventory">Open inventory</button>'}
  </details>`;
}

// The tools share one set of forms wherever they are opened.
export function renderCaptureDialogs(state, lookupId) {
  return /* HTML */ `<dialog id="barcodeDialog" class="capture-dialog capture-barcode-dialog" aria-labelledby="barcodeDialogTitle">
    <div class="dialog-header">
      <h2 id="barcodeDialogTitle">Scan a product</h2>
      <button class="dialog-close" type="button" data-close-capture aria-label="Close product scanner">×</button>
    </div>
    <div class="capture-dialog-body">
      <p class="capture-intro">Scan a barcode, upload a photo or enter the number.</p>
      <div class="capture-layout lookup-layout">
        <section class="capture-input-panel">
          <div class="scanner">
            <div class="scanner-window">
              <video id="scannerVideo" playsinline muted hidden></video>
              <div class="scanner-guide">
                <svg viewBox="0 0 80 52" aria-hidden="true">
                  <path d="M4 16V4h14M62 4h14v12M76 36v12H62M18 48H4V36M18 14v24M25 14v24M33 14v24M38 14v24M46 14v24M55 14v24M62 14v24" />
                </svg>
                <span>Keep the barcode inside the frame</span>
              </div>
            </div>
            <div class="actions">
              <button class="primary" type="button" id="startScanner">Start camera</button>
              <button class="text-button" type="button" id="stopScanner">Stop camera</button>
            </div>
            <p id="scannerStatus" class="field-hint" role="status">Ready to scan a product.</p>
            <label class="file-label">Upload a barcode photo
              <input id="barcodeImage" type="file" accept="image/*" />
            </label>
          </div>
          <form id="lookupForm" class="barcode-entry">
            <label>Barcode / catalogue ID
              <input name="barcode" type="text" maxlength="500" value="${escapeHtml(lookupId || "")}" placeholder="Enter the number below the barcode" required />
            </label>
            <button class="secondary" type="submit">Look up product</button>
          </form>
        </section>
        <section class="lookup-result-panel">
          <h3>Product details</h3>
          <div id="lookupResult" aria-live="polite">
            ${lookupId
              ? renderLookupResult(lookupId, state)
              : '<div class="lookup-placeholder"><span aria-hidden="true">⌕</span><h3>Find your product</h3><p>Its price, pack size and match with your preferences will appear here.</p></div>'}
          </div>
        </section>
      </div>
      ${renderManualProduct(state, lookupId)}
    </div>
  </dialog>
  <dialog id="receiptDialog" class="capture-dialog capture-receipt-dialog" aria-labelledby="receiptDialogTitle">
    <div class="dialog-header">
      <h2 id="receiptDialogTitle">Record a receipt</h2>
      <button class="dialog-close" type="button" data-close-capture aria-label="Close receipt reader">×</button>
    </div>
    <div class="capture-dialog-body">
      ${renderReceiptPanel(state)}
    </div>
  </dialog>`;
}

export function renderLookup(state) {
  const products = catalogue(state).filter((product) =>
    state.categories.some((category) => category.id === product.category),
  );
  return /* HTML */ `<div class="capture-launch-grid">
      <section class="capture-launch-card">
        <span class="capture-launch-icon" aria-hidden="true">
          <svg viewBox="0 0 48 48"><path d="M5 16V6h10M33 6h10v10M43 32v10H33M15 42H5V32M14 15v18M20 15v18M25 15v18M31 15v18M35 15v18" /></svg>
        </span>
        <h2>Scan a product</h2>
        <p>Check a product’s price, pack size and suitability before you buy.</p>
        <button class="primary" type="button" data-open-capture="barcode">Open product scanner</button>
      </section>
      <section class="capture-launch-card">
        <span class="capture-launch-icon" aria-hidden="true">
          <svg viewBox="0 0 48 48"><path d="M12 5h24v38l-6-4-6 4-6-4-6 4V5ZM18 14h12M18 21h12M18 28h8" /></svg>
        </span>
        <h2>Record a receipt</h2>
        <p>Add purchases from a photo or pasted text, then review them together.</p>
        <button class="primary" type="button" data-open-capture="receipt">Open receipt reader</button>
      </section>
    </div>
    <section class="catalogue-section">
      <div class="section-heading">
        <h2>Your product catalogue</h2>
        <span>${products.length} products</span>
      </div>
      <div class="catalogue-grid">
        ${products.map((product) => {
          const category = state.categories.find((item) => item.id === product.category);
          return /* HTML */ `<article class="catalogue-card">
            <div class="product-art">${categoryImage(category)}</div>
            <div class="catalogue-copy">
              <span class="small-label">${escapeHtml(product.barcode)}</span>
              <h3>${escapeHtml(product.name)}</h3>
              <p class="muted">${formatNumber(product.pack)} ${escapeHtml(category.unit)}</p>
            </div>
            <div class="catalogue-card-bottom">
              <strong>${money(product.price)}</strong>
              <button class="secondary" type="button" data-lookup="${escapeHtml(product.id)}">Inspect</button>
            </div>
          </article>`;
        }).join("")}
      </div>
    </section>`;
}
