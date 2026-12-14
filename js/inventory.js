import { seedCategories, products as seedProducts } from "./storage.js";
import { addDays, isISODate, todayISO, validNumber, predict, money } from "./engine.js";
import { recordStock } from "./household.js";
import {
  formText,
  renderTemplate,
  replaceContent,
  replaceText,
  setAttributes,
  setValue,
  categoryImage,
  field,
  formatNumber,
  optionMarkup,
  view,
  setContent,
  setText,
  workspaceTabs,
  workspacePager,
  listRoom,
} from "./ui.js";

// 设置初始库存和登记余量
const remainingLevels = [
  { value: 1, label: "Full" },
  { value: 0.5, label: "About half" },
  { value: 0.25, label: "About a quarter" },
  { value: 0.1, label: "Running low" },
  { value: 0, label: "Empty" },
];

function requirePack(value) {
  if (!validNumber(value, 0.01, 100000)) {
    throw new Error("Choose a pack amount between 0.01 and 100,000 in the essential’s unit.");
  }
}

function remainingAmount(pack, remaining) {
  requirePack(pack);
  if (!remainingLevels.some((level) => level.value === remaining)) {
    throw new Error("Choose full, half, a quarter, running low or empty.");
  }
  return Number((pack * remaining).toFixed(6));
}

// Existing essentials win over the templates, including a user's own units.
export function setupChoices(state) {
  const choices = new Map(seedCategories.map((category) => [category.id, structuredClone(category)]));
  for (const category of state.categories) choices.set(category.id, structuredClone(category));
  const products = [
    ...new Map(
      [...seedProducts, ...(state.customProducts || [])].map((product) => [product.id, product]),
    ).values(),
  ];
  return [...choices.values()].map((category) => {
    const packs = products
      .filter((product) => product.category === category.id)
      .map((product) => product.pack)
      .filter((pack) => Number.isFinite(pack) && pack > 0);
    const packSize = category.packSize || (packs.length ? Math.min(...packs) : category.stock || 1);
    return { ...category, packSize };
  });
}

// These helpers build an editable next state. app.js is responsible for the
// review/confirmation and the revision-checked save.
export function setupHousehold(state, input) {
  if (!validNumber(input.householdSize, 1, 20, true))
    throw new Error("Choose a household size from 1 to 20.");
  if (!validNumber(input.budget, 0, 20000, true))
    throw new Error("Choose a planning budget between £0 and £200.");
  const monthlyBudget = input.monthlyBudget ?? input.budget;
  if (!validNumber(monthlyBudget, 0, 20000, true))
    throw new Error("Choose a monthly budget between £0 and £200.");
  if (
    !isISODate(input.nextShoppingDate) ||
    input.nextShoppingDate < todayISO() ||
    input.nextShoppingDate > addDays(todayISO(), 90)
  ) {
    throw new Error("Choose your next shopping date within the next 90 days.");
  }
  if (!Array.isArray(input.items) || !input.items.length || input.items.length > 30) {
    throw new Error("Choose at least one essential. Start with three to five if you prefer.");
  }
  const selectedIds = new Set(input.items.map((item) => item.id));
  if (selectedIds.size !== input.items.length) throw new Error("Each essential can appear only once.");
  const choices = setupChoices(state);
  const next = structuredClone(state);
  const oldHouseholdSize = next.prefs.householdSize || 1;
  next.prefs = {
    ...next.prefs,
    householdSize: input.householdSize,
    budget: input.budget,
    monthlyBudget,
    nextShoppingDate: input.nextShoppingDate,
  };
  for (const category of next.categories) {
    if (!category.observations?.length && !category.history.length)
      category.daily *= input.householdSize / oldHouseholdSize;
  }
  for (const item of input.items) {
    const template = choices.find((choice) => choice.id === item.id);
    if (!template) throw new Error("One selected essential is no longer available. Reopen setup.");
    let category = next.categories.find((category) => category.id === item.id);
    const isNew = !category;
    const keepStock = item.remaining === "keep";
    requirePack(item.packSize);
    if (keepStock && isNew) throw new Error("Choose a remaining amount for a new essential.");
    const amount = keepStock ? category.stock : remainingAmount(item.packSize, item.remaining);
    if (!category) {
      category = {
        ...structuredClone(template),
        stock: 0,
        history: [],
        observations: [],
        daily: template.daily * input.householdSize,
      };
      next.categories.push(category);
    }
    if (item.daily !== undefined) {
      if (!validNumber(item.daily, 0, 1000)) throw new Error("Daily usage must be between 0 and 1,000.");
      category.daily = item.daily;
    }
    if (!validNumber(category.daily, 0, 1000))
      throw new Error(
        "This household estimate exceeds the daily usage limit. Enter a smaller daily estimate in details.",
      );
    if (item.priority !== undefined) {
      if (!validNumber(item.priority, 1, 3, true)) throw new Error("Choose a priority from 1 to 3.");
      category.priority = item.priority;
    }
    category.packSize = item.packSize;
    if (!keepStock) {
      category.stockMethod = "estimated";
      recordStock(next, {
        categoryId: category.id,
        kind: isNew ? "create" : "correction",
        quantity: amount,
        date: todayISO(),
        stockMethod: "estimated",
        note: `Setup estimate: ${category.name}, ${Math.round(item.remaining * 100)}% of ${item.packSize} ${category.unit}`,
      });
    }
  }
  if (input.replace === true) {
    for (const category of [...next.categories]) {
      if (!selectedIds.has(category.id)) {
        recordStock(next, {
          categoryId: category.id,
          kind: "delete",
          quantity: category.stock,
          note: `Removed during reviewed cupboard setup: ${category.name}`,
        });
      }
    }
  }
  next.setupCompleted = true;
  return next;
}

