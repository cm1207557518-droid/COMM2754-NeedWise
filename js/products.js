import {
  candidateDetails,
  choiceDetails,
  isISODate,
  todayISO,
  validNumber,
  money,
  predict,
  productCheck,
} from "./engine.js";
import { availableBudget, catalogue, currentPlan, recommendationCatalogue, taskList } from "./household.js";
import {
  byId,
  formText,
  replaceContent,
  renderTemplate,
  replaceText,
  setValue,
  workspacePager,
  formatNumber,
  categoryImage,
  modeLabels,
  unitPrice,
  view,
  optionMarkup,
} from "./ui.js";
import { renderReceiptPanel } from "./capture.js";

// 用条码查询公开的商品资料
const PROVIDERS = Object.freeze([
  { id: "open-beauty-facts", host: "world.openbeautyfacts.org" },
  { id: "open-products-facts", host: "world.openproductsfacts.org" },
]);
const FIELDS = "code,product_name,brands,quantity,ingredients_text,labels_tags,categories_tags";
const REQUEST_TIMEOUT = 9000;
const MAX_RESPONSE_SIZE = 262144;
const MAX_FIELD_SIZE = 12000;
const MAX_INGREDIENTS = 60;
const FRAGRANCE_FREE_LABELS = new Set([
  "en:fragrance-free",
  "en:perfume-free",
  "en:no-added-fragrance",
  "en:without-perfume",
  "fr:sans-parfum",
]);

function failure(code, message) {
  const error = new Error(message);
  error.code = code;
  if (code === "TIMEOUT") error.name = "TimeoutError";
  return error;
}

function invalidResponse() {
  return failure(
    "INVALID_RESPONSE",
    "Product data could not be verified. Check the label or enter the details manually.",
  );
}

function cancelled() {
  const error = new Error("Product lookup cancelled.");
  error.name = "AbortError";
  return error;
}

function sameBarcode(left, right) {
  const normalise = (value) =>
    /^\d{12,13}$/.test(value) ? value.padStart(13, "0") : value.trim().toUpperCase();
  return normalise(left) === normalise(right);
}

function isValidGTIN(barcode) {
  if (typeof barcode !== "string" || !/^(?:\d{8}|\d{12}|\d{13}|\d{14})$/.test(barcode)) {
    return false;
  }
  let sum = 0;
  for (let index = barcode.length - 2, weight = 3; index >= 0; index--, weight = 4 - weight) {
    sum += Number(barcode[index]) * weight;
  }
  return (10 - (sum % 10)) % 10 === Number(barcode.at(-1));
}

function requireBarcode(barcode) {
  if (!isValidGTIN(barcode)) {
    throw failure(
      "INVALID_BARCODE",
      "Enter a valid 8, 12, 13 or 14-digit product barcode, or enter the details manually.",
    );
  }
}

