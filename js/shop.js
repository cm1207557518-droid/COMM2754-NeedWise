import { renderSkippedTasks, taskPlanActions } from "./tasks.js";
import {
  byId,
  replaceContent,
  setAttributes,
  renderTemplate,
  replaceText,
  view,
  setValue,
  workspacePager,
  categoryImage,
  formatNumber,
  modeOptions,
  modeLabels,
} from "./ui.js";
import {
  missionSummary,
  previewMissionPlan,
  confirmMissionCheck,
  finishMission,
  prepareMission,
  setMissionUnavailable,
  startShop,
  startMissionShopping,
} from "./planning.js";
import { addDays, money, todayISO } from "./engine.js";
import {
  availableBudget,
  nextShoppingDate,
  catalogue,
  currentPlan,
  missionSelectionNeedsConfirmation,
  taskList,
  taskPurchase,
} from "./household.js";

// 一次采买分为日期、核对库存和购物清单三个步骤
export function renderShop(state) {
  const summary = missionSummary(state);
  const active = summary.stage !== "idle" && summary.stage !== "completed";
  const idle = summary.stage === "idle";
  let selected = "review";
  if (idle) selected = "date";
  else if (summary.stage === "checking") selected = "checks";

  const panels = {
    date: renderTemplate("shop-date-layout", (root) => {
      replaceContent(
        root,
        "mission-setup-main",
        active ? datePanel(state, summary) : startForm(state, !idle),
      );
    }),
    checks: checksPanel(state, summary),
    review: reviewPanel(state, summary) + renderSkippedTasks(state),
  };
  return renderTemplate("shop-page", (root) => {
    replaceContent(root, "progress", progress(summary, selected));
    replaceContent(
      root,
      "mission-tab-panels",
      planStages
        .map(([value]) =>
          renderTemplate("shop-tab-panel", (root) => {
            const panel = view(root, "mission-tab-panel");
            setAttributes(panel, {
              id: "missionPanel-" + value,
              "data-mission-panel": value,
              "aria-labelledby": "missionTab-" + value,
            });
            panel.hidden = value !== selected;

            replaceContent(root, "tab-content", panels[value]);
          }),
        )
        .join(""),
    );
    replaceContent(
      root,
      "example-stock",
      !state.setupCompleted && idle ? renderTemplate("shop-example-stock") : "",
    );
  });
}

// 购物日期、预算和库存核对
const planStages = [
  ["date", "When are you shopping?"],
  ["checks", "Check what is left"],
  ["review", "Review & shop"],
];

const monthNames = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

function shopDateLabel(value) {
  const [year, month, day] = String(value).split("-");
  const monthName = monthNames[Number(month) - 1];
  if (!year || !monthName || !day) return value;
  return `${Number(day)} ${monthName} ${year}`;
}

function reviewStatus(summary) {
  if (summary.stage === "idle") return "Start this shop first";
  if (summary.stage === "completed") return "Shop completed";
  if (summary.stage === "shopping") {
    return summary.pendingCount ? summary.pendingCount + " still to record" : "Ready to finish";
  }
  if (summary.checks.length) return "Finish stock checks first";
  if (summary.stage === "ready") return summary.planChanged ? "Review changes" : "Ready to review";
  return "Build your list next";
}

function progress(summary, selected) {
  const started = summary.stage !== "idle";
  const count = summary.checks.length;
  let checkStatus = "Start this shop first";
  if (started) checkStatus = count ? count + " still to check" : "Stock checks complete";
  const statuses = {
    date: [started, started ? "Date & budget saved" : "Choose a date & budget"],
    checks: [started && !count, checkStatus],
    review: [summary.stage === "completed", reviewStatus(summary)],
  };

  return renderTemplate("shop-tab-list", (root) => {
    replaceContent(
      root,
      "mission-progress",
      planStages
        .map(([value, label], index) => {
          const [done, status] = statuses[value];
          return renderTemplate("shop-tab", (root) => {
            setAttributes(view(root, "step-button"), {
              id: "missionTab-" + value,
              class: "mission-stage " + (done ? "done" : ""),
              "data-mission-tab": value,
              "aria-controls": "missionPanel-" + value,
              "aria-selected": value === selected,
              tabindex: value === selected ? 0 : -1,
            });
            replaceText(root, "mission-step-number", done ? "✓" : index + 1);
            replaceText(root, "step-name", label);
            replaceText(root, "step-status", status);
          });
        })
        .join(""),
    );
  });
}

