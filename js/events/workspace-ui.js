import { listRoom } from "./viewport.js";

export function installWorkspace(app) {
  const tabs = new Map();
  const pages = new Map();
  const openers = new WeakMap();
  const get = (id) => document.getElementById(id);
  const available = () => app.canNavigate?.() !== false;

  function select(workspace, selected, focus = false) {
    if (!workspace?.querySelector(`[data-workspace-panel="${selected}"]`)) return;
    tabs.set(workspace.dataset.workspace, selected);
    for (const button of workspace.querySelectorAll("[data-workspace-tab]")) {
      const active = button.dataset.workspaceTab === selected;
      button.setAttribute("aria-selected", String(active));
      button.tabIndex = active ? 0 : -1;
      get(button.getAttribute("aria-controls")).hidden = !active;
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
        ? get(labelledBy.split(" ")[0])?.textContent || summary.textContent.trim()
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
    get("workspaceMenu")?.setAttribute("aria-expanded", String(mobile && open));
    const sidebar = get("workspaceSidebar");
    if (sidebar) {
      if (mobile && open) {
        sidebar.setAttribute("role", "dialog");
        sidebar.setAttribute("aria-modal", "true");
      } else {
        sidebar.removeAttribute("role");
        sidebar.removeAttribute("aria-modal");
      }
    }
    if (get("main")) get("main").inert = mobile && open;
    if (focus && mobile)
      (open
        ? sidebar?.querySelector("[aria-current=page]") || sidebar?.querySelector("button")
        : get("workspaceMenu")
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
      if (prior)
        pages.set(id, { ...prior, page: prior.page + Number(button.dataset.workspacePage) });
      document.activeElement?.blur();
      paginate(id);
    } else if (button.hasAttribute("data-page") || button.hasAttribute("data-go"))
      menu(false, false);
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
    if (
      document.body.classList.contains("mobile-nav-open") &&
      event.target === get("workspaceBackdrop")
    )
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
        const buttons = [...get("workspaceSidebar").querySelectorAll("a,button:not(:disabled)")];
        const boundary = event.shiftKey ? buttons[0] : buttons.at(-1);
        if (document.activeElement === boundary) {
          event.preventDefault();
          (event.shiftKey ? buttons.at(-1) : buttons[0])?.focus();
        }
      }
    }
    const tab = event.target.closest("[data-workspace-tab]");
    if (!tab || !available() || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key))
      return;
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
      if (
        event.target?.tagName === "DIALOG" &&
        available() &&
        !document.querySelector("dialog[open]")
      ) {
        paginate();
        app.onLayout?.();
      }
    },
    true,
  );
  return { render, reveal, paginate, details, menu };
}
