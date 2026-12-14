import { listRoom } from "./viewport.js";

export function installInventory(app) {
  let page = 1;
  let pageSize = 4;
  let previousIds = [];

  function visiblePageSize(panel, rows) {
    panel.style.removeProperty("--inventory-row-height");
    const width = panel.clientWidth || window.innerWidth;
    // 找到当前页最高的一行，再看剩下的空间能放几行。
    let rowHeight = 0;
    for (const row of rows) {
      if (!row.hidden) {
        rowHeight = Math.max(rowHeight, row.getBoundingClientRect().height);
      }
    }
    if (!panel.clientWidth || !rowHeight) {
      if (width <= 650) return window.innerHeight < 800 ? 2 : 3;
      return window.innerHeight < 700 ? 3 : 4;
    }
    const room = listRoom(
      panel.querySelector("tbody"),
      panel.querySelector(".inventory-pagination"),
    );
    return Math.max(1, Math.min(rows.length, Math.floor(room / rowHeight)));
  }

  function render(trackChanges = true, focus = false) {
    const panel = document.querySelector(".inventory-panel");
    if (!panel || panel.closest("[hidden]")) return;
    const rows = [...panel.querySelectorAll("[data-stock-row]")];
    const ids = rows.map((row) => row.dataset.stockRow);
    const nextSize = visiblePageSize(panel, rows);
    if (nextSize !== pageSize) {
      const focused = rows.findIndex((row) => row.contains(document.activeElement));
      const anchor = focused === -1 ? (page - 1) * pageSize : focused;
      page = Math.floor(anchor / nextSize) + 1;
      pageSize = nextSize;
    }
    if (trackChanges && previousIds.length) {
      const known = new Set(previousIds);
      const added = ids.findIndex((id) => !known.has(id));
      if (added !== -1) page = Math.floor(added / pageSize) + 1;
    }
    const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
    page = Math.max(1, Math.min(page, pageCount));
    const first = (page - 1) * pageSize;
    const last = Math.min(first + pageSize, rows.length);
    rows.forEach((row, index) => {
      row.hidden = index < first || index >= last;
      row.classList.toggle("inventory-page-end", index === last - 1);
    });
    if (panel.clientWidth > 650 && last > first) {
      let natural = 0;
      for (const row of rows.slice(first, last)) {
        natural = Math.max(natural, row.getBoundingClientRect().height);
      }
      if (natural) {
        const room = listRoom(
          panel.querySelector("tbody"),
          panel.querySelector(".inventory-pagination"),
        );
        const height = Math.max(natural, Math.floor(room / (last - first)));
        panel.style.setProperty("--inventory-row-height", `${Math.min(104, height)}px`);
      }
    }
    const pager = panel.querySelector(".inventory-pagination");
    pager.hidden = pageCount === 1;
    panel.querySelector("#stockPageRange").textContent = rows.length
      ? `${first + 1}\u2013${last} of ${rows.length}`
      : "";
    const status = panel.querySelector("#stockPageStatus");
    status.textContent = `Page ${page} of ${pageCount}`;
    for (const button of pager.querySelectorAll("[data-stock-page]")) {
      const unavailable = Number(button.dataset.stockPage) < 0 ? page === 1 : page === pageCount;
      button.toggleAttribute("data-unavailable", unavailable);
      button.disabled = unavailable;
    }
    previousIds = ids;
    if (focus) {
      // A boundary button may become disabled after paging.
      const target = pager.hidden
        ? panel.querySelector("[data-stock-row]:not([hidden]) button")
        : status;
      target?.focus({ preventScroll: true });
    }
  }

  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest("[data-stock-page]");
    if (!button || button.disabled || !app.canNavigate()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    page += Number(button.dataset.stockPage);
    render(false, true);
  });

  window.addEventListener("resize", () => {
    if (!app.canNavigate() || document.querySelector("dialog[open]")) return;
    render(false);
  });

  return { render };
}
