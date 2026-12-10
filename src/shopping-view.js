import { renderMissionSetup } from "./mission-view.js";
import { renderTemplate } from "./dom.js";

export { taskActions } from "./task-actions-view.js";

export function taskDialog() {
  return renderTemplate("task-dialog");
}

export function renderShopping(state) {
  return renderMissionSetup(state) + taskDialog();
}