export function quickStockChange(state, input) {
  const next = structuredClone(state);
  const category = next.categories.find((category) => category.id === input.categoryId);
  if (!category) throw new Error("This essential was removed. Reopen your cupboard.");
  if (!["bought", "low", "recount"].includes(input.action)) throw new Error("Choose a stock action.");
  const fallback = setupChoices(state).find((choice) => choice.id === category.id)?.packSize || 1;
  const packSize = input.packSize ?? category.packSize ?? fallback;
  requirePack(packSize);
  category.packSize = packSize;
  let quantity;
  let kind = "correction";
  if (input.action === "bought") {
    if (!validNumber(input.count, 1, 100, true)) throw new Error("Choose between 1 and 100 packs.");
    quantity = packSize * input.count;
    kind = "purchase";
    // A known purchase does not turn an earlier approximate total into a measurement.
    category.stockMethod = category.stockMethod === "estimated" ? "estimated" : "measured";
  } else if (input.action === "recount" && input.quantity !== undefined) {
    if (!validNumber(input.quantity, 0, 100000))
      throw new Error("Enter a measured amount from 0 to 100,000.");
    quantity = input.quantity;
    category.stockMethod = "measured";
  } else {
    quantity = remainingAmount(packSize, input.remaining ?? (input.action === "low" ? 0.1 : 0.5));
    category.stockMethod = "estimated";
  }
  recordStock(next, {
    categoryId: category.id,
    kind,
    quantity,
    date: input.date || todayISO(),
    stockMethod: category.stockMethod,
    ...(kind === "purchase" && input.cost !== undefined ? { cost: input.cost } : {}),
    note:
      input.note ||
      (kind === "purchase"
        ? `Quick purchase: ${input.count} pack(s) of ${category.name}`
        : category.stockMethod === "estimated"
          ? `Quick estimate: ${category.name}`
          : `Measured recount: ${category.name}`),
  });
  return next;
}

// 手动修改用品和记录购买
export function updateEssential(state, data) {
  const id = formText(data, "categoryId");
  const name = formText(data, "itemName");
  const unit = formText(data, "unit");
  const stock = Number(data.get("stock"));
  const daily = Number(data.get("daily"));
  const safetyStock = Number(data.get("safetyStock"));
  const priority = Number(data.get("priority"));
  const date = formText(data, "stockDate");
  const purchaseDate = formText(data, "purchaseDate");

  if (
    !name ||
    !unit ||
    !validNumber(stock, 0, 100000) ||
    !validNumber(daily, 0, 1000) ||
    !validNumber(safetyStock, 0, 100000) ||
    !validNumber(priority, 1, 3, true)
  ) {
    throw new Error("Please enter valid stock, usage and safety values.");
  }
  if (purchaseDate > todayISO()) {
    throw new Error("A purchase date cannot be in the future.");
  }

  let item;
  if (id) {
    item = state.categories.find((item) => item.id === id);
    if (!item) {
      throw new Error("This essential was removed. Reload the latest inventory.");
    }
  } else {
    item = { id: "item-" + crypto.randomUUID(), unit, stock, history: [], observations: [] };
    state.categories.push(item);
  }
  item.name = name;
  item.daily = daily;
  item.priority = priority;
  item.safetyStock = safetyStock;
  recordStock(state, {
    categoryId: item.id,
    stockMethod: "measured",
    kind: id ? "correction" : "create",
    quantity: stock,
    date,
    note: (id ? "Updated " : "Created ") + name,
  });

  if (purchaseDate) item.purchaseDate = purchaseDate;
  else delete item.purchaseDate;
  if (formText(data, "observation") === "") return;

  const amount = Number(data.get("observation"));
  if (!validNumber(amount, 0, 1000)) {
    throw new Error("Daily usage must be between 0 and 1,000.");
  }
  item.history = [...item.history, amount].slice(-30);
  item.observations = [...(item.observations || []), { date, amount, days: 1 }];
}

