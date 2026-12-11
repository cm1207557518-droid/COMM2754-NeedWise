import { renderTemplate, setText } from "./dom.js?v=0.4.38";

export function escapeHtml(value) {
  const characters = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  };
  return String(value ?? "").replace(
    /[&<>"']/g,
    (character) => characters[character],
  );
}
export function formatNumber(value) {
  return Number.isFinite(value)
    ? Number(value.toFixed(1)).toLocaleString("en-GB")
    : "—";
}
export function categoryImage(category, className = "category-image") {
  const illustrated = [
    "toothpaste",
    "laundry",
    "shampoo",
    "soap",
    "paper",
    "bags",
  ];
  const image = illustrated.includes(category.id) ? category.id : "soap";
  return renderTemplate("ui-image", (root) => {
    const img = root.querySelector("img");
    img.className = className;
    img.setAttribute("src", `./images/${image}.svg`);
  });
}
export function pageHeading(label, title, description) {
  return renderTemplate("ui-heading", (root) => {
    setText(root, ".eyebrow", label);
    setText(root, "h1", title);
    setText(root, "p", description);
  });
}
export function metricCard(label, value, description) {
  return renderTemplate("ui-metric", (root) => {
    setText(root, ".label", label);
    setText(root, ".value", value);
    setText(root, "p", description);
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
