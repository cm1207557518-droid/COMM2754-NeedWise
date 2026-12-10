import { readFileSync, readdirSync } from "node:fs";
import { JSDOM } from "jsdom";

const folder = new URL("../html/", import.meta.url);
const templates = readdirSync(folder)
  .filter((name) => name !== "index.html" && name.endsWith(".html"))
  .sort()
  .map((name) => readFileSync(new URL(name, folder), "utf8"))
  .join("\n");
globalThis.document = new JSDOM(`<body>${templates}</body>`).window.document;