export function addStockRecord(state, data) {
  const record = {
    categoryId: formText(data, "categoryId"),
    kind: formText(data, "kind"),
    quantity: Number(data.get("quantity")),
    date: formText(data, "date"),
    days: Number(data.get("days")),
    note: formText(data, "note"),
  };
  const productId = formText(data, "productId");
  if (productId) record.productId = productId;
  if (record.kind === "correction") record.stockMethod = "measured";
  if (record.kind === "purchase" && formText(data, "cost")) {
    record.cost = Math.round(Number(data.get("cost")) * 100);
  }
  recordStock(state, record);
}

// 库存编辑弹窗
function levelOptions(value = 0.5) {
  return remainingLevels
    .map((level) => optionMarkup(level.value, level.label, level.value === value))
    .join("");
}

export function renderSetupDialog(state) {
  const seedIds = new Set(seedCategories.map((category) => category.id));
  const hasRecords = Boolean(
    state.setupCompleted ||
      state.ledger.length ||
      state.events.length ||
      state.customProducts?.length ||
      state.revision > 0 ||
      state.categories.some((category) => !seedIds.has(category.id)),
  );
  const choices = setupChoices(state);
  const defaultIds = hasRecords
    ? state.categories.map((category) => category.id)
    : ["toothpaste", "laundry", "paper"];
  return renderTemplate("setup-dialog", (root) => {
    view(root, "replace").toggleAttribute("checked", !hasRecords);
    setValue(root, "householdSize", state.prefs.householdSize || 1);
    setValue(root, "budget", state.prefs.budget / 100);
    setValue(root, "monthlyBudget", (state.prefs.monthlyBudget ?? state.prefs.budget) / 100);
    setValue(root, "nextShoppingDate", state.prefs.nextShoppingDate || addDays(todayISO(), 3));
    setAttributes(root.querySelector('[name="nextShoppingDate"]'), {
      min: todayISO(),
      max: addDays(todayISO(), 90),
    });
    replaceContent(
      root,
      "setup-essential-grid",
      choices
        .map((category) => {
          const ratio = Math.max(0, Math.min(1, category.stock / category.packSize));
          const closest = remainingLevels.reduce(
            (best, level) => (Math.abs(level.value - ratio) < Math.abs(best.value - ratio) ? level : best),
            remainingLevels[0],
          );
          const keepCurrent = hasRecords && state.categories.some((item) => item.id === category.id);
          return renderTemplate("setup-item", (root) => {
            view(root, "item-ids").setAttribute("value", category.id);
            view(root, "item-ids").toggleAttribute("checked", defaultIds.includes(category.id));
            view(root, "remaining-select").setAttribute("name", "remaining-" + category.id);
            replaceText(root, "name", category.name);
            replaceContent(root, "category-image", categoryImage(category));
            replaceContent(
              root,
              "pack-size",
              field(`Full pack (${category.unit})`, `pack-${category.id}`, category.packSize, {
                type: "number",
                min: "0.01",
                max: "100000",
                step: "any",
              }),
            );
            replaceContent(
              root,
              "keep-current",
              keepCurrent
                ? optionMarkup(
                    "keep",
                    "Keep current: " + formatNumber(category.stock) + " " + category.unit,
                    true,
                  )
                : "",
            );
            replaceContent(root, "remaining-levels", levelOptions(keepCurrent ? null : closest.value));
            replaceContent(
              root,
              "daily-use",
              field(`Daily ${category.unit} (optional)`, `daily-${category.id}`, "", {
                type: "number",
                min: "0",
                max: "1000",
                step: "any",
              }),
            );
          });
        })
        .join(""),
    );
  });
}

export function renderQuickStockSummary(category, prefs) {
  const forecast = predict(category, prefs);
  return renderTemplate("stock-illustration", (root) => {
    view(root, "status-badge").setAttribute("class", "pill " + (forecast.status === "In stock" ? "" : "warn"));
    replaceContent(root, "category-image", categoryImage(category));
    replaceText(root, "name", category.name);
    replaceText(root, "quick-stock-amount", formatNumber(forecast.estimatedStock));
    replaceText(root, "unit", category.unit);
    replaceText(
      root,
      "days-left",
      Number.isFinite(forecast.days)
        ? `About ${Math.max(0, Math.floor(forecast.days))} days left`
        : "No depletion predicted",
    );
    replaceText(root, "status", forecast.status);
  });
}

