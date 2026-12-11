import { renderMissionSetup } from "./mission-view.js?v=0.4.40";
import { renderTemplate } from "./dom.js?v=0.4.40";

export { taskActions } from "./task-actions-view.js?v=0.4.40";

export function taskDialog() {
  return renderTemplate("task-dialog");
}

export function renderShopping(state) {
  return renderMissionSetup(state) + taskDialog();
}
