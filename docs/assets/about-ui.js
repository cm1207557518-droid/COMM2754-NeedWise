import { renderTemplate } from "./dom.js?v=0.4.35";

export function installAbout(app) {
  const button = document.getElementById("aboutNeedWise");
  document.body.insertAdjacentHTML("beforeend", renderTemplate("about-dialog"));
  const dialog = document.getElementById("aboutDialog");

  button.addEventListener("click", () => {
    if (!app.canOpen() || document.querySelector("dialog[open]")) return;
    // The native modal owns focus, not the mobile navigation underneath it.
    app.menu(false, false);
    dialog.showModal();
  });

  dialog.querySelector("[data-about-close]").addEventListener("click", () => {
    dialog.close();
  });

  dialog.addEventListener("close", () => {
    // Reopen the menu on small screens so the original button is visible.
    app.menu(window.innerWidth <= 850, false);
    button.focus({ preventScroll: true });
  });
}
