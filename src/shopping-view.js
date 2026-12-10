import { renderMissionSetup } from "./mission-view.js";
import { renderTemplate } from "./dom.js";

export function taskActions(task) {
  return renderTemplate(
    task.status === "completed" ? "task-purchased" : "task-open-shop",
  );
}

export function taskDialog() {
  return renderTemplate("task-dialog");
}

export function renderShopping(state) {
  return renderMissionSetup(state) + taskDialog();
}
