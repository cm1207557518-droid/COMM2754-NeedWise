import { renderMissionSetup } from "./mission-view.js?v=0.4.35";
import { renderTemplate } from "./dom.js?v=0.4.35";

export { taskActions } from "./task-actions-view.js?v=0.4.35";

export function taskDialog() {
  return renderTemplate("task-dialog");
}

export function renderShopping(state) {
  return renderMissionSetup(state) + taskDialog();
}
