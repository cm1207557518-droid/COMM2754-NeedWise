import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const projectFolder = fileURLToPath(new URL('.', import.meta.url));
const compiler = fileURLToPath(new URL('./node_modules/typescript/bin/tsc', import.meta.url));
const packageInfo = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

execFileSync(process.execPath, [compiler, '-p', 'tsconfig.json'], {
  cwd: projectFolder,
  stdio: 'inherit',
});

// Give every module the same version so a release cannot mix old and new files.
const assetsFolder = new URL('./docs/assets/', import.meta.url);
for (const name of readdirSync(assetsFolder)) {
  if (!name.endsWith('.js')) continue;
  const file = new URL(name, assetsFolder);
  const source = readFileSync(file, 'utf8');
  const versioned = source.replace(
    /(from\s+['"])(\.\/[^'"]+\.js)(['"])/g,
    `$1$2?v=${packageInfo.version}$3`,
  );
  writeFileSync(file, versioned);
}

const indexFile = new URL('./docs/index.html', import.meta.url);
const html = readFileSync(indexFile, 'utf8');
writeFileSync(indexFile, html.replace(
  /(\.\/styles\.css|\.\/assets\/app\.js)(?:\?v=[^"']*)?/g,
  `$1?v=${packageInfo.version}`,
));
