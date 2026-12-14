import { renderTemplate } from "./dom.js";
import { money } from "../engine.js";

export function escapeHtml(value) {
  const characters = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  };
  return String(value ?? "").replace(/[&<>"']/g, (character) => characters[character]);
}

export function formatNumber(value) {
  return Number.isFinite(value) ? Number(value.toFixed(1)).toLocaleString("en-GB") : "—";
}

/** Show a useful comparison quantity instead of rounding a fraction of a penny to zero. */
export function unitPrice(product, unit) {
  const amount = unit === "ml" || unit === "g" ? 100 : 1;
  const label = amount === 100 ? `100 ${unit}` : ({ rolls: "roll", bags: "bag" }[unit] ?? unit);
  const pence = (product.price * amount) / product.pack;
  if (!Number.isFinite(pence) || pence <= 0) return "Not available";
  return `${pence < 0.5 ? "less than £0.01" : money(pence)} per ${label}`;
}

export function categoryImage(category, className = "category-image") {
  const illustrated = ["toothpaste", "laundry", "shampoo", "soap", "paper", "bags"];
  const image = illustrated.includes(category.id) ? category.id : "soap";
  return renderTemplate("ui-image", (root) => {
    const img = root.querySelector("img");
    img.className = className;
    img.setAttribute("src", `./images/${image}.svg`);
  });
}
export const modeLabels = {
  "lowest-cost": "Lowest cost",
  "preference-first": "Preference first",
  "minimal-waste": "Minimal waste",
  balanced: "Balanced",
};
export function modeOptions(mode = "lowest-cost") {
  return Object.entries(modeLabels)
    .map(([value, label]) =>
      renderTemplate("ui-option", (root) => {
        const option = root.querySelector("option");
        option.value = value;
        option.textContent = label;
        option.toggleAttribute("selected", mode === value);
      }),
    )
    .join("");
}

export function field(label, name, value = "", attributes = {}) {
  return renderTemplate("ui-field", (root) => {
    const input = root.querySelector("input");
    input.name = name;
    input.setAttribute("value", String(value ?? ""));
    for (const [attribute, content] of Object.entries(attributes))
      input.setAttribute(attribute, content);
    input.before(document.createTextNode(label));
  });
}