function record(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function textField(product, key) {
  const value = product[key];
  if (value === undefined || value === null) return "";
  if (typeof value !== "string" || value.length > MAX_FIELD_SIZE) throw invalidResponse();
  return value;
}

function text(value, limit) {
  return value
    .replace(/<[^>]*>/g, " ")
    .replace(/[<>\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
}

function tagsField(product, key) {
  const value = product[key];
  if (value === undefined || value === null) return [];
  if (
    !Array.isArray(value) ||
    value.length > 100 ||
    value.some((tag) => typeof tag !== "string" || tag.length > 200)
  ) {
    throw invalidResponse();
  }
  return value;
}

function packageAmount(quantity) {
  const amount = "(\\d+(?:\\.\\d+)?)";
  const unit =
    "(ml|millilitres?|milliliters?|g|grams?|count|counts|ct|units?|pieces?|pcs?|rolls?|bags?|wipes?|tablets?)";
  const simple = quantity.match(new RegExp(`^${amount}\\s*${unit}$`, "i"));
  const multiple = quantity.match(new RegExp(`^(\\d+)\\s*(?:x|\\u00d7)\\s*${amount}\\s*${unit}$`, "i"));
  const reversed = quantity.match(new RegExp(`^${amount}\\s*${unit}\\s*(?:x|\\u00d7)\\s*(\\d+)$`, "i"));
  let count = 1;
  let size;
  let label;
  if (simple) {
    [, size, label] = simple;
  } else if (multiple) {
    [, count, size, label] = multiple;
  } else if (reversed) {
    [, size, label, count] = reversed;
  } else {
    return { pack: null, unit: null };
  }
  const pack = Number(size) * Number(count);
  const normalUnit = /^(ml|millilit)/i.test(label) ? "ml" : /^(g|gram)/i.test(label) ? "g" : "unit";
  if (
    !Number.isFinite(pack) ||
    pack < 0.01 ||
    pack > 100000 ||
    Number(count) < 1 ||
    Number(count) > 1000 ||
    (normalUnit === "unit" && !Number.isInteger(Number(size)))
  ) {
    return { pack: null, unit: null };
  }
  return { pack, unit: normalUnit };
}

function ingredientsList(value) {
  const parts = [];
  let start = 0;
  let depth = 0;
  // Keep commas within ingredient qualifiers together; this is not a completeness claim.
  for (let index = 0; index < value.length; index++) {
    const character = value[index];
    if (character === "(" || character === "[") depth++;
    if (character === ")" || character === "]") depth = Math.max(0, depth - 1);
    if (depth === 0 && /[,;\r\n]/.test(character)) {
      parts.push(value.slice(start, index));
      start = index + 1;
    }
  }
  parts.push(value.slice(start));
  const ingredients = [];
  let remaining = 1200;
  for (const part of parts) {
    const ingredient = text(part, Math.min(80, remaining));
    if (!ingredient) continue;
    ingredients.push(ingredient);
    remaining -= ingredient.length + 2;
    if (ingredients.length >= MAX_INGREDIENTS || remaining <= 0) break;
  }
  return ingredients;
}

function parsePublicProduct(payload, barcode, provider) {
  requireBarcode(barcode);
  if (
    !PROVIDERS.some((item) => item.id === provider) ||
    !record(payload) ||
    payload.code !== barcode ||
    ![0, 1].includes(payload.status)
  ) {
    throw invalidResponse();
  }
  if (payload.status === 0) {
    if (payload.product !== undefined && payload.product !== null) throw invalidResponse();
    return null;
  }
  const product = payload.product;
  if (!record(product) || product.code !== barcode) throw invalidResponse();
  const rawQuantity = text(textField(product, "quantity"), MAX_FIELD_SIZE);
  const rawIngredients = textField(product, "ingredients_text");
  const labels = tagsField(product, "labels_tags");
  tagsField(product, "categories_tags");
  const { pack, unit } =
    rawQuantity.length <= 100 ? packageAmount(rawQuantity) : { pack: null, unit: null };
  const fragrance = /\b(?:parfum|fragrance)\b/i.test(text(rawIngredients, MAX_FIELD_SIZE))
    ? "yes"
    : labels.some((label) => FRAGRANCE_FREE_LABELS.has(label.toLowerCase()))
      ? "no"
      : "unknown";
  return {
    barcode,
    name: text(textField(product, "product_name"), 100),
    brand: text(textField(product, "brands"), 80),
    quantity: rawQuantity.slice(0, 100),
    pack,
    unit,
    ingredients: ingredientsList(rawIngredients),
    fragrance,
    source: provider,
  };
}

async function fetchProduct(barcode, provider, signal, fetchImpl) {
  const controller = new AbortController();
  let timedOut = false;
  let rejectStop;
  const stop = new Promise((resolve, reject) => {
    rejectStop = reject;
  });
  const onAbort = () => {
    controller.abort();
    rejectStop(cancelled());
  };
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
    rejectStop(failure("TIMEOUT", "Product lookup timed out. Try again or enter the details manually."));
  }, REQUEST_TIMEOUT);
  signal?.addEventListener("abort", onAbort, { once: true });
  const url = `https://${provider.host}/api/v2/product/${barcode}.json?fields=${FIELDS}`;
  try {
    if (signal?.aborted) throw cancelled();
    const request = (async () => {
      const response = await fetchImpl(url, {
        method: "GET",
        credentials: "omit",
        redirect: "error",
        mode: "cors",
        referrerPolicy: "no-referrer",
        signal: controller.signal,
      });
      if (response.redirected || (response.url && response.url !== url)) throw invalidResponse();
      if (response.status !== 200 && response.status !== 404) {
        throw failure(
          "HTTP_ERROR",
          "The product service is unavailable. Try again or enter the details manually.",
        );
      }
      const type = response.headers?.get("content-type") || "";
      if (!/^application\/(?:[a-z\d!#$&^_.+-]+\+)?json(?:\s*;|$)/i.test(type)) throw invalidResponse();
      const length = response.headers.get("content-length");
      if (length && (!/^\d+$/.test(length) || Number(length) > MAX_RESPONSE_SIZE)) throw invalidResponse();
      const body = await response.text();
      if (body.length > MAX_RESPONSE_SIZE) throw invalidResponse();
      let payload;
      try {
        payload = JSON.parse(body);
      } catch {
        throw invalidResponse();
      }
      const draft = parsePublicProduct(payload, barcode, provider.id);
      if (response.status === 404 && draft !== null) throw invalidResponse();
      return draft;
    })();
    const draft = await Promise.race([request, stop]);
    if (signal?.aborted) throw cancelled();
    return draft;
  } catch (error) {
    if (signal?.aborted) throw cancelled();
    if (timedOut)
      throw failure("TIMEOUT", "Product lookup timed out. Try again or enter the details manually.");
    if (["INVALID_RESPONSE", "HTTP_ERROR"].includes(error?.code) || error?.name === "AbortError")
      throw error;
    throw failure(
      "NETWORK_ERROR",
      "Could not connect to the product service. Try again or enter the details manually.",
    );
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
    controller.abort();
  }
}

async function lookupPublicProduct(barcode, { signal, fetchImpl = fetch } = {}) {
  if (signal?.aborted) throw cancelled();
  requireBarcode(barcode);
  if (typeof fetchImpl !== "function") {
    throw failure("NETWORK_ERROR", "Product lookup is unavailable. Enter the details manually.");
  }
  for (const provider of PROVIDERS) {
    if (signal?.aborted) throw cancelled();
    const draft = await fetchProduct(barcode, provider, signal, fetchImpl);
    if (draft !== null) return draft;
  }
  return null;
}

// 将扫码商品与原来的建议放在一起比较
function dataSource(product) {
  return {
    source: product.source || "Source not recorded",
    priceDate: product.priceDate ?? null,
    priceType: product.priceType ?? "unverified",
    isDemo: product.priceType === "demo",
    priceBasis:
      product.priceType === "snapshot"
        ? "user-snapshot"
        : product.priceType === "demo"
          ? "demo"
          : "unverified",
  };
}

function missionStatus(state, item) {
  if (
    (state.ledger ?? []).some(
      (event) =>
        event.kind === "purchase" &&
        event.missionId === state.mission.id &&
        event.categoryId === item.categoryId,
    )
  )
    return "purchased";
  return (state.mission.unavailableCategoryIds ?? []).includes(item.categoryId) ? "unavailable" : "pending";
}

// Reserve other planned purchases before assessing a replacement. Confirmed
// trip amounts take precedence over a newly computed automatic suggestion.
function reservedBudget(state, plan, categoryId, mission) {
  const reserved = new Map(
    plan
      .filter((line) => line.forecast.category.id !== categoryId)
      .map((line) => [line.forecast.category.id, line.choice.cost]),
  );
  for (const item of mission?.plan ?? []) {
    if (item.categoryId === categoryId) continue;
    reserved.set(item.categoryId, missionStatus(state, item) === "pending" ? item.cost : 0);
  }
  return [...reserved.values()].reduce((sum, cost) => sum + cost, 0);
}

function describe(forecast, product, count, pool, prefs, automaticIds) {
  return {
    ...choiceDetails(forecast, product, count, pool, prefs),
    ...dataSource(product),
    automaticEligible: automaticIds.has(product.id),
  };
}

// This is a read-only comparison, not a shopping operation. The returned edit
// must still go through previewTaskChange and the existing confirmation form.
function compareProduct(state, productId, asOf = todayISO()) {
  if (!isISODate(asOf)) throw new Error("Invalid comparison date.");
  const allProducts = catalogue(state);
  const product = allProducts.find((item) => item.id === productId) ?? null;
  const category = state.categories.find((item) => item.id === product?.category) ?? null;
  const budget = availableBudget(state, asOf);
  const base = {
    product,
    category,
    date: asOf,
    mode: state.prefs.mode ?? "minimal-waste",
    forecast: null,
    current: null,
    scanned: null,
    candidates: [],
    task: null,
    taskSource: null,
    missionStage: state.mission?.stage ?? "idle",
    availableBudget: budget,
    reservedCost: 0,
    remainingBudget: budget,
    canPreviewReplacement: false,
    replacementReason: "This product is not linked to a current inventory item. Review it in Shop first.",
    replacement: null,
  };
  if (!product || !category) return base;

  // Every side uses this exact dated forecast, including a confirmed trip's
  // quantity. Trip counts and prices remain facts; the gap is a prediction.
  const plan = currentPlan(state, asOf);
  const line = plan.find((item) => item.forecast.category.id === category.id);
  const forecast = line.forecast;
  const tasks = taskList(state, asOf, plan);
  const mission = ["ready", "shopping"].includes(state.mission?.stage) ? state.mission : null;
  const missionItem = mission?.plan.find((item) => item.categoryId === category.id) ?? null;
  const editableTask = mission
    ? (tasks.find(
        (task) => task.id === missionItem?.taskId && ["planned", "postponed"].includes(task.status),
      ) ?? null)
    : (tasks.find(
        (task) => task.categoryId === category.id && ["planned", "postponed"].includes(task.status),
      ) ?? null);
  const status = missionItem ? missionStatus(state, missionItem) : null;
  const task = missionItem
    ? {
        id: missionItem.taskId,
        categoryId: missionItem.categoryId,
        productId: missionItem.productId,
        count: missionItem.count,
        date: missionItem.date,
        status: status === "purchased" ? "completed" : "planned",
        ...(editableTask?.issue ? { issue: editableTask.issue } : {}),
      }
    : editableTask;
  const pool = recommendationCatalogue(state);
  const automaticIds = new Set(pool.map((item) => item.id));
  const reservedCost = reservedBudget(state, plan, category.id, mission);
  const remainingBudget = Math.max(0, budget - reservedCost);
  const prefs = { ...state.prefs, budget: remainingBudget };
  const candidates = candidateDetails(forecast, pool, prefs).map((detail) => ({
    ...detail,
    ...dataSource(detail.product),
    automaticEligible: true,
  }));
  let scanned = candidates.find((detail) => detail.product.id === product.id);
  if (!scanned) {
    const desiredCount =
      forecast.need > 0 && product.pack > 0 ? Math.min(100, Math.ceil(forecast.need / product.pack)) : 0;
    const affordableCount =
      product.price > 0 ? Math.min(desiredCount, Math.floor(remainingBudget / product.price)) : 0;
    scanned = describe(forecast, product, affordableCount || desiredCount, pool, prefs, automaticIds);
    scanned.recommended = false;
    scanned.reason =
      "Not part of the automatic recommendation catalogue. An explicit manual choice must be reviewed.";
  }

  let current = null;
  const selected = allProducts.find((item) => item.id === task?.productId && item.category === category.id);
  if (task && (selected || missionItem)) {
    // A saved catalogue price may have changed since the trip was confirmed.
    const currentProduct = missionItem
      ? {
          ...(selected ?? {}),
          id: missionItem.productId,
          category: category.id,
          name: missionItem.productName,
          pack: missionItem.pack,
          price: missionItem.cost / missionItem.count,
        }
      : selected;
    current = describe(forecast, currentProduct, task.count, pool, prefs, automaticIds);
    current.taskId = task.id;
    current.date = task.date;
    current.confirmed = Boolean(missionItem);
    current.status = status ?? task.status;
    if (missionItem) {
      current.cost = missionItem.cost;
      current.priceBasis = "confirmed-shopping-list";
      current.catalogueSource = current.source;
      current.cataloguePriceDate = current.priceDate;
      current.source = "Confirmed shopping-list snapshot";
      current.priceDate = null;
    }
  } else if (!mission && line.choice.product) {
    current = describe(forecast, line.choice.product, line.choice.count, pool, prefs, automaticIds);
    current.confirmed = false;
    current.status = "suggested";
  }

  const staleMission =
    missionItem &&
    (!editableTask ||
      editableTask.productId !== missionItem.productId ||
      editableTask.count !== missionItem.count ||
      editableTask.date !== missionItem.date);
  let replacementReason = "Review the proposed change before confirming it. Nothing has been purchased.";
  if (mission?.stage === "shopping")
    replacementReason =
      "Shopping is in progress. The confirmed list cannot be replaced here. Finish this shop and review the next plan in Shop.";
  else if (status === "purchased")
    replacementReason =
      "This trip item has already been purchased. Review its actual record rather than replacing it.";
  else if (forecast.need <= 0)
    replacementReason = "Current stock covers the planning period and safety stock. No purchase is needed.";
  else if (!task || !editableTask || task.issue || staleMission)
    replacementReason =
      "No valid editable task matches this item in the current shop. Review and confirm the list in Shop first.";
  else if (status === "unavailable")
    replacementReason = "This trip item is marked as not bought. Review the shopping trip in Shop first.";
  else if (scanned.check.status !== "Match") replacementReason = scanned.check.reasons.join(" ");
  else if (!scanned.affordable || scanned.count < 1)
    replacementReason = "No pack fits the remaining budget after the other planned shopping items.";
  else if (task.productId === product.id)
    replacementReason = "This product is already selected. Review quantities in Shop if needed.";
  else {
    return {
      ...base,
      forecast,
      current,
      scanned,
      candidates,
      task,
      taskSource: missionItem ? "mission" : "task",
      reservedCost,
      remainingBudget,
      canPreviewReplacement: true,
      replacementReason,
      replacement: {
        id: task.id,
        categoryId: category.id,
        productId: product.id,
        count: scanned.count,
        date: task.date < asOf ? asOf : task.date,
        status: "planned",
      },
    };
  }
  return {
    ...base,
    forecast,
    current,
    scanned,
    candidates,
    task,
    taskSource: missionItem ? "mission" : task ? "task" : null,
    reservedCost,
    remainingBudget,
    replacementReason,
  };
}

// 保存手动核对过的商品
export function updateProduct(state, data) {
  const id = formText(data, "productId");
  const category = formText(data, "category");
  const pack = Number(data.get("pack"));
  const price = Number(data.get("price"));
  const barcode = formText(data, "barcode");
  if (!data.has("detailsConfirmed")) {
    throw new Error("Check the essential, unit, pack amount, GBP price and label before saving.");
  }
  if (
    !state.categories.some((item) => item.id === category) ||
    !validNumber(pack, 0.01, 100000) ||
    !validNumber(price, 0.01, 200)
  ) {
    throw new Error("Check the essential, pack amount and price.");
  }

  const duplicate = catalogue(state).some(
    (product) => product.id !== id && sameBarcode(product.barcode, barcode),
  );
  if (duplicate) {
    throw new Error("This barcode already has a local product. Look it up to review its details.");
  }

  const index = state.customProducts.findIndex((product) => product.id === id);
  if (id && index === -1) {
    throw new Error("This local product changed. Look it up again before editing.");
  }
  const ingredients = formText(data, "ingredients")
    .split(",")
    .map((name) => name.trim());
  const product = {
    id: id || "local-" + crypto.randomUUID(),
    category,
    name: formText(data, "productName"),
    pack,
    price: Math.round(price * 100),
    fragrance: formText(data, "fragrance"),
    barcode,
    ingredients: [...new Set(ingredients.filter(Boolean))],
    ingredientsKnown: data.has("ingredientsKnown"),
    brand: formText(data, "brand"),
    eco: formText(data, "eco"),
    discount: 0,
    source: formText(data, "source"),
    priceDate: todayISO(),
    priceType: "snapshot",
  };
  if (id) state.customProducts[index] = product;
  else state.customProducts.push(product);
  return product;
}

// 商品详情和比较结果
function renderLookupResult(id, state) {
  const products = catalogue(state);
  const product = products.find((item) => sameBarcode(item.barcode, id) || item.id === id);
  if (!product)
    return renderTemplate("lookup-no-match", (root) => {
      replaceText(root, "barcode", id);
      replaceContent(
        root,
        "notice",
        isValidGTIN(id) ? renderTemplate("lookup-public-search") : renderTemplate("lookup-invalid-barcode"),
      );
    });
  const category = state.categories.find((item) => item.id === product.category);
  if (!category) return renderTemplate("lookup-missing-essential");
  const forecast = predict(category, state.prefs);
  const check = productCheck(product, state.prefs);
  const comparison = compareProduct(state, product.id);
  const alternatives = comparison.candidates.filter((item) => item.product.id !== product.id).slice(0, 3);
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
  return renderTemplate("lookup-product-details", (root) => {
    view(root, "price-badge").setAttribute("class", "pill " + (product.priceType === "snapshot" ? "" : "warn"));
    view(root, "match-badge").setAttribute("class", "pill " + (check.status === "Match" ? "" : "warn"));
    view(root, "record-purchase").setAttribute("data-record-product", product.id);
    replaceContent(root, "category-image", categoryImage(category));
    replaceText(root, "barcode", product.barcode);
    replaceText(
      root,
      "price-label",
      product.priceType === "snapshot" ? "Checked local price" : "Demo product / price",
    );
    replaceText(root, "name", product.name);
    replaceText(root, "lookup-price", money(product.price));
    replaceText(root, "pack", product.pack);
    replaceText(root, "unit", category.unit);
    replaceText(root, "recommendation", recommendation);
    replaceText(root, "status", check.status);
    replaceText(root, "reasons", check.reasons.join(" ") || "Passes the current firm filters.");
    replaceText(root, "brand", product.brand || "Unknown");
    replaceText(root, "unit-price", unitPrice(product, category.unit));
    replaceText(
      root,
      "fragrance",
      product.fragrance === "no"
        ? "Fragrance-free attribute"
        : product.fragrance === "yes"
          ? "Fragranced"
          : "Unknown",
    );
    replaceText(root, "ingredients", product.ingredients.join(", ") || "Unknown / not supplied");
    replaceText(root, "packaging", product.eco || "unknown");
    replaceText(root, "source", product.source || "Local record");
    replaceText(root, "price-date", product.priceDate || "Date not supplied");
    replaceText(root, "price-type", product.priceType || "demo");
    replaceContent(root, "comparison", renderScanComparison(comparison));
    replaceContent(
      root,
      "edit-product",
      (state.customProducts || []).some((item) => item.id === product.id)
        ? renderTemplate("lookup-edit-product", (root) => {
            view(root, "edit-button").setAttribute("data-edit-product", product.id);
          })
        : "",
    );
    replaceContent(
      root,
      "alternatives",
      alternatives
        .map((item) =>
          renderTemplate("lookup-alternative", (root) => {
            view(root, "view-product").setAttribute("data-lookup", item.product.id);
            replaceText(root, "name", item.product.name);
            replaceText(root, "count", item.count);
            replaceText(root, "price", money(item.cost));
            replaceText(root, "coverage", formatNumber(item.coverage * 100));
            replaceText(root, "extra-amount", formatNumber(item.extra));
            replaceText(root, "unit", category.unit);
            replaceText(root, "price-source", item.isDemo ? "Demo price" : "Checked price");
          }),
        )
        .join("") || renderTemplate("lookup-no-alternatives"),
    );
  });
}

function renderScanComparison(comparison) {
  const { category, current, scanned } = comparison;
  function column(detail, label) {
    return renderTemplate("lookup-scan-option", (root) => {
      replaceText(root, "option-label", label);
      replaceText(root, "product-name", detail ? detail.product.name : "No purchase planned");
      replaceContent(
        root,
        "comparison",
        detail
          ? renderTemplate("lookup-metrics", (root) => {
              replaceText(root, "count", detail.count);
              replaceText(root, "total-price", money(detail.cost));
              replaceText(
                root,
                "unit-price",
                money(detail.unitPrice * (category.unit === "ml" || category.unit === "g" ? 100 : 1)),
              );
              replaceText(root, "price-quantity", category.unit === "ml" || category.unit === "g" ? "100 " : "");
              replaceText(root, "unit", category.unit);
              replaceText(root, "coverage", formatNumber(detail.coverage * 100));
              replaceText(root, "extra-amount", formatNumber(detail.extra));
              replaceText(root, "extra-unit", category.unit);
            })
          : "",
      );
    });
  }
  return renderTemplate("lookup-comparison", (root) => {
    replaceText(root, "date", comparison.date);
    replaceText(root, "priority", modeLabels[comparison.mode] || "Balanced");
    replaceText(root, "forecast-need", formatNumber(comparison.forecast.need));
    replaceText(root, "unit", category.unit);
    replaceText(root, "remaining-budget", money(comparison.remainingBudget));
    replaceContent(
      root,
      "current-product",
      column(current, comparison.taskSource === "mission" ? "Current shop list" : "Current suggestion"),
    );
    replaceContent(root, "scanned-product", column(scanned, "Scanned product"));
    replaceText(root, "replacement-reason", comparison.replacementReason);
    replaceContent(
      root,
      "compare-action",
      comparison.canPreviewReplacement
        ? renderTemplate("lookup-preview-product", (root) => {
            view(root, "preview-button").setAttribute("data-use-scan", comparison.product.id);
          })
        : renderTemplate("lookup-review-shop"),
    );
    replaceText(
      root,
      "price-note",
      scanned?.isDemo
        ? "This is simulated product and price data. Check a real label and price before relying on it."
        : "Prices are your dated local records, not live store prices.",
    );
  });
}

function renderManualProduct(state, lookupId) {
  return renderTemplate("lookup-add-product", (root) => {
    replaceContent(
      root,
      "product-form",
      state.categories.length
        ? renderTemplate("lookup-product-form", (root) => {
            setValue(root, "barcode", lookupId || "");

            replaceContent(
              root,
              "category-options",
              state.categories
                .map((category) => optionMarkup(category.id, category.name + " (" + category.unit + ")"))
                .join(""),
            );
          })
        : renderTemplate("lookup-no-essentials"),
    );
  });
}

// The tools share one set of forms wherever they are opened.
export function renderCaptureDialogs(state, lookupId) {
  return renderTemplate("lookup-capture-dialogs", (root) => {
    view(root, "barcode").setAttribute("value", lookupId || "");
    replaceContent(
      root,
      "lookup-result",
      lookupId ? renderLookupResult(lookupId, state) : renderTemplate("lookup-placeholder"),
    );
    replaceContent(root, "manual-product", renderManualProduct(state, lookupId));
    replaceContent(root, "receipt-panel", renderReceiptPanel(state));
  });
}

export function renderLookup(state) {
  const products = catalogue(state).filter((product) =>
    state.categories.some((category) => category.id === product.category),
  );
  const tools = renderTemplate("lookup-capture-tools");
  const productList = renderTemplate("lookup-catalogue", (root) => {
    replaceContent(root, "product-count", products.length);
    replaceContent(
      root,
      "catalogue-grid",
      products
        .map((product) => {
          const category = state.categories.find((item) => item.id === product.category);
          return renderTemplate("lookup-catalogue-card", (root) => {
            view(root, "view-product").setAttribute("data-lookup", product.id);
            replaceContent(root, "category-image", categoryImage(category));
            replaceText(root, "barcode", product.barcode);
            replaceText(root, "name", product.name);
            replaceText(root, "pack-size", formatNumber(product.pack));
            replaceText(root, "unit", category.unit);
            replaceText(root, "price", money(product.price));
          });
        })
        .join(""),
    );
    replaceContent(
      root,
      "empty-message",
      products.length ? "" : renderTemplate("lookup-empty-catalogue"),
    );
    replaceContent(root, "workspace-pager", workspacePager("catalogue", "Product catalogue pagination"));
  });
  return renderTemplate("lookup-workspace", (root) => {
    replaceContent(root, "capture-tools", tools);
    replaceContent(root, "product-list", productList);
  });
}

// 条码查询和商品选择
export function installProductLookup(app) {
  let controller = null;
  let generation = 0;
  let barcode = "";
  let draft = null;

  function stop() {
    generation++;
    controller?.abort();
    controller = null;
    draft = null;
  }

  function showLookup(id) {
    stop();
    barcode = id;
    const result = byId("lookupResult");
    if (!result) return;
    result.innerHTML = renderLookupResult(id, app.getState());
    const entry = byId("lookupForm")?.elements.namedItem("barcode");
    if (entry) entry.value = id;
    const form = byId("productForm");
    if (form) {
      form.reset();
      form.elements.namedItem("barcode").value = id;
    }
    const notice = byId("publicProductDraft");
    if (notice) notice.hidden = true;
    const match = catalogue(app.getState()).some(
      (product) => sameBarcode(product.barcode, id) || product.id === id,
    );
    if (byId("manualProduct")) byId("manualProduct").open = !match;
  }

  function fillPack() {
    const form = byId("productForm");
    if (!form || !draft) return;
    const category = app
      .getState()
      .categories.find((item) => item.id === form.elements.namedItem("category").value);
    const pack = form.elements.namedItem("pack");
    if (category && draft.pack && category.unit === draft.unit && !pack.value)
      pack.value = String(draft.pack);
    byId("publicProductDraft").textContent =
      `Public draft · ${draft.source} · ${draft.quantity || "Pack size not supplied"}. ${category && category.unit !== draft.unit ? "Units differ: enter the pack amount in your stock unit. " : ""}Check the label, complete ingredients and actual GBP price before saving.`;
  }

  async function query() {
    if (!app.canQuery()) return;
    stop();
    const ownGeneration = generation;
    const ownBarcode = barcode;
    controller = new AbortController();
    const ownController = controller;
    const dialog = byId("barcodeDialog");
    const status = byId("publicLookupStatus");
    const button = byId("lookupResult")?.querySelector("[data-query-public]");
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
      const form = byId("productForm");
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
      for (const [name, value] of Object.entries(values)) form.elements.namedItem(name).value = value;
      form.elements.namedItem("ingredientsKnown").checked = false;
      form.elements.namedItem("detailsConfirmed").checked = false;
      byId("manualProduct").open = true;
      byId("publicProductDraft").hidden = false;
      fillPack();
      status.textContent = "Draft found. Choose the essential and verify the label and price below.";
      app.markDirty();
      form.elements.namedItem("category").focus();
    } catch (cause) {
      if (generation !== ownGeneration || ownController.signal.aborted || !status.isConnected) return;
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
    const button = event.target.closest("[data-query-public], [data-use-scan], [data-edit-product]");
    if (!button || button.disabled) return;
    event.preventDefault();
    if (button.hasAttribute("data-query-public")) void query();
    else if (button.hasAttribute("data-edit-product")) {
      const product = app.getState().customProducts.find((item) => item.id === button.dataset.editProduct);
      const form = byId("productForm");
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
      for (const [name, value] of Object.entries(values)) form.elements.namedItem(name).value = value ?? "";
      form.elements.namedItem("ingredientsKnown").checked = product.ingredientsKnown ?? false;
      byId("manualProduct").open = true;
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
      const pack = byId("productForm").elements.namedItem("pack");
      if (draft) pack.value = "";
      fillPack();
    }
  });

  return { showLookup, stop };
}