export function renderQuickStockDialog() {
  return renderTemplate("stock-dialog", (root) => {
    setValue(root, "date", todayISO());
    root.querySelector('[name="date"]').setAttribute("max", todayISO());

    replaceContent(root, "remaining-levels", levelOptions(0.1));
  });
}

// 库存表和历史记录
function stockRow(category, prefs, today) {
  const forecast = predict(category, prefs, today);
  const stockDate = category.stockDate || today;
  const approximate = category.stockMethod === "estimated";

  return renderTemplate("inventory-stock-row", (row) => {
    row.querySelector("tr").dataset.stockRow = category.id;
    row.querySelector("[data-quick-stock]").dataset.quickStock = category.id;
    setContent(row, ".product-art", categoryImage(category));
    view(row, "name").textContent = category.name;

    // 左边保留上次盘点的数量，右边显示今天的估算值。
    const recorded = formatNumber(category.stock) + " " + category.unit;
    const dateLabel = approximate ? "Approximate · " + stockDate : stockDate;
    replaceText(row, "recorded", recorded);
    view(row, "stock-date").textContent = dateLabel;
    view(row, "estimate").textContent = formatNumber(forecast.estimatedStock);
    replaceText(row, "unit", category.unit);

    const status = row.querySelector(".pill");
    status.textContent = forecast.rate <= 0 ? "Check usage" : forecast.status;
    if (forecast.rate <= 0 || forecast.status !== "In stock") {
      status.classList.add("warn");
    }
    const until = view(row, "depletion-date");
    if (forecast.depletionDate) {
      until.textContent = "Until " + forecast.depletionDate;
    } else {
      until.remove();
    }
  });
}

function stockTable(state, today) {
  const rows = state.categories.map((category) => stockRow(category, state.prefs, today));
  return renderTemplate("inventory-stock", (root) => {
    setContent(root, "tbody", rows.join(""));
    if (rows.length > 0) root.querySelector(".empty-state").remove();
  });
}

function historyRow(entry, categories) {
  // 即使用品已被删除，历史记录里仍然保留它的编号。
  const category = categories.find((item) => item.id === entry.categoryId);
  const amount = formatNumber(entry.before) + " → " + formatNumber(entry.after);
  let note = entry.note || "";
  if (entry.cost !== undefined) note += " " + money(entry.cost);

  return renderTemplate("inventory-history-row", (row) => {
    view(row, "date").textContent = entry.date;
    replaceText(row, "name", category?.name || entry.categoryId);
    view(row, "action").textContent = entry.kind;
    view(row, "amount").textContent = amount;
    view(row, "note").textContent = note;
  });
}

function historyTable(state) {
  const rows = state.ledger.map((entry) => historyRow(entry, state.categories));
  const pager = workspacePager("stock-history", "Stock history pagination");
  return renderTemplate("inventory-history", (root) => {
    setContent(root, "tbody", rows.join(""));
    replaceContent(root, "history-pager", pager);
    if (rows.length === 0) {
      root.querySelector(".inventory-history").hidden = true;
    } else {
      view(root, "history-hint").remove();
      view(root, "empty-history").remove();
    }
  });
}

function inventoryDialogs(today) {
  return renderTemplate("inventory-dialogs", (root) => {
    setValue(root, "stockDate", today);
    setValue(root, "date", today);
    for (const field of root.querySelectorAll('input[type="date"]')) {
      field.max = today;
    }
  });
}

export function renderInventory(state) {
  const today = todayISO();
  const toolbar = renderTemplate("inventory-toolbar", (root) => {
    setText(root, ".inventory-count strong", state.categories.length);
  });
  const tabs = workspaceTabs("inventory", [
    { id: "stock", label: "Current stock", content: stockTable(state, today) },
    {
      id: "history",
      label: `History · ${state.ledger.length}`,
      content: historyTable(state),
    },
  ]);
  return toolbar + tabs + inventoryDialogs(today);
}

// 库存表翻页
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
    const room = listRoom(panel.querySelector("tbody"), panel.querySelector(".inventory-pagination"));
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
        const room = listRoom(panel.querySelector("tbody"), panel.querySelector(".inventory-pagination"));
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
      const target = pager.hidden ? panel.querySelector("[data-stock-row]:not([hidden]) button") : status;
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
