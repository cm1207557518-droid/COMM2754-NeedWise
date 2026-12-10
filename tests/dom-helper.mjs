import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { setImmediate as tick } from "node:timers/promises";
import { JSDOM, VirtualConsole } from "jsdom";
import { IDBFactory } from "fake-indexeddb";

// Run each published ES module in its own scope. This tests browser-facing DOM
// behaviour without pretending to test native rendering, a camera or layout.
const html = await readFile(
  new URL("../docs/index.html", import.meta.url),
  "utf8",
);

function bindings(source) {
  return source
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [original, local] = part.split(/\s+as\s+/);
      return local ? `${original}: ${local}` : original;
    })
    .join(", ");
}

async function pageSource() {
  const compiled = [];
  const loaded = new Set();
  const loading = new Set();
  async function compileModule(name) {
    if (loaded.has(name)) return;
    assert.equal(
      loading.has(name),
      false,
      `Circular module dependency in ${name}`,
    );
    loading.add(name);
    let script = await readFile(
      new URL(`../docs/assets/${name}.js`, import.meta.url),
      "utf8",
    );
    const dependencies = [
      ...script.matchAll(
        /^(?:import|export)\s*\{[^}]+\}\s*from\s*['"]\.\/([^'"]+)['"];?/gm,
      ),
    ];
    for (const dependency of dependencies)
      await compileModule(dependency[1].split(".js")[0]);
    const exports = [];
    script = script.replace(
      /^import\s*\{([^}]+)\}\s*from\s*['"]\.\/([^'"]+)['"];?/gm,
      (_, names, path) =>
        `const { ${bindings(names)} } = __modules[${JSON.stringify(path.split(".js")[0])}];`,
    );
    script = script.replace(
      /^export\s*\{([^}]+)\}\s*from\s*['"]\.\/([^'"]+)['"];?/gm,
      (_, names, path) => {
        const list = names
          .split(",")
          .map((part) => part.trim())
          .filter(Boolean);
        for (const part of list) {
          const [original, alias] = part.split(/\s+as\s+/);
          exports.push(
            `${JSON.stringify(alias || original)}: __modules[${JSON.stringify(path.split(".js")[0])}][${JSON.stringify(original)}]`,
          );
        }
        return "";
      },
    );
    script = script.replace(/^export\s*\{([^}]+)\};?/gm, (_, names) => {
      for (const part of names
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean)) {
        const [original, alias] = part.split(/\s+as\s+/);
        exports.push(`${JSON.stringify(alias || original)}: ${original}`);
      }
      return "";
    });
    script = script.replace(
      /^export\s+(?:(async)\s+)?(function|const|let|class)\s+(\w+)/gm,
      (_, asynchronous, kind, identifier) => {
        exports.push(identifier);
        return `${asynchronous ? "async " : ""}${kind} ${identifier}`;
      },
    );
    assert.doesNotMatch(
      script,
      /^\s*(?:import|export)\s/m,
      `Unhandled module syntax in ${name}`,
    );
    compiled.push(
      `__modules[${JSON.stringify(name)}] = await (async () => {\n${script}\nreturn { ${exports.join(", ")} };\n})();`,
    );
    loaded.add(name);
    loading.delete(name);
  }
  await compileModule("app");
  return `(async () => { const __modules = Object.create(null);\n${compiled.join("\n")}\n})()`;
}

const source = await pageSource();

export async function until(predicate, description, timeout = 4000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await tick();
  }
  assert.fail(`Timed out waiting for ${description}`);
}

export async function prepareShop(ui, shopping = false) {
  ui.get("#missionTab-date").click();
  if (ui.document.querySelector("#missionForm")) {
    ui.submit("#missionForm");
    await ui.settled();
  }
  ui.get("#missionTab-checks").click();
  while (ui.document.querySelector("[data-mission-confirm]")) {
    ui.get("[data-mission-confirm]").click();
    await ui.settled();
  }
  ui.get('#missionPanel-checks [data-mission-action="prepare"]').click();
  await ui.settled();
  if (shopping) {
    ui.get('[data-mission-action="shop"]').click();
    await ui.settled();
  }
}

export async function rawState(factory, ...write) {
  return new Promise((resolve, reject) => {
    const request = factory.open("needwise-v01");
    request.onupgradeneeded = () => request.result.createObjectStore("state");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      const tx = database.transaction(
        "state",
        write.length ? "readwrite" : "readonly",
      );
      const store = tx.objectStore("state");
      const operation = write.length
        ? store.put(write[0], "household")
        : store.get("household");
      tx.oncomplete = () => {
        database.close();
        resolve(operation.result);
      };
      tx.onabort = () => {
        database.close();
        reject(tx.error);
      };
    };
  });
}

