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

export function sameBarcode(left, right) {
  const normalise = (value) =>
    /^\d{12,13}$/.test(value) ? value.padStart(13, "0") : value.trim().toUpperCase();
  return normalise(left) === normalise(right);
}

export function isValidGTIN(barcode) {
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
  const multiple = quantity.match(
    new RegExp(`^(\\d+)\\s*(?:x|\\u00d7)\\s*${amount}\\s*${unit}$`, "i"),
  );
  const reversed = quantity.match(
    new RegExp(`^${amount}\\s*${unit}\\s*(?:x|\\u00d7)\\s*(\\d+)$`, "i"),
  );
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

export function parsePublicProduct(payload, barcode, provider) {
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
    rejectStop(
      failure("TIMEOUT", "Product lookup timed out. Try again or enter the details manually."),
    );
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
      if (!/^application\/(?:[a-z\d!#$&^_.+-]+\+)?json(?:\s*;|$)/i.test(type))
        throw invalidResponse();
      const length = response.headers.get("content-length");
      if (length && (!/^\d+$/.test(length) || Number(length) > MAX_RESPONSE_SIZE))
        throw invalidResponse();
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
      throw failure(
        "TIMEOUT",
        "Product lookup timed out. Try again or enter the details manually.",
      );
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

export async function lookupPublicProduct(barcode, { signal, fetchImpl = fetch } = {}) {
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
