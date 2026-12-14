import { replaceContent, renderTemplate, replaceText, setAttributes } from "./dom.js";
import { todayISO } from "../engine.js";
import { taskList, taskPurchase } from "../household.js";
import { workspacePager } from "./workspace-view.js";

export function taskPlanActions(task, { edit = true, skip = true, restore = true } = {}) {
  if (task.status === "completed") return "";
  if (task.status === "cancelled") {
    return renderTemplate("task-restore", (root) => {
      setAttributes(root, "[data-restore-task]", { "data-restore-task": task.id });
    });
  }
  return renderTemplate("task-plan-actions", (root) => {
    replaceContent(
      root,
      '[data-view="edit"]',
      edit
        ? renderTemplate("task-edit", (root) => {
            setAttributes(root, "[data-edit-task]", { "data-edit-task": task.id });
          })
        : "",
    );
    setAttributes(root, "[data-postpone-task]", { "data-postpone-task": task.id });
    replaceContent(
      root,
      '[data-view="skip"]',
      skip
        ? renderTemplate("task-skip", (root) => {
            setAttributes(root, "[data-reject-task]", { "data-reject-task": task.id });
          })
        : "",
    );
    replaceContent(
      root,
      '[data-view="restore"]',
      restore && (task.manual || task.issue)
        ? taskPlanActions({ ...task, status: "cancelled" })
        : "",
    );
  });
}

export function taskActions(task, state = null) {
  if (task.status === "completed") return renderTemplate("task-purchased");
  const missionItem =
    state?.mission?.stage !== "completed"
      ? state?.mission?.plan?.find((item) => item.taskId === task.id)
      : null;
  const source = missionItem ? "mission" : "task";
  const shoppingItem = missionItem && state.mission.stage === "shopping";
  const unavailable =
    shoppingItem && state.mission.unavailableCategoryIds.includes(task.categoryId);
  if (task.status === "cancelled" && !unavailable) return taskPlanActions(task);
  let canRecord = !task.issue;
  if (state) {
    try {
      taskPurchase(state, task.id, todayISO(), source);
      canRecord = true;
    } catch {
      canRecord = false;
    }
  }
  return renderTemplate("task-actions", (root) => {
    replaceContent(
      root,
      '[data-view="plan"]',
      unavailable
        ? ""
        : taskPlanActions(task, {
            skip: !shoppingItem,
            restore: !shoppingItem,
          }),
    );
    replaceContent(
      root,
      '[data-view="skip"]',
      shoppingItem && !unavailable
        ? renderTemplate("task-mission-skip", (root) => {
            setAttributes(root, "[data-mission-unavailable]", {
              "data-mission-unavailable": task.categoryId,
            });
          })
        : "",
    );
    replaceContent(
      root,
      '[data-view="purchase"]',
      unavailable
        ? renderTemplate("shop-restore-item", (root) => {
            setAttributes(root, "[data-mission-available]", {
              "data-mission-available": task.categoryId,
            });
          })
        : renderTemplate("task-purchase", (root) => {
            setAttributes(root, "[data-complete-task]", {
              "data-complete-task": task.id,
              "data-purchase-source": source,
              ...(canRecord ? {} : { disabled: "", "data-unavailable": "" }),
            });
          }),
    );
    replaceContent(
      root,
      '[data-view="shop"]',
      renderTemplate("task-open-shop", (root) => {
        setAttributes(root, "[data-go]", { "data-task-id": task.id });
      }),
    );
  });
}

export function renderSkippedTasks(state) {
  const tasks = taskList(state).filter(
    (task) =>
      task.status === "cancelled" &&
      !(
        state.mission?.stage === "shopping" &&
        state.mission.plan.some((item) => item.taskId === task.id)
      ),
  );
  if (!tasks.length) return "";
  return renderTemplate("task-skipped-list", (root) => {
    replaceContent(
      root,
      '[data-view="items"]',
      tasks
        .map((task) =>
          renderTemplate("task-skipped-item", (root) => {
            replaceText(
              root,
              '[data-view="name"]',
              state.categories.find((item) => item.id === task.categoryId)?.name || task.categoryId,
            );
            replaceText(root, '[data-view="date"]', task.date);
            replaceContent(root, '[data-view="actions"]', taskPlanActions(task));
          }),
        )
        .join(""),
    );
    replaceContent(
      root,
      '[data-view="pager"]',
      workspacePager("skipped-purchases", "Skipped purchases pagination"),
    );
  });
}
