// 每个页面都有自己的 HTML。第一次打开时读取一次，切换页面时复用。
export async function loadTemplates() {
  const pages = [
    "shared",
    "assistant",
    "preferences",
    "inventory",
    "quick-entry",
    "shopping",
    "comparison",
    "calendar",
    "lookup",
    "capture",
    "about",
  ];
  const templates = await Promise.all(
    pages.map(async (page) => {
      const response = await fetch("./html/" + page + ".html");
      if (!response.ok) throw new Error("Missing page template: " + page);
      return response.text();
    }),
  );
  document.body.insertAdjacentHTML("beforeend", templates.join("\n"));
}

// Templates contain structure only. Each view fills its own named elements.
export function renderTemplate(id, fill = () => {}) {
  const source = document.getElementById(id);
  if (!(source instanceof document.defaultView.HTMLTemplateElement)) {
    throw new Error(`Missing HTML template: ${id}`);
  }
  const fragment = source.content.cloneNode(true);
  fill(fragment);
  const container = document.createElement("div");
  container.append(fragment);
  // These markers are local selectors, not part of the displayed page.
  container
    .querySelectorAll("[data-view]")
    .forEach((element) => element.removeAttribute("data-view"));
  // Browsers quote attributes but do not encode angle brackets in values.
  // Keep the existing escaped-output contract when views are serialized.
  return container.innerHTML.replace(
    /(\s[\w:-]+=")([^"]*)(")/g,
    (_, start, value, end) => start + value.replace(/</g, "&lt;").replace(/>/g, "&gt;") + end,
  );
}

export function setText(root, selector, value) {
  root.querySelector(selector).textContent = String(value ?? "");
}

// Only pass markup produced by another view, never raw user or provider text.
export function setContent(root, selector, markup) {
  root.querySelector(selector).innerHTML = markup;
}

// A nested template is an insertion point for a list or another view.
export function replaceContent(root, selector, markup) {
  const slot = root.querySelector(selector);
  slot.innerHTML = String(markup ?? "");
  slot.replaceWith(slot.content);
}

export function replaceText(root, selector, value) {
  root.querySelector(selector).replaceWith(document.createTextNode(String(value ?? "")));
}

export function setAttributes(root, selector, attributes) {
  const element = root.querySelector(selector);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
}

export function setValue(root, name, value) {
  const control = root.querySelector(`[name="${name}"]`);
  if (control.tagName === "SELECT") {
    for (const option of control.options)
      option.toggleAttribute("selected", option.value === String(value));
  } else if (control.tagName === "TEXTAREA") {
    control.textContent = String(value ?? "");
  } else {
    // Values must survive serialization and the existing full-page refresh.
    control.setAttribute("value", String(value ?? ""));
  }
}
