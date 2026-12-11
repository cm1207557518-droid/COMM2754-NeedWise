import {
  replaceContent,
  setAttributes,
  renderTemplate,
  replaceText,
} from "./dom.js?v=0.4.42";
import { money, todayISO } from "./engine.js?v=0.4.42";
import { catalogue, currentPlan, missionSelectionNeedsConfirmation, taskList, taskPurchase } from "./household.js?v=0.4.42";
import { previewMissionPlan } from "./mission.js?v=0.4.42";

import { workspacePager } from "./workspace-view.js?v=0.4.42";
import { categoryImage, formatNumber } from "./ui.js?v=0.4.42";
import { taskPlanActions } from "./task-actions-view.js?v=0.4.42";

function previewItems(summary, state = null) {
  if (!summary.items.length) {
    return renderTemplate("mission-preview-items-mission-empty");
  }
  const plan = state ? currentPlan(state) : [];
  const tasks = state ? taskList(state) : [];
  return renderTemplate(
    "mission-preview-items-mission-preview-list",
    (root) => {
      replaceContent(
        root,
        '[data-view="mission-preview-list"]',
        summary.items
          .map((item) => {
            const task = tasks.find((entry) => entry.id === item.taskId);
            const forecast = plan.find(
              (entry) => entry.forecast.category.id === item.categoryId,
            )?.forecast;
            return renderTemplate("mission-preview-items-li", (root) => {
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
                  ? renderTemplate("mission-preview-items-small", (root) => {
                      replaceText(
                        root,
                        '[data-view="small"]',
                        task?.manual ? "Your selection" : "Recommended",
                      );
                      replaceText(
                        root,
                        '[data-view="small-2"]',
                        formatNumber(forecast.need),
                      );
                      replaceText(root, '[data-view="unit"]', item.unit);
                    })
                  : "",
              );
              replaceText(root, '[data-view="strong"]', money(item.cost));
              replaceContent(
                root,
                '[data-view="li"]',
                state
                  ? renderTemplate(
                      "mission-preview-items-secondary",
                      (root) => {
                        root
                          .querySelector('[data-view="secondary"]')
                          .setAttribute("data-mission-edit", item.taskId);
                        setAttributes(
                          root,
                          '[data-view="secondary"]',
                          task ? {} : { disabled: "", "data-unavailable": "" },
                        );
                        replaceContent(root, '[data-view="task-plan-actions"]',
                          task ? taskPlanActions(task, { edit: false }) : "",
                        );
                      },
                    )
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
    },
  );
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
    return renderTemplate(
      "mission-review-preview-markup-warning-text",
      (root) => {
        replaceText(root, '[data-view="error"]', preview.error);
      },
    );
  }
  return `${changed ? renderTemplate("mission-review-preview-markup-field-hint-2") : ""}${previewItems(preview, state)}${
    changed
      ? renderTemplate("mission-review-preview-markup-field-hint", (root) => {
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
  return renderTemplate("mission-ready-panel", (root) => {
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
      reviewPreviewMarkup(
        preview,
        changed && !needsChecks,
        needsChecks ? null : state,
      ),
    );
    replaceContent(
      root,
      '[data-view="actions"]',
      needsChecks
        ? renderTemplate("mission-ready-panel-primary-5")
        : preview.error
          ? renderTemplate("mission-ready-panel-primary-4")
          : changed
            ? renderTemplate("mission-ready-panel-primary-3")
            : summary.items.length
              ? renderTemplate("mission-ready-panel-primary-2")
              : renderTemplate("mission-ready-panel-primary"),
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
    return renderTemplate("mission-outcome-actions-field-hint");
  }
  if (item.status === "unavailable") {
    return renderTemplate("mission-outcome-actions-text-button", (root) => {
      const button = root.querySelector('[data-view="text-button"]');
      button.setAttribute(needsConfirmation ? "data-edit-task" : "data-mission-available",
        needsConfirmation ? item.taskId : item.categoryId);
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
  const canRecord =
    item.status === "pending" && Boolean(item.taskId) && !selectionIssue;
  return renderTemplate("mission-outcome-actions", (root) => {
    root
      .querySelector('[data-view="primary"]')
      .setAttribute("data-complete-task", item.taskId);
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
        ? renderTemplate("mission-outcome-actions-secondary", (root) => {
            const button = root.querySelector('[data-view="secondary"]');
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
    replaceContent(root, '[data-view="task-plan-actions"]',
      task ? taskPlanActions(task, { edit: false, skip: false, restore: false }) : "",
    );
  });
}

function resultTable(summary, controls = false, state = null) {
  const tasks = controls ? taskList(state) : [];
  const products = controls ? catalogue(state) : [];
  return renderTemplate("mission-result-table-mission-table-wrap", (root) => {
    root
      .querySelector('[data-view="tbody"]')
      .setAttribute(
        "data-paged-list",
        controls ? "mission-purchases" : "mission-review",
      );
    replaceContent(
      root,
      '[data-view="tr"]',
      controls ? renderTemplate("mission-result-table-th") : "",
    );
    replaceContent(
      root,
      '[data-view="tbody-2"]',
      summary.items
        .map((item) => {
          const task = tasks.find((entry) => entry.id === item.taskId) ??
            (controls ? state.tasks.find((entry) => entry.id === item.taskId) : null);
          const needsConfirmation = controls && item.status !== "purchased" &&
            missionSelectionNeedsConfirmation(state, item.taskId);
          const savedSelection =
            controls &&
            item.status === "pending" &&
            task?.missionSelection?.missionId === state.mission.id;
          let selection = null;
          let selectionIssue = "";
          if (controls && item.status === "pending") {
            try {
              selection = taskPurchase(
                state,
                item.taskId,
                todayISO(),
                "mission",
              );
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
          return renderTemplate("mission-result-table-tr", (root) => {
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
                ? renderTemplate(
                    "mission-result-table-mission-current-choice",
                    (root) => {
                      replaceText(
                        root,
                        '[data-view="count"]',
                        currentTask.count,
                      );
                      replaceText(root, '[data-view="name"]', product.name);
                      replaceText(
                        root,
                        '[data-view="mission-current-choice"]',
                        money(selection.cost),
                      );
                      replaceText(root, '[data-view="date"]', currentTask.date);
                    },
                  )
                : "",
            );
            replaceContent(
              root,
              '[data-view="span-3"]',
              controls && (selectionIssue || (!savedSelection && task?.issue))
                ? renderTemplate(
                    "mission-result-table-warning-text",
                    (root) => {
                      replaceText(
                        root,
                        '[data-view="warning-text"]',
                        selectionIssue || task.issue,
                      );
                    },
                  )
                : "",
            );
            replaceText(root, '[data-view="span-4"]', outcomeLabel(item));
            replaceContent(
              root,
              '[data-view="td"]',
              item.actualQuantity > 0
                ? renderTemplate("mission-result-table-small", (root) => {
                    replaceText(
                      root,
                      '[data-view="small"]',
                      formatNumber(item.actualQuantity),
                    );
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
                ? renderTemplate("mission-result-table-td", (root) => {
                    replaceContent(
                      root,
                      '[data-view="td"]',
                      outcomeActions(item, task, selectionIssue, needsConfirmation),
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
      workspacePager(
        controls ? "mission-purchases" : "mission-review",
        "Shopping list pagination",
      ),
    );
  });
}

function completedPanel(summary) {
  return renderTemplate("mission-completed-panel", (root) => {
    replaceText(root, '[data-view="value"]', money(summary.plannedCost));
    replaceText(root, '[data-view="value-2"]', money(summary.actualCost));
    replaceText(
      root,
      '[data-view="unavailable-count"]',
      summary.unavailableCount,
    );
    replaceContent(
      root,
      '[data-view="panel"]',
      summary.items.length
        ? resultTable(summary)
        : renderTemplate("mission-completed-panel-p"),
    );
  });
}

function shoppingPanel(summary, full = false, state = null) {
  return renderTemplate("mission-shopping-panel", (root) => {
    replaceText(root, '[data-view="purchased-count"]', summary.purchasedCount);
    replaceText(root, '[data-view="pending-count"]', summary.pendingCount);
    replaceText(
      root,
      '[data-view="mission-actual-total"]',
      money(summary.actualCost),
    );
    replaceContent(
      root,
      '[data-view="panel"]',
      full ? resultTable(summary, true, state) : "",
    );
    replaceContent(
      root,
      '[data-view="actions"]',
      summary.canFinish
        ? renderTemplate("mission-shopping-panel-primary-2")
        : !full
          ? renderTemplate("mission-shopping-panel-primary")
          : "",
    );
  });
}

export function reviewPanel(state, summary) {
  if (summary.stage === "idle") {
    return renderTemplate("mission-review-panel-2");
  }
  if (summary.stage === "checking") {
    return renderTemplate("mission-review-panel", (root) => {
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