function startForm(state, completed = false) {
  return renderTemplate("shop-start-form", (root) => {
    replaceContent(root, "heading", completed ? "Get the next shop ready" : "When are you shopping?");
    setValue(root, "shoppingDate", nextShoppingDate(state));
    setAttributes(root.querySelector('[name="shoppingDate"]'), {
      min: todayISO(),
      max: addDays(todayISO(), 90),
    });
    setValue(root, "budget", state.prefs.budget / 100);
    replaceContent(root, "priority-options", modeOptions(state.prefs.mode));
    replaceText(root, "start-label", completed ? "Start the next shop" : "Start this shop");
  });
}

function datePanel(state, summary) {
  if (summary.stage === "shopping") {
    return renderTemplate("shop-confirmed-date", (root) => {
      replaceText(root, "shopping-date", shopDateLabel(summary.mission.shoppingDate));
      replaceText(root, "available-budget", money(availableBudget(state)));
    });
  }
  return renderTemplate("shop-edit-date", (root) => {
    setValue(root, "nextShoppingDate", nextShoppingDate(state));
    setAttributes(root.querySelector('[name="nextShoppingDate"]'), {
      min: todayISO(),
      max: addDays(todayISO(), 90),
    });
    setValue(root, "budget", state.prefs.budget / 100);
    replaceContent(root, "priority-options", modeOptions(state.prefs.mode));
    replaceContent(root, "change-notice", summary.planChanged ? renderTemplate("shop-plan-changed") : "");
  });
}

function stockChecks(summary, state) {
  if (!summary.checks.length) {
    return renderTemplate("shop-checks-done", (root) => {
      setAttributes(
        view(root, "next-button"),
        summary.stage === "ready" ? { "data-mission-tab": "review" } : { "data-mission-action": "prepare" },
      );
      replaceText(root, "next-label", summary.stage === "ready" ? "Review the list" : "Build my list");
    });
  }
  return renderTemplate("shop-stock-checks", (root) => {
    replaceText(root, "check-count", summary.checks.length);
    replaceText(root, "amount-label", summary.checks.length === 1 ? "amount" : "amounts");
    replaceContent(
      root,
      "mission-check-list",
      summary.checks
        .map((item) => {
          const category = state.categories.find((entry) => entry.id === item.categoryId);
          return renderTemplate("shop-stock-item", (root) => {
            replaceContent(root, "category-image", categoryImage(category));
            replaceText(root, "name", item.name);
            replaceText(root, "reason", item.reason);
            replaceText(root, "stock", formatNumber(item.stock));
            replaceText(root, "unit", item.unit);
            replaceText(root, "stock-date", item.stockDate);
            replaceText(
              root,
              "days-left",
              Number.isFinite(item.daysLeft) ? ` · about ${formatNumber(item.daysLeft)} days left` : "",
            );
            replaceContent(
              root,
              "check-action",
              item.needsUsage
                ? renderTemplate("shop-set-usage", (root) => {
                    view(root, "usage-button").setAttribute("data-edit", item.categoryId);
                  })
                : renderTemplate("shop-check-amount", (root) => {
                    view(root, "check-button").setAttribute("data-mission-check-stock", item.categoryId);
                  }),
            );
            replaceContent(
              root,
              "estimate-action",
              item.needsUsage
                ? renderTemplate("shop-missing-usage")
                : renderTemplate("shop-accept-estimate", (root) => {
                    view(root, "confirm-button").setAttribute("data-mission-confirm", item.categoryId);
                  }),
            );
          });
        })
        .join(""),
    );
    replaceContent(root, "workspace-pager", workspacePager("mission-checks", "Stock check pagination"));
  });
}

function checksPanel(state, summary) {
  if (summary.stage === "idle") {
    return renderTemplate("shop-checks-need-date");
  }
  if (["checking", "ready"].includes(summary.stage)) {
    return stockChecks(summary, state);
  }
  return renderTemplate("shop-check-summary", (root) => {
    replaceContent(
      root,
      "mission-preview-list",
      summary.mission.checks
        .map((check) => {
          const category = state.categories.find((item) => item.id === check.categoryId);
          return renderTemplate("shop-checked-item", (root) => {
            replaceText(root, "essential", category?.name ?? check.categoryId);
            replaceText(root, "stock-date", check.stockDate);
            replaceText(root, "stock", formatNumber(check.stock));
            replaceText(root, "unit", category?.unit ?? "");
          });
        })
        .join(""),
    );
    replaceContent(root, "empty-message", summary.mission.checks.length ? "" : renderTemplate("shop-no-checks"));
    replaceText(
      root,
      "continue-label",
      summary.stage === "completed" ? "See this shop's result" : "Continue this shop",
    );
  });
}

