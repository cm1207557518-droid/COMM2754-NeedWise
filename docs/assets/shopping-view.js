import { renderMissionSetup } from "./mission-view.js?v=0.4.31";

export function taskActions(task) {
  if (task.status === "completed") return '<span class="pill">Purchased</span>';
  return '<button class="secondary" type="button" data-go="shopping">Open in Shop</button>';
}

export function taskDialog() {
  return /* HTML */ `<dialog id="taskDialog" aria-labelledby="taskTitle">
    <form id="taskForm">
      <h2 id="taskTitle">Compare &amp; change</h2>
      <input type="hidden" name="taskId" />
      <input type="hidden" name="taskAction" value="edit" />
      <fieldset id="taskEditFields">
        <input type="hidden" name="productId" />
        <div class="formgrid">
          <label>Pack count<input name="count" type="number" min="1" max="100" required /></label>
          <label>Planned date<input name="date" type="date" required /></label>
        </div>
        <div id="taskProducts"></div>
      </fieldset>
      <div id="taskPreview"></div>
      <div class="actions">
        <button class="primary" type="submit" id="taskApply">Save selection</button>
        <button class="secondary" type="button" data-close>Cancel</button>
      </div>
    </form>
  </dialog>`;
}

export function renderShopping(state) {
  return renderMissionSetup(state) + taskDialog();
}
