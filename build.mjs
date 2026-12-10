import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const projectFolder = fileURLToPath(new URL(".", import.meta.url));
const packageInfo = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
);

// Source files are ordinary JavaScript. Check syntax, then copy them for Pages.
// Every published module gets one release version to avoid mixed cached files.
for (const name of readdirSync(new URL("./src/", import.meta.url))) {
  if (!name.endsWith(".js")) continue;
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

const indexFile = new URL("./docs/index.html", import.meta.url);
const html = readFileSync(indexFile, "utf8");
writeFileSync(
  indexFile,
  html.replace(
    /(\.\/styles\.css|\.\/workspace\.css|\.\/assets\/app\.js)(?:\?v=[^"']*)?/g,
    `$1?v=${packageInfo.version}`,
  ),
);