export async function mount(
  t,
  factory = new IDBFactory(),
  hash = "#dashboard",
  setup,
) {
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on("jsdomError", (error) => errors.push(error));
  const dom = new JSDOM(html, {
    url: `https://needwise.test/${hash}`,
    runScripts: "outside-only",
    virtualConsole,
  });
  const { window } = dom;
  const { document } = window;
  Object.assign(window, {
    structuredClone,
    TextEncoder,
    Blob,
    indexedDB: factory,
    BroadcastChannel: undefined,
  });
  window.scrollTo = () => {};
  window.confirm = () => true;
  window.matchMedia = (query) => ({ matches: false, media: query });
  window.HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  window.HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
  const blobs = new Map();
  const downloads = [];
  window.URL.createObjectURL = (blob) => {
    const url = `blob:https://needwise.test/${blobs.size}`;
    blobs.set(url, blob);
    return url;
  };
  window.URL.revokeObjectURL = (url) => blobs.delete(url);
  document.addEventListener(
    "click",
    (event) => {
      const anchor = event.target.closest("a[download]");
      if (!anchor) return;
      event.preventDefault();
      downloads.push({ name: anchor.download, blob: blobs.get(anchor.href) });
    },
    true,
  );
  if (setup) await setup(window);
  await window.eval(source);
  t.after(() => {
    window.close();
    assert.deepEqual(errors, [], "DOM execution errors");
  });
  const get = (selector) => {
    const element = document.querySelector(selector);
    assert.ok(element, `Expected DOM element ${selector}`);
    return element;
  };
  const change = (selector, value) => {
    const element = get(selector);
    if (element.type === "checkbox") element.checked = Boolean(value);
    else element.value = String(value);
    element.dispatchEvent(new window.Event("input", { bubbles: true }));
    element.dispatchEvent(new window.Event("change", { bubbles: true }));
  };
  const fill = (name, value, form = "#inventoryForm") =>
    change(`${form} [name="${name}"]`, value);
  const submit = (form = "#inventoryForm") =>
    get(`${form} button[type="submit"]`).click();
  const settled = () =>
    until(
      () => get("#content").getAttribute("aria-busy") === "false",
      "save transaction completion",
    );
  const status = () => get("#status").textContent;
  const nav = (page) => {
    if (page === "shop-setup") page = "shopping";
    document.querySelector('dialog.capture-dialog[open] [data-close-capture]')?.click();
    if (page === "assistant") page = "dashboard";
    if (page === "lookup") {
      get('[data-page="lookup"]').click();
      get('[data-open-capture="barcode"]').click();
    } else if (page === "lab") {
      get('[data-page="about"]').click();
      get('[data-go="lab"]').click();
    } else get(`[data-page="${page}"]`).click();
  };
  const quick = (id, action = "recount") => {
    const dialog = get("#quickStockDialog");
    const current = get('#quickStockForm [name="categoryId"]').value;
    if (!dialog.open || current !== id)
      get(`[data-stock-row="${id}"] [data-quick-stock="${id}"]`).click();
    assert.equal(dialog.open, true, "The row Update button opens the stock dialog");
    const mode = action === "purchase" ? "bought" : action;
    if (get('#quickStockForm [name="action"]').value !== mode)
      change('#quickStockForm [name="action"]', mode);
  };
  const advanced = (id, action) => {
    quick(id);
    const more = get("#quickStockDialog .quick-stock-advanced");
    if (!more.open) get("#quickStockDialog .quick-stock-advanced > summary").click();
    assert.equal(more.open, true, "More options is expanded before choosing an action");
    get(`#quickStockDialog [data-${action}="${id}"]`).click();
  };
  const edit = (id) => {
    advanced(id, "edit");
    assert.equal(get("#quickStockDialog").open, false);
    assert.equal(get("#inventoryDialog").open, true);
  };
  const record = (id) => {
    advanced(id, "record");
    assert.equal(get("#quickStockDialog").open, false);
    assert.equal(get("#recordDialog").open, true);
  };
  const deleteItem = (id) => advanced(id, "delete-item");
  const focus = () => window.dispatchEvent(new window.Event("focus"));
  return {
    window,
    document,
    factory,
    get,
    change,
    fill,
    submit,
    settled,
    status,
    nav,
    quick,
    edit,
    record,
    deleteItem,
    focus,
    downloads,
  };
}
