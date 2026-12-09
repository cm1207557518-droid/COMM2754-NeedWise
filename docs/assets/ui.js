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
  return /* HTML */ `<img
    class="${className}"
    src="./images/${image}.svg"
    alt=""
    width="112"
    height="112"
  />`;
}
export function pageHeading(label, title, description) {
  return /* HTML */ `<section class="hero page-heading">
    <div class="eyebrow">${label}</div>
    <h1>${title}</h1>
    <p class="muted">${description}</p>
  </section>`;
}
export function metricCard(label, value, description) {
  return /* HTML */ `<section class="card metric-card">
    <div class="label">${label}</div>
    <div class="value">${value}</div>
    <p class="muted">${description}</p>
  </section>`;
}
export const modeLabels = {
  "lowest-cost": "Lowest cost",
  "preference-first": "Preference first",
  "minimal-waste": "Minimal waste",
  balanced: "Custom weights",
};
export function modeOptions(mode = "lowest-cost") {
  return Object.entries(modeLabels)
    .map(
      ([value, label]) =>
        `<option value="${value}" ${mode === value ? "selected" : ""}>${label}</option>`,
    )
    .join("");
}
export function field(label, name, value = "", attributes = "") {
  return /* HTML */ `<label
    >${label}<input name="${name}" value="${escapeHtml(value)}" ${attributes}
  /></label>`;
}
