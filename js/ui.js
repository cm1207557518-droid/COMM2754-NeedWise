import { money } from "./engine.js";

export function byId(id) {
  return document.getElementById(id);
}

// 每个页面都有自己的 HTML。第一次打开时读取一次，切换页面时复用。
export async function loadTemplates() {
  const pages = ["shared", "assistant", "preferences", "inventory", "shopping", "calendar", "products"];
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
  const source = byId(id);
  if (!(source instanceof document.defaultView.HTMLTemplateElement)) {
    throw new Error(`Missing HTML template: ${id}`);
  }
  const fragment = source.content.cloneNode(true);
  fill(fragment);
  const container = document.createElement("div");
  container.append(fragment);
  // These markers are local selectors, not part of the displayed page.
  container.querySelectorAll("[data-view]").forEach((element) => element.removeAttribute("data-view"));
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

export function view(root, name) {
  return root.querySelector('[data-view="' + name + '"]');
}

// A nested template is an insertion point for a list or another view.
export function replaceContent(root, name, markup) {
  const slot = view(root, name);
  slot.innerHTML = String(markup ?? "");
  slot.replaceWith(slot.content);
}

export function replaceText(root, name, value) {
  view(root, name).replaceWith(document.createTextNode(String(value ?? "")));
}

export function setAttributes(element, attributes) {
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
export function optionMarkup(value, label, selected = false) {
  return renderTemplate("ui-option", (root) => {
    const option = root.querySelector("option");
    option.value = value;
    option.textContent = label;
    option.toggleAttribute("selected", selected);
  });
}

export function modeOptions(mode = "lowest-cost") {
  return Object.entries(modeLabels)
    .map(([value, label]) => optionMarkup(value, label, mode === value))
    .join("");
}

export function field(label, name, value = "", attributes = {}) {
  return renderTemplate("ui-field", (root) => {
    const input = root.querySelector("input");
    input.name = name;
    input.setAttribute("value", String(value ?? ""));
    setAttributes(input, attributes);
    input.before(document.createTextNode(label));
  });
}

export function formText(data, field) {
  return String(data.get(field) ?? "").trim();
}

// 标签页和翻页按钮
export function workspaceTabs(id, tabs, selected = tabs[0]?.id) {
  const buttons = tabs
    .map((tab) =>
      renderTemplate("workspace-tab", (root) => {
        const button = root.querySelector("button");
        button.id = `${id}-tab-${tab.id}`;
        button.dataset.workspaceTab = tab.id;
        button.setAttribute("aria-controls", `${id}-panel-${tab.id}`);
        button.setAttribute("aria-selected", tab.id === selected);
        button.tabIndex = tab.id === selected ? 0 : -1;
        button.textContent = tab.label;
      }),
    )
    .join("");
  const panels = tabs
    .map((tab) =>
      renderTemplate("workspace-panel", (root) => {
        const panel = root.querySelector("section");
        panel.id = `${id}-panel-${tab.id}`;
        panel.dataset.workspacePanel = tab.id;
        panel.setAttribute("aria-labelledby", `${id}-tab-${tab.id}`);
        panel.hidden = tab.id !== selected;
        panel.innerHTML = tab.content;
      }),
    )
    .join("");
  return renderTemplate("workspace-tabs", (root) => {
    const workspace = root.querySelector("section");
    workspace.dataset.workspace = id;
    setContent(root, ".workspace-tablist", buttons);
    workspace.insertAdjacentHTML("beforeend", panels);
  });
}

export function workspacePager(id, label = "Content pagination") {
  return renderTemplate("workspace-pager", (root) => {
    const nav = root.querySelector("nav");
    nav.dataset.workspacePager = id;
    nav.setAttribute("aria-label", label);
  });
}

// 根据可用高度调整分页
function contentBottom() {
  const viewport = window.visualViewport;
  const bottom = viewport
    ? (viewport.offsetTop || 0) + (viewport.height || window.innerHeight)
    : window.innerHeight;
  return Math.min(bottom, byId("content")?.getBoundingClientRect().bottom || bottom);
}

export function listRoom(list, pager) {
  let reserved = 0;
  for (let node = list; node?.parentElement && node.id !== "content"; node = node.parentElement) {
    const parent = node.parentElement;
    const style = window.getComputedStyle(parent);
    const gap = Number.parseFloat(style.rowGap) || 0;
    reserved += Number.parseFloat(style.paddingBottom) || 0;
    for (let sibling = node.nextElementSibling; sibling; sibling = sibling.nextElementSibling) {
      if (sibling !== pager && sibling.closest("[hidden]")) continue;
      const siblingStyle = window.getComputedStyle(sibling);
      const padding =
        (Number.parseFloat(siblingStyle.paddingTop) || 0) +
        (Number.parseFloat(siblingStyle.paddingBottom) || 0);
      const controlHeight = Number.parseFloat(style.getPropertyValue("--workspace-control-height")) || 44;
      const height =
        sibling === pager
          ? Math.max(sibling.getBoundingClientRect().height, controlHeight + padding)
          : sibling.getBoundingClientRect().height;
      if (!height) continue;
      const tail = sibling === pager || siblingStyle.getPropertyValue("--workspace-tail").trim() === "1";
      const margin = tail
        ? 0
        : (Number.parseFloat(siblingStyle.marginTop) || 0) +
          (Number.parseFloat(siblingStyle.marginBottom) || 0);
      reserved += height + gap + margin;
    }
  }
  return Math.max(0, contentBottom() - list.getBoundingClientRect().top - reserved);
}

// 切换标签页和移动端菜单
export function installWorkspace(app) {
  const tabs = new Map();
  const pages = new Map();
  const openers = new WeakMap();
  const available = () => app.canNavigate?.() !== false;

  function select(workspace, selected, focus = false) {
    if (!workspace?.querySelector(`[data-workspace-panel="${selected}"]`)) return;
    tabs.set(workspace.dataset.workspace, selected);
    for (const button of workspace.querySelectorAll("[data-workspace-tab]")) {
      const active = button.dataset.workspaceTab === selected;
      button.setAttribute("aria-selected", String(active));
      button.tabIndex = active ? 0 : -1;
      byId(button.getAttribute("aria-controls")).hidden = !active;
      if (active && focus) button.focus({ preventScroll: true });
    }
    paginate();
    app.onLayout?.();
  }

  function pageSize(list, items) {
    const mobile = window.innerWidth <= 650;
    const fallback = Number(mobile ? list.dataset.mobileSize : list.dataset.pageSize) || 4;
    const visible = items.filter((item) => !item.hidden);
    const height = Math.max(0, ...visible.map((item) => item.getBoundingClientRect().height));
    if (!height || !list.getBoundingClientRect().width) return fallback;
    const columns = Math.max(
      1,
      Math.round(
        list.getBoundingClientRect().width /
          (visible[0]?.getBoundingClientRect().width || list.getBoundingClientRect().width),
      ),
    );
    const pager = document.querySelector(`[data-workspace-pager="${list.dataset.pagedList}"]`);
    const gap = Number.parseFloat(window.getComputedStyle(list).rowGap) || 0;
    const room = listRoom(list, pager);
    return Math.max(1, Math.min(items.length, Math.floor((room + gap) / (height + gap)) * columns));
  }

  function paginate(focusList = null) {
    for (const list of document.querySelectorAll("[data-paged-list]")) {
      if (list.closest("[hidden]")) continue;
      const id = list.dataset.pagedList;
      const pager = document.querySelector(`[data-workspace-pager="${id}"]`);
      if (!pager) continue;
      const items = [...list.children].filter((item) => item.hasAttribute("data-page-item"));
      const prior = pages.get(id) || { page: 1, size: 0 };
      const size = pageSize(list, items);
      const focused = items.findIndex((item) => item.contains(document.activeElement));
      const anchor = focused >= 0 ? focused : (prior.page - 1) * (prior.size || size);
      const count = Math.max(1, Math.ceil(items.length / size));
      const page = Math.min(count, Math.floor(anchor / size) + 1);
      items.forEach((item, index) => {
        item.hidden = index < (page - 1) * size || index >= page * size;
      });
      pages.set(id, { page, size });
      pager.hidden = count === 1;
      const status = pager.querySelector("[data-workspace-page-status]");
      status.textContent = `Page ${page} of ${count}`;
      for (const button of pager.querySelectorAll("[data-workspace-page]")) {
        const disabled = Number(button.dataset.workspacePage) < 0 ? page === 1 : page === count;
        button.disabled = disabled;
        button.toggleAttribute("data-unavailable", disabled);
      }
      if (focusList === id) status.focus({ preventScroll: true });
    }
  }

  function reveal(element) {
    if (!element) return;
    const panel = element.closest("[data-workspace-panel]");
    if (panel) select(panel.closest("[data-workspace]"), panel.dataset.workspacePanel);
    const item = element.closest("[data-page-item]");
    const list = item?.parentElement;
    if (list?.dataset.pagedList) {
      const items = [...list.children].filter((child) => child.hasAttribute("data-page-item"));
      const size = pages.get(list.dataset.pagedList)?.size || pageSize(list, items);
      pages.set(list.dataset.pagedList, { page: Math.floor(items.indexOf(item) / size) + 1, size });
      paginate();
    }
  }

  function details() {
    for (const detail of document.querySelectorAll("details[data-workspace-detail]")) {
      const summary = detail.querySelector("summary");
      if (!summary) continue;
      const wrapper = document.createElement("div");
      wrapper.className = `${detail.className} workspace-detail`;
      wrapper.id = detail.id;
      const button = document.createElement("button");
      button.className = "text-button workspace-detail-open";
      button.type = "button";
      const labelledBy = summary.getAttribute("aria-labelledby");
      const label = labelledBy
        ? byId(labelledBy.split(" ")[0])?.textContent || summary.textContent.trim()
        : summary.textContent.trim();
      button.append(...summary.childNodes);
      if (labelledBy) button.setAttribute("aria-labelledby", labelledBy);
      button.setAttribute("aria-haspopup", "dialog");
      const dialog = document.createElement("dialog");
      dialog.className = "workspace-detail-dialog";
      dialog.setAttribute("aria-label", label);
      const header = document.createElement("div");
      header.className = "dialog-header";
      const title = document.createElement("h2");
      title.textContent = label;
      const close = document.createElement("button");
      close.type = "button";
      close.className = "dialog-close";
      close.dataset.workspaceClose = "";
      close.textContent = "×";
      close.setAttribute("aria-label", "Close details");
      header.append(title, close);
      dialog.append(header);
      for (const node of [...detail.childNodes]) if (node !== summary) dialog.append(node);
      button.addEventListener("click", () => {
        if (!available()) return;
        openers.set(dialog, button);
        dialog.showModal();
      });
      dialog.addEventListener("close", () => {
        const opener = openers.get(dialog);
        if (opener?.isConnected) {
          reveal(opener);
          opener.focus({ preventScroll: true });
        }
      });
      wrapper.append(button, dialog);
      detail.replaceWith(wrapper);
    }
  }

  function menu(open, focus = true) {
    const mobile = window.innerWidth <= 850;
    document.body.classList.toggle("mobile-nav-open", mobile && open);
    byId("workspaceMenu")?.setAttribute("aria-expanded", String(mobile && open));
    const sidebar = byId("workspaceSidebar");
    if (sidebar) {
      if (mobile && open) {
        sidebar.setAttribute("role", "dialog");
        sidebar.setAttribute("aria-modal", "true");
      } else {
        sidebar.removeAttribute("role");
        sidebar.removeAttribute("aria-modal");
      }
    }
    if (byId("main")) byId("main").inert = mobile && open;
    if (focus && mobile)
      (open
        ? sidebar?.querySelector("[aria-current=page]") || sidebar?.querySelector("button")
        : byId("workspaceMenu")
      )?.focus({ preventScroll: true });
  }

  function render() {
    document.body.dataset.workspacePage = app.getPage?.() || "";
    for (const workspace of document.querySelectorAll("[data-workspace]")) {
      select(
        workspace,
        tabs.get(workspace.dataset.workspace) ||
          workspace.querySelector('[aria-selected="true"]')?.dataset.workspaceTab,
      );
    }
    details();
    paginate();
    menu(false, false);
  }

  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest("button");
    if (!button || button.disabled || !available()) return;
    if (button.id === "workspaceMenu") menu(!document.body.classList.contains("mobile-nav-open"));
    else if (button.hasAttribute("data-workspace-menu-close")) menu(false);
    else if (button.hasAttribute("data-workspace-close")) button.closest("dialog")?.close();
    else if (button.hasAttribute("data-workspace-tab"))
      select(button.closest("[data-workspace]"), button.dataset.workspaceTab);
    else if (button.hasAttribute("data-manual-start"))
      select(document.querySelector('[data-workspace="home"]'), "manual");
    else if (button.hasAttribute("data-workspace-page")) {
      const id = button.closest("[data-workspace-pager]").dataset.workspacePager;
      const prior = pages.get(id);
      if (prior) pages.set(id, { ...prior, page: prior.page + Number(button.dataset.workspacePage) });
      document.activeElement?.blur();
      paginate(id);
    } else if (button.hasAttribute("data-page") || button.hasAttribute("data-go")) menu(false, false);
    else return;
    if (
      !button.hasAttribute("data-go") &&
      !button.hasAttribute("data-page") &&
      !button.hasAttribute("data-manual-start")
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  });
  document.addEventListener("click", (event) => {
    if (document.body.classList.contains("mobile-nav-open") && event.target === byId("workspaceBackdrop"))
      menu(false);
  });
  document.addEventListener("keydown", (event) => {
    if (!(event.target instanceof Element)) return;
    if (document.body.classList.contains("mobile-nav-open")) {
      if (event.key === "Escape") {
        event.preventDefault();
        menu(false);
      }
      if (event.key === "Tab") {
        const buttons = [...byId("workspaceSidebar").querySelectorAll("a,button:not(:disabled)")];
        const boundary = event.shiftKey ? buttons[0] : buttons.at(-1);
        if (document.activeElement === boundary) {
          event.preventDefault();
          (event.shiftKey ? buttons.at(-1) : buttons[0])?.focus();
        }
      }
    }
    const tab = event.target.closest("[data-workspace-tab]");
    if (!tab || !available() || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const workspace = tab.closest("[data-workspace]");
    const choices = [...workspace.querySelectorAll("[data-workspace-tab]")];
    const index =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? choices.length - 1
          : (choices.indexOf(tab) + (event.key === "ArrowRight" ? 1 : -1) + choices.length) %
            choices.length;
    event.preventDefault();
    select(workspace, choices[index].dataset.workspaceTab, true);
  });
  document.addEventListener(
    "invalid",
    (event) => {
      reveal(event.target);
      event.target.focus?.({ preventScroll: true });
    },
    true,
  );
  window.addEventListener("resize", () => {
    if (document.querySelector("dialog[open]")) return;
    paginate();
    app.onLayout?.();
    if (window.innerWidth > 850) menu(false, false);
  });
  window.visualViewport?.addEventListener("resize", () => paginate());
  document.addEventListener(
    "close",
    (event) => {
      if (event.target?.tagName === "DIALOG" && available() && !document.querySelector("dialog[open]")) {
        paginate();
        app.onLayout?.();
      }
    },
    true,
  );
  return { render, reveal, paginate, details, menu };
}

export function installAbout(app) {
  const button = byId("aboutNeedWise");
  document.body.insertAdjacentHTML("beforeend", renderTemplate("about-dialog"));
  const dialog = byId("aboutDialog");

  button.addEventListener("click", () => {
    if (!app.canOpen() || document.querySelector("dialog[open]")) return;
    // The native modal owns focus, not the mobile navigation underneath it.
    app.menu(false, false);
    dialog.showModal();
  });

  dialog.querySelector("[data-about-close]").addEventListener("click", () => {
    dialog.close();
  });

  dialog.addEventListener("close", () => {
    // Reopen the menu on small screens so the original button is visible.
    app.menu(window.innerWidth <= 850, false);
    button.focus({ preventScroll: true });
  });
}