// 购物清单和实际购买结果
function previewItems(summary, state = null) {
  if (!summary.items.length) {
    return renderTemplate("shop-empty-preview");
  }
  const plan = state ? currentPlan(state) : [];
  const tasks = state ? taskList(state) : [];
  return renderTemplate("shop-preview-list", (root) => {
    replaceContent(
      root,
      "mission-preview-list",
      summary.items
        .map((item) => {
          const task = tasks.find((entry) => entry.id === item.taskId);
          const forecast = plan.find((entry) => entry.forecast.category.id === item.categoryId)?.forecast;
          return renderTemplate("shop-preview-item", (root) => {
            replaceContent(root, "category-image", categoryImage({ id: item.categoryId, name: item.name }));
            replaceText(root, "name", item.name);
            replaceText(root, "count", item.count);
            replaceText(root, "product-name", item.productName);
            replaceText(root, "pack-size", formatNumber(item.pack));
            replaceText(root, "unit", item.unit);
            replaceContent(
              root,
              "forecast-gap",
              forecast
                ? renderTemplate("shop-forecast-gap", (root) => {
                    replaceText(root, "selection-source", task?.manual ? "Your selection" : "Recommended");
                    replaceText(root, "forecast-need", formatNumber(forecast.need));
                    replaceText(root, "unit", item.unit);
                  })
                : "",
            );
            replaceText(root, "price", money(item.cost));
            replaceContent(
              root,
              "actions",
              state
                ? renderTemplate("shop-preview-actions", (root) => {
                    view(root, "compare-button").setAttribute("data-mission-edit", item.taskId);
                    setAttributes(
                      view(root, "compare-button"),
                      task ? {} : { disabled: "", "data-unavailable": "" },
                    );
                    replaceContent(
                      root,
                      "task-plan-actions",
                      task ? taskPlanActions(task, { edit: false }) : "",
                    );
                  })
                : "",
            );
          });
        })
        .join(""),
    );
    replaceContent(
      root,
      "workspace-pager",
      workspacePager("mission-preview", "Shopping preview pagination"),
    );
  });
}

function reviewPreview(state, summary) {
  if (!summary.planChanged || summary.checks.length) {
    return { items: summary.items, error: "" };
  }
  try {
    return { items: previewMissionPlan(state), error: "" };
  } catch (cause) {
    return {
      items: [],
      error:
        cause instanceof Error
          ? cause.message
          : "The updated list could not be prepared. Review your shopping plan.",
    };
  }
}

function reviewPreviewMarkup(preview, changed, state = null) {
  if (preview.error) {
    return renderTemplate("shop-list-error", (root) => {
      replaceText(root, "error", preview.error);
    });
  }
  return `${changed ? renderTemplate("shop-list-changed") : ""}${previewItems(preview, state)}${
    changed
      ? renderTemplate("shop-updated-total", (root) => {
          replaceText(root, "total-price", money(preview.items.reduce((sum, item) => sum + item.cost, 0)));
        })
      : ""
  }`;
}

function readyPanel(state, summary) {
  const needsChecks = summary.checks.length > 0;
  const changed = summary.planChanged;
  const preview = reviewPreview(state, summary);
  return renderTemplate("shop-ready", (root) => {
    view(root, "status-badge").setAttribute("class", "pill " + (changed || needsChecks ? "warn" : ""));
    replaceText(root, "status-label", changed || needsChecks ? "Review needed" : "Your list is ready");
    replaceContent(root, "heading", changed ? "Review your changes" : "Your shopping list");
    replaceText(
      root,
      "instructions",
      needsChecks
        ? "Some stock information changed. Finish Check what is left before starting."
        : changed
          ? "Confirm this updated list before starting."
          : "",
    );
    replaceContent(
      root,
      "preview",
      reviewPreviewMarkup(preview, changed && !needsChecks, needsChecks ? null : state),
    );
    replaceContent(
      root,
      "actions",
      needsChecks
        ? renderTemplate("shop-finish-checks")
        : preview.error
          ? renderTemplate("shop-review-stock")
          : changed
            ? renderTemplate("shop-confirm-list")
            : summary.items.length
              ? renderTemplate("shop-start-shopping")
              : renderTemplate("shop-finish-empty"),
    );
  });
}

