export function installInventory(app) {
  let page = 1;
  let pageSize = 4;
  let previousIds = [];

  function visiblePageSize(panel, rows) {
    const width = panel.clientWidth || window.innerWidth;
    const maximum = width <= 650
      ? window.innerHeight < 800 ? 2 : 3
      : window.innerHeight < 700 ? 3 : 4;
    const rowHeight = rows.reduce((height, row) => Math.max(
      height, row.hidden ? 0 : row.getBoundingClientRect().height,
    ), 0);
    if (!panel.clientWidth || !rowHeight) return maximum;
    const headerHeight = panel.querySelector("thead").getBoundingClientRect().height;
    const footerHeight = Math.max(
      panel.querySelector(".inventory-pagination").getBoundingClientRect().height,
      width <= 650 ? 80 : 58,
    );
    const history = document.querySelector(".inventory-history");
    const historyHeight = history && !history.closest("[hidden]") ? 48 : 0;
    const available = window.innerHeight - panel.getBoundingClientRect().top
      - headerHeight - footerHeight - historyHeight - 32;
    return Math.max(1, Math.min(maximum, Math.floor(available / rowHeight)));
  }

  function render(trackChanges = true, focus = false) {
    const panel = document.querySelector(".inventory-panel");
    if (!panel) return;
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
    const pager = panel.querySelector(".inventory-pagination");
    pager.hidden = pageCount === 1;
    panel.querySelector("#stockPageRange").textContent =
      rows.length ? `${first + 1}\u2013${last} of ${rows.length}` : "";
    const status = panel.querySelector("#stockPageStatus");
    status.textContent = `Page ${page} of ${pageCount}`;
    for (const button of pager.querySelectorAll("[data-stock-page]")) {
      const unavailable = Number(button.dataset.stockPage) < 0
        ? page === 1
        : page === pageCount;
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
