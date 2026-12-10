import { renderMissionSetup } from "./mission-view.js?v=0.4.33";
import { renderTemplate } from "./dom.js?v=0.4.33";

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