function outcomeLabel(item) {
  if (item.status === "purchased") return "Recorded purchase";
  if (item.status === "unavailable") return "Not bought";
  return "Still to buy";
}

function outcomeActions(item, task, selectionIssue = "", needsConfirmation = false) {
  if (item.status === "purchased") {
    return renderTemplate("shop-purchase-saved");
  }
  if (item.status === "unavailable") {
    return renderTemplate("shop-restore-item", (root) => {
      const button = view(root, "restore-button");
      button.setAttribute(
        needsConfirmation ? "data-edit-task" : "data-mission-available",
        needsConfirmation ? item.taskId : item.categoryId,
      );
      if (needsConfirmation) {
        button.removeAttribute("data-mission-available");
        button.removeAttribute("data-mission-unavailable");
        button.removeAttribute("data-mission-edit");
        button.setAttribute("data-confirm-mission-task", "true");
        button.textContent = "Review & put back";
      }
    });
  }
  if (task?.status === "cancelled") return taskPlanActions(task);
  const canRecord = item.status === "pending" && Boolean(item.taskId) && !selectionIssue;
  return renderTemplate("shop-item-actions", (root) => {
    view(root, "record-button").setAttribute("data-complete-task", item.taskId);
    setAttributes(view(root, "record-button"), canRecord ? {} : { disabled: "", "data-unavailable": "" });
    view(root, "skip-button").setAttribute("data-mission-unavailable", item.categoryId);
    replaceContent(
      root,
      "actions",
      task || needsConfirmation
        ? renderTemplate("shop-change-item", (root) => {
            const button = view(root, "change-button");
            button.setAttribute(needsConfirmation ? "data-edit-task" : "data-mission-edit", item.taskId);
            if (needsConfirmation) {
              button.removeAttribute("data-mission-edit");
              button.removeAttribute("data-mission-available");
              button.removeAttribute("data-mission-unavailable");
              button.setAttribute("data-confirm-mission-task", "true");
              button.textContent = "Review & confirm";
            }
          })
        : "",
    );
    replaceContent(
      root,
      "task-plan-actions",
      task ? taskPlanActions(task, { edit: false, skip: false, restore: false }) : "",
    );
  });
}

