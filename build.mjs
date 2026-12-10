import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync, unlinkSync } from "node:fs";
import { fileURLToPath } from "node:url";

const projectFolder = fileURLToPath(new URL(".", import.meta.url));
const packageInfo = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
);

// Source files are ordinary JavaScript. Check syntax, then copy them for Pages.
// Every published module gets one release version to avoid mixed cached files.
const sourceFiles = readdirSync(new URL("./src/", import.meta.url)).filter(
  (name) => name.endsWith(".js"),
);
for (const name of readdirSync(new URL("./docs/assets/", import.meta.url))) {
  if (name.endsWith(".js") && !sourceFiles.includes(name))
    unlinkSync(new URL(`./docs/assets/${name}`, import.meta.url));
}
for (const name of sourceFiles) {
  execFileSync(process.execPath, ["--check", `src/${name}`], {
    cwd: projectFolder,
    stdio: "inherit",
  });
  const source = readFileSync(
    new URL(`./src/${name}`, import.meta.url),
    "utf8",
  );
  const versioned = source.replace(
    /(from\s+['"])(\.\/[^'"]+\.js)(['"])/g,
    `$1$2?v=${packageInfo.version}$3`,
  );
  writeFileSync(new URL(`./docs/assets/${name}`, import.meta.url), versioned);
}

// HTML owns the page structure. Templates are inert until a view clones them.
const templates = readdirSync(new URL("./html/", import.meta.url))
  .filter((name) => name.endsWith(".html") && name !== "index.html")
  .sort()
  .map((name) =>
    readFileSync(new URL(`./html/${name}`, import.meta.url), "utf8"),
  )
  .join("\n");
const indexFile = new URL("./docs/index.html", import.meta.url);
const html = readFileSync(
  new URL("./html/index.html", import.meta.url),
  "utf8",
).replace("<!-- Page templates are inserted here by build.mjs. -->", templates);
writeFileSync(
  indexFile,
  html.replace(
    /(\.\/styles\.css|\.\/workspace\.css|\.\/assets\/app\.js)(?:\?v=[^"']*)?/g,
    `$1?v=${packageInfo.version}`,
  ),
);

// Preserve cascade order while keeping source styles in readable groups.
const styles = ["base", "shell", "components", "responsive", "pages", "about"]
  .map((name) =>
    readFileSync(new URL(`./css/${name}.css`, import.meta.url), "utf8"),
  )
  .join("\n");
writeFileSync(new URL("./docs/styles.css", import.meta.url), styles);
writeFileSync(
  new URL("./docs/workspace.css", import.meta.url),
  readFileSync(new URL("./css/workspace.css", import.meta.url), "utf8"),
);
