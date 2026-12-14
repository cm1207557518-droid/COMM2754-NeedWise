import { replaceContent, setAttributes, renderTemplate, replaceText } from "./dom.js";
import { money, todayISO } from "../engine.js";
import {
  catalogue,
  currentPlan,
  missionSelectionNeedsConfirmation,
  taskList,
  taskPurchase,
} from "../household.js";
import { previewMissionPlan } from "../mission.js";

import { workspacePager } from "./workspace-view.js";
import { categoryImage, formatNumber } from "./ui.js";
import { taskPlanActions } from "./task-actions-view.js";

function previewItems(summary, state = null) {
  if (!summary.items.length) {
    return renderTemplate("shop-empty-preview");
  }
  const plan = state ? currentPlan(state) : [];
  const tasks = state ? taskList(state) : [];
  return renderTemplate("shop-preview-list", (root) => {
    replaceContent(
      root,
      '[data-view="mission-preview-list"]',
      summary.items
        .map((item) => {
          const task = tasks.find((entry) => entry.id === item.taskId);
          const forecast = plan.find(
            (entry) => entry.forecast.category.id === item.categoryId,
          )?.forecast;
          return renderTemplate("shop-preview-item", (root) => {
            replaceContent(
              root,
              '[data-view="category-image"]',
              categoryImage({ id: item.categoryId, name: item.name }),
            );
            replaceText(root, '[data-view="name"]', item.name);
            replaceText(root, '[data-view="count"]', item.count);
            replaceText(root, '[data-view="product-name"]', item.productName);
            replaceText(root, '[data-view="small"]', formatNumber(item.pack));
            replaceText(root, '[data-view="unit"]', item.unit);
            replaceContent(
              root,
              '[data-view="span"]',
              forecast
                ? renderTemplate("shop-forecast-gap", (root) => {
                    replaceText(
                      root,
                      '[data-view="small"]',
                      task?.manual ? "Your selection" : "Recommended",
                    );
                    replaceText(root, '[data-view="small-2"]', formatNumber(forecast.need));
                    replaceText(root, '[data-view="unit"]', item.unit);
                  })
                : "",
            );
            replaceText(root, '[data-view="strong"]', money(item.cost));
            replaceContent(
              root,
              '[data-view="li"]',
              state
                ? renderTemplate("shop-preview-actions", (root) => {
                    root
                      .querySelector('[data-view="secondary"]')
                      .setAttribute("data-mission-edit", item.taskId);
                    setAttributes(
                      root,
                      '[data-view="secondary"]',
                      task ? {} : { disabled: "", "data-unavailable": "" },
                    );
                    replaceContent(
                      root,
                      '[data-view="task-plan-actions"]',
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
      '[data-view="workspace-pager"]',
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
      replaceText(root, '[data-view="error"]', preview.error);
    });
  }
  return `${changed ? renderTemplate("shop-list-changed") : ""}${previewItems(preview, state)}${
    changed
      ? renderTemplate("shop-updated-total", (root) => {
          replaceText(
            root,
            '[data-view="strong"]',
            money(preview.items.reduce((sum, item) => sum + item.cost, 0)),
          );
        })
      : ""
  }`;
}

function readyPanel(state, summary) {
  const needsChecks = summary.checks.length > 0;
  const changed = summary.planChanged;
  const preview = reviewPreview(state, summary);
  return renderTemplate("shop-ready", (root) => {
    root
      .querySelector('[data-view="span"]')
      .setAttribute("class", "pill " + (changed || needsChecks ? "warn" : ""));
    replaceText(
      root,
      '[data-view="span-2"]',
      changed || needsChecks ? "Review needed" : "Your list is ready",
    );
    replaceContent(
      root,
      '[data-view="h2"]',
      changed ? "Review your changes" : "Your shopping list",
    );
    replaceText(
      root,
      '[data-view="p"]',
      needsChecks
        ? "Some stock information changed. Finish Check what is left before starting."
        : changed
          ? "Confirm this updated list before starting."
          : "",
    );
    replaceContent(
      root,
      '[data-view="panel"]',
      reviewPreviewMarkup(preview, changed && !needsChecks, needsChecks ? null : state),
    );
    replaceContent(
      root,
      '[data-view="actions"]',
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
      const button = root.querySelector('[data-view="text-button"]');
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
    root.querySelector('[data-view="primary"]').setAttribute("data-complete-task", item.taskId);
    setAttributes(
      root,
      '[data-view="primary"]',
      canRecord ? {} : { disabled: "", "data-unavailable": "" },
    );
    root
      .querySelector('[data-view="text-button"]')
      .setAttribute("data-mission-unavailable", item.categoryId);
    replaceContent(
      root,
      '[data-view="actions"]',
      task || needsConfirmation
        ? renderTemplate("shop-change-item", (root) => {
            const button = root.querySelector('[data-view="secondary"]');
            button.setAttribute(
              needsConfirmation ? "data-edit-task" : "data-mission-edit",
              item.taskId,
            );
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
      '[data-view="task-plan-actions"]',
      task ? taskPlanActions(task, { edit: false, skip: false, restore: false }) : "",
    );
  });
}

function resultTable(summary, controls = false, state = null) {
  const tasks = controls ? taskList(state) : [];
  const products = controls ? catalogue(state) : [];
  return renderTemplate("shop-results", (root) => {
    root
      .querySelector('[data-view="tbody"]')
      .setAttribute("data-paged-list", controls ? "mission-purchases" : "mission-review");
    replaceContent(root, '[data-view="tr"]', controls ? renderTemplate("shop-action-heading") : "");
    replaceContent(
      root,
      '[data-view="tbody-2"]',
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
            controls &&
            item.status === "pending" &&
            task?.missionSelection?.missionId === state.mission.id;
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
            root
              .querySelector('[data-view="span"]')
              .setAttribute(
                "class",
                "pill " +
                  (item.status === "unavailable"
                    ? "warn"
                    : item.status === "pending"
                      ? "neutral"
                      : ""),
              );
            replaceContent(
              root,
              '[data-view="category-image"]',
              categoryImage({ id: item.categoryId }),
            );
            replaceText(root, '[data-view="name"]', item.name);
            replaceText(root, '[data-view="count"]', item.count);
            replaceText(root, '[data-view="product-name"]', item.productName);
            replaceText(root, '[data-view="small"]', money(item.cost));
            replaceContent(
              root,
              '[data-view="span-2"]',
              controls && changed && item.status === "pending" && product
                ? renderTemplate("shop-current-choice", (root) => {
                    replaceText(root, '[data-view="count"]', currentTask.count);
                    replaceText(root, '[data-view="name"]', product.name);
                    replaceText(
                      root,
                      '[data-view="mission-current-choice"]',
                      money(selection.cost),
                    );
                    replaceText(root, '[data-view="date"]', currentTask.date);
                  })
                : "",
            );
            replaceContent(
              root,
              '[data-view="span-3"]',
              controls && (selectionIssue || (!savedSelection && task?.issue))
                ? renderTemplate("shop-item-warning", (root) => {
                    replaceText(root, '[data-view="warning-text"]', selectionIssue || task.issue);
                  })
                : "",
            );
            replaceText(root, '[data-view="span-4"]', outcomeLabel(item));
            replaceContent(
              root,
              '[data-view="td"]',
              item.actualQuantity > 0
                ? renderTemplate("shop-recorded-amount", (root) => {
                    replaceText(root, '[data-view="small"]', formatNumber(item.actualQuantity));
                    replaceText(root, '[data-view="unit"]', item.unit);
                  })
                : "",
            );
            replaceText(
              root,
              '[data-view="td-2"]',
              item.status === "purchased" ? money(item.actualCost) : "—",
            );
            replaceContent(
              root,
              '[data-view="tr"]',
              controls
                ? renderTemplate("shop-action-cell", (root) => {
                    replaceContent(
                      root,
                      '[data-view="td"]',
                      outcomeActions(
                        item,
                        task ?? selection?.task,
                        selectionIssue,
                        needsConfirmation,
                      ),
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
      '[data-view="workspace-pager"]',
      workspacePager(controls ? "mission-purchases" : "mission-review", "Shopping list pagination"),
    );
  });
}

function completedPanel(summary) {
  return renderTemplate("shop-summary", (root) => {
    replaceText(root, '[data-view="value"]', money(summary.plannedCost));
    replaceText(root, '[data-view="value-2"]', money(summary.actualCost));
    replaceText(root, '[data-view="unavailable-count"]', summary.unavailableCount);
    replaceContent(
      root,
      '[data-view="panel"]',
      summary.items.length ? resultTable(summary) : renderTemplate("shop-empty-summary"),
    );
  });
}

function shoppingPanel(summary, full = false, state = null) {
  return renderTemplate("shop-in-progress", (root) => {
    replaceText(root, '[data-view="purchased-count"]', summary.purchasedCount);
    replaceText(root, '[data-view="pending-count"]', summary.pendingCount);
    replaceText(root, '[data-view="mission-actual-total"]', money(summary.actualCost));
    replaceContent(root, '[data-view="panel"]', full ? resultTable(summary, true, state) : "");
    replaceContent(
      root,
      '[data-view="actions"]',
      summary.canFinish
        ? renderTemplate("shop-finish")
        : !full
          ? renderTemplate("shop-continue")
          : "",
    );
  });
}

export function reviewPanel(state, summary) {
  if (summary.stage === "idle") {
    return renderTemplate("shop-review-needs-date");
  }
  if (summary.stage === "checking") {
    return renderTemplate("shop-review-needs-checks", (root) => {
      setAttributes(
        root,
        '[data-view="primary"]',
        summary.checks.length
          ? { "data-mission-tab": "checks" }
          : { "data-mission-action": "prepare" },
      );
      replaceText(
        root,
        '[data-view="h2"]',
        summary.checks.length
          ? "Finish the stock checks first."
          : "Your stock checks are done. Build your list.",
      );
      replaceContent(
        root,
        '[data-view="p"]',
        summary.checks.length
          ? `${summary.checks.length} ${summary.checks.length === 1 ? "amount still needs" : "amounts still need"} checking. Accept them in Check what is left before saving this shop's list.`
          : "Build the list to review the products, quantities and cost for this visit.",
      );
      replaceText(
        root,
        '[data-view="primary-2"]',
        summary.checks.length ? "Finish stock checks" : "Build my list",
      );
    });
  }
  if (summary.stage === "ready") return readyPanel(state, summary);
  if (summary.stage === "shopping") return shoppingPanel(summary, true, state);
  return completedPanel(summary);
}