function resultTable(summary, controls = false, state = null) {
  const tasks = controls ? taskList(state) : [];
  const products = controls ? catalogue(state) : [];
  return renderTemplate("shop-results", (root) => {
    view(root, "results-body").setAttribute("data-paged-list", controls ? "mission-purchases" : "mission-review");
    replaceContent(root, "action-heading", controls ? renderTemplate("shop-action-heading") : "");
    replaceContent(
      root,
      "result-rows",
      summary.items
        .map((item) => {
          const task =
            tasks.find((entry) => entry.id === item.taskId) ??
            (controls ? state.tasks.find((entry) => entry.id === item.taskId) : null);
          const needsConfirmation =
            controls &&
            item.status !== "purchased" &&
            missionSelectionNeedsConfirmation(state, item.taskId);
          const savedSelection =
            controls && item.status === "pending" && task?.missionSelection?.missionId === state.mission.id;
          let selection = null;
          let selectionIssue = "";
          if (controls && item.status === "pending") {
            try {
              selection = taskPurchase(state, item.taskId, todayISO(), "mission");
            } catch (cause) {
              selectionIssue = cause.message;
            }
          }
          const product =
            controls && item.status === "pending"
              ? selection && { name: selection.productName }
              : products.find((entry) => entry.id === task?.productId);
          const currentTask = selection?.task ?? task;
          const changed =
            currentTask &&
            (currentTask.productId !== item.productId ||
              currentTask.count !== item.count ||
              currentTask.date !== item.date ||
              (selection &&
                (selection.cost !== item.cost ||
                  selection.pack !== item.pack ||
                  selection.productName !== item.productName)));
          return renderTemplate("shop-result-row", (root) => {
            view(root, "outcome-badge").setAttribute(
              "class",
              "pill " +
                (item.status === "unavailable" ? "warn" : item.status === "pending" ? "neutral" : ""),
            );
            replaceContent(root, "category-image", categoryImage({ id: item.categoryId }));
            replaceText(root, "name", item.name);
            replaceText(root, "count", item.count);
            replaceText(root, "product-name", item.productName);
            replaceText(root, "planned-cost", money(item.cost));
            replaceContent(
              root,
              "current-selection",
              controls && changed && item.status === "pending" && product
                ? renderTemplate("shop-current-choice", (root) => {
                    replaceText(root, "count", currentTask.count);
                    replaceText(root, "name", product.name);
                    replaceText(root, "price", money(selection.cost));
                    replaceText(root, "date", currentTask.date);
                  })
                : "",
            );
            replaceContent(
              root,
              "warning",
              controls && (selectionIssue || (!savedSelection && task?.issue))
                ? renderTemplate("shop-item-warning", (root) => {
                    replaceText(root, "warning-text", selectionIssue || task.issue);
                  })
                : "",
            );
            replaceText(root, "outcome-label", outcomeLabel(item));
            replaceContent(
              root,
              "recorded-amount",
              item.actualQuantity > 0
                ? renderTemplate("shop-recorded-amount", (root) => {
                    replaceText(root, "amount", formatNumber(item.actualQuantity));
                    replaceText(root, "unit", item.unit);
                  })
                : "",
            );
            replaceText(root, "actual-cost", item.status === "purchased" ? money(item.actualCost) : "—");
            replaceContent(
              root,
              "action-cell",
              controls
                ? renderTemplate("shop-action-cell", (root) => {
                    replaceContent(
                      root,
                      "actions",
                      outcomeActions(item, task ?? selection?.task, selectionIssue, needsConfirmation),
                    );
                  })
                : "",
            );
          });
        })
        .join(""),
    );
    replaceContent(
      root,
      "workspace-pager",
      workspacePager(controls ? "mission-purchases" : "mission-review", "Shopping list pagination"),
    );
  });
}

function completedPanel(summary) {
  return renderTemplate("shop-summary", (root) => {
    replaceText(root, "planned-cost", money(summary.plannedCost));
    replaceText(root, "actual-cost", money(summary.actualCost));
    replaceText(root, "unavailable-count", summary.unavailableCount);
    replaceContent(
      root,
      "results",
      summary.items.length ? resultTable(summary) : renderTemplate("shop-empty-summary"),
    );
  });
}

function shoppingPanel(summary, full = false, state = null) {
  return renderTemplate("shop-in-progress", (root) => {
    replaceText(root, "purchased-count", summary.purchasedCount);
    replaceText(root, "pending-count", summary.pendingCount);
    replaceText(root, "mission-actual-total", money(summary.actualCost));
    replaceContent(root, "results", full ? resultTable(summary, true, state) : "");
    replaceContent(
      root,
      "actions",
      summary.canFinish ? renderTemplate("shop-finish") : !full ? renderTemplate("shop-continue") : "",
    );
  });
}

function reviewPanel(state, summary) {
  if (summary.stage === "idle") {
    return renderTemplate("shop-review-needs-date");
  }
  if (summary.stage === "checking") {
    return renderTemplate("shop-review-needs-checks", (root) => {
      setAttributes(
        view(root, "next-button"),
        summary.checks.length ? { "data-mission-tab": "checks" } : { "data-mission-action": "prepare" },
      );
      replaceText(
        root,
        "heading",
        summary.checks.length
          ? "Finish the stock checks first."
          : "Your stock checks are done. Build your list.",
      );
      replaceContent(
        root,
        "instructions",
        summary.checks.length
          ? `${summary.checks.length} ${summary.checks.length === 1 ? "amount still needs" : "amounts still need"} checking. Accept them in Check what is left before saving this shop's list.`
          : "Build the list to review the products, quantities and cost for this visit.",
      );
      replaceText(root, "next-label", summary.checks.length ? "Finish stock checks" : "Build my list");
    });
  }
  if (summary.stage === "ready") return readyPanel(state, summary);
  if (summary.stage === "shopping") return shoppingPanel(summary, true, state);
  return completedPanel(summary);
}

