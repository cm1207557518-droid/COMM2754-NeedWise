import { catalogue } from "../household.js";
import { renderLookupResult } from "../views/lookup-view.js";
import { lookupPublicProduct, sameBarcode } from "../product-provider.js";
import { compareProduct } from "../recommendation.js";

export function installProductLookup(app) {
  let controller = null;
  let generation = 0;
  let barcode = "";
  let draft = null;
  const get = (id) => document.getElementById(id);

  function stop() {
    generation++;
    controller?.abort();
    controller = null;
    draft = null;
  }

  function showLookup(id) {
    stop();
    barcode = id;
    const result = get("lookupResult");
    if (!result) return;
    result.innerHTML = renderLookupResult(id, app.getState());
    const entry = get("lookupForm")?.elements.namedItem("barcode");
    if (entry) entry.value = id;
    const form = get("productForm");
    if (form) {
      form.reset();
      form.elements.namedItem("barcode").value = id;
    }
    const notice = get("publicProductDraft");
    if (notice) notice.hidden = true;
    const match = catalogue(app.getState()).some(
      (product) => sameBarcode(product.barcode, id) || product.id === id,
    );
    if (get("manualProduct")) get("manualProduct").open = !match;
  }

  function fillPack() {
    const form = get("productForm");
    if (!form || !draft) return;
    const category = app
      .getState()
      .categories.find((item) => item.id === form.elements.namedItem("category").value);
    const pack = form.elements.namedItem("pack");
    if (category && draft.pack && category.unit === draft.unit && !pack.value)
      pack.value = String(draft.pack);
    get("publicProductDraft").textContent =
      `Public draft · ${draft.source} · ${draft.quantity || "Pack size not supplied"}. ${category && category.unit !== draft.unit ? "Units differ: enter the pack amount in your stock unit. " : ""}Check the label, complete ingredients and actual GBP price before saving.`;
  }

  async function query() {
    if (!app.canQuery()) return;
    stop();
    const ownGeneration = generation;
    const ownBarcode = barcode;
    controller = new AbortController();
    const ownController = controller;
    const dialog = get("barcodeDialog");
    const status = get("publicLookupStatus");
    const button = get("lookupResult")?.querySelector("[data-query-public]");
    if (!status || !dialog?.open) return;
    status.textContent = "Looking up public label data…";
    if (button) button.disabled = true;
    try {
      const result = await lookupPublicProduct(ownBarcode, { signal: ownController.signal });
      if (
        generation !== ownGeneration ||
        !dialog.open ||
        !status.isConnected ||
        ownController.signal.aborted
      )
        return;
      if (!result) {
        status.textContent = "No public record found. Enter the label and price manually below.";
        return;
      }
      draft = result;
      const form = get("productForm");
      if (!form) return;
      form.reset();
      const values = {
        barcode: ownBarcode,
        productName: result.name,
        brand: result.brand,
        ingredients: result.ingredients.join(", "),
        fragrance: result.fragrance,
        category: "",
        pack: "",
        price: "",
        source: "",
        eco: "unknown",
      };
      for (const [name, value] of Object.entries(values))
        form.elements.namedItem(name).value = value;
      form.elements.namedItem("ingredientsKnown").checked = false;
      form.elements.namedItem("detailsConfirmed").checked = false;
      get("manualProduct").open = true;
      get("publicProductDraft").hidden = false;
      fillPack();
      status.textContent =
        "Draft found. Choose the essential and verify the label and price below.";
      app.markDirty();
      form.elements.namedItem("category").focus();
    } catch (cause) {
      if (generation !== ownGeneration || ownController.signal.aborted || !status.isConnected)
        return;
      status.textContent =
        cause?.code === "TIMEOUT"
          ? "Public lookup timed out. Retry or enter the label manually."
          : "Public details could not be verified. Retry or enter the label manually.";
    } finally {
      if (generation === ownGeneration) {
        controller = null;
        if (button?.isConnected) button.disabled = false;
      }
    }
  }

  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element) || !app.canQuery()) return;
    const button = event.target.closest(
      "[data-query-public], [data-use-scan], [data-edit-product]",
    );
    if (!button || button.disabled) return;
    event.preventDefault();
    if (button.hasAttribute("data-query-public")) void query();
    else if (button.hasAttribute("data-edit-product")) {
      const product = app
        .getState()
        .customProducts.find((item) => item.id === button.dataset.editProduct);
      const form = get("productForm");
      if (!product || !form) return;
      stop();
      form.reset();
      const values = {
        productId: product.id,
        barcode: product.barcode,
        productName: product.name,
        category: product.category,
        pack: product.pack,
        price: product.price / 100,
        source: product.source,
        brand: product.brand,
        fragrance: product.fragrance,
        eco: product.eco || "unknown",
        ingredients: product.ingredients.join(", "),
      };
      for (const [name, value] of Object.entries(values))
        form.elements.namedItem(name).value = value ?? "";
      form.elements.namedItem("ingredientsKnown").checked = product.ingredientsKnown ?? false;
      get("manualProduct").open = true;
      app.markDirty();
      form.elements.namedItem("price").focus();
    } else {
      const comparison = compareProduct(app.getState(), button.dataset.useScan);
      if (!comparison.canPreviewReplacement) {
        app.notify(comparison.replacementReason);
        return;
      }
      app.closeScanner();
      app.openTask(comparison.replacement.id, "edit", comparison.replacement);
    }
  });

  document.addEventListener("change", (event) => {
    if (
      event.target instanceof Element &&
      event.target.closest("#productForm") &&
      event.target.name === "category"
    ) {
      const pack = get("productForm").elements.namedItem("pack");
      if (draft) pack.value = "";
      fillPack();
    }
  });

  return { showLookup, stop };
}
