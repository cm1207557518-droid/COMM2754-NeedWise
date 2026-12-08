import { money, predict, productCheck } from "./engine.js?v=0.4.3";
import { catalogue } from "./household.js?v=0.4.3";
import { unitPrice } from "./format.js?v=0.4.3";
import { renderReceiptPanel } from "./capture-view.js?v=0.4.3";
import {
  escapeHtml,
  formatNumber,
  categoryImage,
  pageHeading,
  field,
} from "./ui.js?v=0.4.3";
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
export function renderLookup(state, lookupId) {
  const products = catalogue(state).filter((product) =>
    state.categories.some((category) => category.id === product.category),
  );
  return /* HTML */ `${pageHeading(
      "PRODUCT LOOKUP",
      "Scan it. Check it. Decide.",
      "Read a real barcode locally, inspect a saved product, or add the label details yourself.",
    )}
    <div class="actions tool-back">
      <button class="secondary" data-go="shopping">Back to this shop</button
      ><button class="text-button" data-go="inventory">
        View household stock
      </button>
    </div>
    <div class="lookup-layout">
      <section class="panel">
        <h2>Find a product</h2>
        <form id="lookupForm">
          <label
            >Barcode / catalogue ID<input
              name="barcode"
              type="text"
              maxlength="500"
              value="${escapeHtml(lookupId || "")}"
              placeholder="Scan a barcode, or try DEMO-05"
              required
          /></label>
          <div class="actions">
            <button class="primary" type="submit">Look up product</button>
          </div>
        </form>
        <div class="scanner">
          <div class="actions">
            <button class="secondary" id="startScanner">Start camera</button
            ><button class="secondary" id="stopScanner">Stop camera</button>
          </div>
          <video id="scannerVideo" playsinline muted hidden></video>
          <p id="scannerStatus" role="status">
            Camera and image recognition run locally. Real barcodes may need a
            new local product record.
          </p>
          <label class="file-label"
            >Or read a barcode from a photo<input
              id="barcodeImage"
              type="file"
              accept="image/*"
          /></label>
          <p class="field-hint">
            If camera access is unavailable, upload a clear image or type the
            code. Supported EAN, UPC and QR content is treated as text.
          </p>
        </div>
      </section>
      <section class="panel lookup-result-panel">
        <h2>Product details</h2>
        <div id="lookupResult" aria-live="polite">
          ${lookupId
            ? renderLookupResult(lookupId, state)
            : '<div class="lookup-placeholder"><span aria-hidden="true">⌕</span><h3>A little more information.</h3><p>Scan or choose a product to see the details here.</p></div>'}
        </div>
      </section>
    </div>
    ${renderReceiptPanel(state)}
    <details class="panel" id="manualProduct">
      <summary>Add a product to your local catalogue</summary>
      <p class="muted">
        Use the label’s unit and your actual pack price. Products are stored
        only in this browser.
      </p>
      ${state.categories.length
        ? `<form id="productForm"><div class="formgrid">
      ${field("Barcode or your own identifier", "barcode", lookupId || "", 'type="text" maxlength="500" required')}${field("Product name", "productName", "", 'type="text" maxlength="100" required')}
      <label>Essential / stock unit<select name="category" required>${state.categories.map((category) => /* HTML */ `<option value="${escapeHtml(category.id)}">${escapeHtml(category.name)} (${escapeHtml(category.unit)})</option>`).join("")}</select></label>${field("Brand (leave blank if unknown)", "brand", "", 'type="text" maxlength="80"')}
      ${field("Amount per pack (in selected unit)", "pack", "", 'type="number" min="0.01" max="100000" step="any" required')}${field("Pack price (£)", "price", "", 'type="number" min="0.01" max="200" step="0.01" required')}
      <label>Fragrance attribute<select name="fragrance"><option value="unknown">Unknown</option><option value="no">Marked fragrance-free</option><option value="yes">Fragranced</option></select></label><label>Packaging evidence<select name="eco"><option value="unknown">Unknown</option><option value="yes">Supporting evidence supplied</option><option value="no">No supporting claim</option></select></label>
      ${field("Ingredients (comma separated)", "ingredients", "", 'type="text" maxlength="1200"')}${field("Price / label source", "source", "", 'type="text" maxlength="180" placeholder="Shop or label you checked" required')}
      <label class="checkbox-field"><input name="ingredientsKnown" type="checkbox" /><span>I have supplied the complete ingredient list</span></label>
      </div><button class="primary" type="submit">Save local product</button></form>`
        : '<p>Add an essential in My inventory first.</p><button class="primary" data-go="inventory">Open inventory</button>'}
    </details>
    <section class="catalogue-section">
      <div class="section-heading">
        <div>
          <div class="eyebrow">LOCAL CATALOGUE · CHECK THE SOURCE</div>
          <h2>Compare what is available</h2>
        </div>
        <span>${products.length} items</span>
      </div>
      <div class="catalogue-grid">
        ${products
          .map((product) => {
            const category = state.categories.find(
              (item) => item.id === product.category,
            );
            return /* HTML */ `<article class="catalogue-card">
              <div class="product-art">${categoryImage(category)}</div>
              <div class="catalogue-copy">
                <span class="small-label">${escapeHtml(product.barcode)}</span>
                <h3>${escapeHtml(product.name)}</h3>
                <p class="muted">
                  ${formatNumber(product.pack)} ${escapeHtml(category.unit)} ·
                  ${escapeHtml(product.priceType || "demo")}
                </p>
              </div>
              <div class="catalogue-card-bottom">
                <strong>${money(product.price)}</strong
                ><button
                  class="secondary"
                  data-lookup="${escapeHtml(product.id)}"
                >
                  Inspect
                </button>
              </div>
            </article>`;
          })
          .join("")}
      </div>
    </section>`;
}