// 保存本次采买的进度
// The page prepares a draft. app.persist owns the revision-checked save.
export function installShop(app) {
  let selection = null;
  let quickStockFocus = null;

  function selectTab(value, focus = false) {
    const tabs = [...document.querySelectorAll('.mission-progress [role="tab"]')];
    const selected = tabs.find((tab) => tab.dataset.missionTab === value);
    if (!selected) return;
    const current = app.getState().mission;
    selection = { id: current?.id, stage: current?.stage, value };
    for (const tab of tabs) {
      const active = tab === selected;
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
    }
    document.querySelectorAll("[data-mission-panel]").forEach((panel) => {
      panel.hidden = panel.dataset.missionPanel !== value;
    });
    app.onLayout?.();
    if (focus) selected.focus({ preventScroll: true });
  }

  function render() {
    quickStockFocus = null;
    const current = app.getState().mission;
    if (selection && selection.id === current?.id && selection.stage === current?.stage) {
      selectTab(selection.value);
    } else {
      const selected = document.querySelector('.mission-progress [aria-selected="true"]');
      if (selected) selectTab(selected.dataset.missionTab);
      else selection = null;
    }
  }

  function captureFocus(focused = document.activeElement) {
    if (!(focused instanceof Element)) return null;
    if (!focused.closest(".mission-setup-page")) {
      const source = quickStockFocus;
      const current = app.getState().mission;
      if (
        !source ||
        source.id !== current?.id ||
        source.stage !== current?.stage ||
        document.querySelector(".mission-setup-page") !== source.root ||
        byId("quickStockDialog") !== source.dialog ||
        !source.dialog.open ||
        focused.closest("#quickStockDialog") !== source.dialog ||
        source.dialog.querySelector('#quickStockForm [name="categoryId"]')?.value !== source.focus.value
      )
        return null;
      return {
        ...source.focus,
        dialog: source.dialog,
        dialogControl: focused,
        missionId: source.id,
      };
    }
    const identity = [
      "missionConfirm",
      "missionAction",
      "missionEdit",
      "missionCheckStock",
      "missionAvailable",
      "missionUnavailable",
      "missionChecks",
      "missionTab",
      "edit",
      "go",
      "openCapture",
      "completeTask",
      "editTask",
      "rejectTask",
      "postponeTask",
      "restoreTask",
    ].find((key) => key in focused.dataset);
    return {
      id: focused.id,
      panel: focused.closest("[data-mission-panel]")?.dataset.missionPanel,
      form: focused.form?.id,
      name: focused.getAttribute("name"),
      type: focused.type,
      identity,
      value: identity ? focused.dataset[identity] : undefined,
    };
  }

  function restoreFocus(saved) {
    if (!saved) return;
    if (saved.dialog) {
      if (saved.missionId !== app.getState().mission?.id) return;
      if (saved.dialog.isConnected && saved.dialog.open) {
        const control = saved.dialogControl;
        if (saved.dialog.contains(control) && !control.disabled && !control.closest("[hidden], [inert]"))
          control.focus({ preventScroll: true });
        return;
      }
    }
    const root = document.querySelector(".mission-setup-page");
    if (!root) return;
    const target = saved.id
      ? byId(saved.id)
      : [...root.querySelectorAll("button, input, select, textarea")].find((control) => {
          if (control.closest("[data-mission-panel]")?.dataset.missionPanel !== saved.panel) return false;
          if (saved.identity) return control.dataset[saved.identity] === saved.value;
          if (!saved.form || control.form?.id !== saved.form) return false;
          return saved.name
            ? control.getAttribute("name") === saved.name
            : saved.type === "submit" && control.type === "submit";
        });
    const available = (control) =>
      control &&
      root.contains(control) &&
      !control.disabled &&
      control.getAttribute("aria-disabled") !== "true" &&
      !control.closest("[hidden], [inert], details:not([open])");
    const selected = root.querySelector('.mission-progress [aria-selected="true"]');
    const next = available(target) ? target : available(selected) ? selected : null;
    next?.focus({ preventScroll: true });
  }

  document.addEventListener(
    "close",
    (event) => {
      if (event.target === quickStockFocus?.dialog) quickStockFocus = null;
    },
    true,
  );
  document.addEventListener(
    "cancel",
    (event) => {
      const source = quickStockFocus;
      if (event.target !== source?.dialog) return;
      queueMicrotask(() => {
        if (!event.defaultPrevented && quickStockFocus === source) quickStockFocus = null;
      });
    },
    true,
  );

  document.addEventListener("keydown", (event) => {
    if (!(event.target instanceof Element)) return;
    const tab = event.target.closest('.mission-progress [role="tab"]');
    if (!tab || tab.disabled) return;
    const tabs = [...tab.parentElement.querySelectorAll('[role="tab"]')];
    const index = tabs.indexOf(tab);
    let next;
    if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    event.preventDefault();
    selectTab(tabs[next].dataset.missionTab, true);
  });

  function showTask() {
    const task = byId("workspaceTask");
    if (!task) return;
    app.reveal?.(task);
    task.focus({ preventScroll: true });
    task.scrollIntoView?.({ block: "start", behavior: "auto" });
  }

  async function saveAction(action, categoryId) {
    const next = structuredClone(app.getState());
    let message;
    if (action === "confirm") {
      confirmMissionCheck(next, categoryId);
      message = "Stock estimate accepted for this shop. Check the next essential or prepare your list.";
    } else if (action === "prepare") {
      prepareMission(next);
      message = "This visit's list is saved. Review the items before you start shopping.";
    } else if (action === "shop") {
      startMissionShopping(next);
      message = "Shop started. Record what you actually buy, or mark an item as not bought.";
    } else if (action === "finish-empty") {
      startMissionShopping(next);
      finishMission(next);
      message = "Stock check completed. No additional purchase was needed for this list.";
    } else if (action === "finish") {
      finishMission(next);
      message = "Shop completed. Your result and actual purchases are saved.";
    } else if (action === "unavailable") {
      setMissionUnavailable(next, categoryId);
      message = "Marked as not bought. Stock and budget have not changed.";
    } else if (action === "available") {
      setMissionUnavailable(next, categoryId, false);
      message = "Item put back on this shopping list.";
    } else {
      throw new Error("This shopping action is not available.");
    }
    return app.persist(next, message);
  }

  document.addEventListener("submit", async (event) => {
    if (!(event.target instanceof HTMLFormElement) || event.target.id !== "missionForm") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!app.canSave()) return;
    try {
      const data = new FormData(event.target);
      const state = app.getState();
      const mode = String(data.get("mode") || state.prefs.mode);
      if (!Object.hasOwn(modeLabels, mode)) throw new Error("Choose a recommendation priority.");
      const next = startShop(state, data, mode);
      await app.persist(
        next,
        "This shop is saved. Start with the stock checks that need your attention.",
        "missionForm",
      );
    } catch (cause) {
      app.notify(cause.message, true);
    }
  });

  document.addEventListener("click", async (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest("button");
    if (!button || button.disabled) return;
    const data = button.dataset;
    if (
      button.hasAttribute("data-close") &&
      button.closest("#quickStockDialog") === quickStockFocus?.dialog
    )
      quickStockFocus = null;
    if (button.hasAttribute("data-manual-start")) {
      event.preventDefault();
      event.stopImmediatePropagation();
      showTask();
      return;
    }
    if (data.missionTab) {
      event.preventDefault();
      event.stopImmediatePropagation();
      selectTab(data.missionTab, true);
      return;
    }
    if (!Object.keys(data).some((key) => key.startsWith("mission"))) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!app.canSave()) return;
    try {
      if (data.missionCheckStock) {
        quickStockFocus = null;
        const focus = captureFocus(button);
        const root = button.closest(".mission-setup-page");
        const current = app.getState().mission;
        app.openQuickStock(data.missionCheckStock);
        const dialog = byId("quickStockDialog");
        if (focus && dialog?.open) {
          quickStockFocus = {
            focus,
            root,
            dialog,
            id: current?.id,
            stage: current?.stage,
          };
        }
      } else if ("missionChecks" in data) {
        selectTab("checks");
        const title = byId("missionChecksTitle");
        title?.focus();
        title?.scrollIntoView?.({ block: "start" });
      } else if (data.missionEdit) {
        app.openTask(data.missionEdit);
      } else if (data.missionConfirm) {
        await saveAction("confirm", data.missionConfirm);
      } else if (data.missionUnavailable) {
        await saveAction("unavailable", data.missionUnavailable);
      } else if (data.missionAvailable) {
        await saveAction("available", data.missionAvailable);
      } else if (data.missionAction) {
        await saveAction(data.missionAction);
      }
    } catch (cause) {
      app.notify(cause.message, true);
    }
  });

  return { showTask, render, captureFocus, restoreFocus };
}
