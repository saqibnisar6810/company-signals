#!/usr/bin/env node
// Makes a self-contained folder per tool in .deploy/<name>, ready for `apify push`.
// Apify builds each tool from its own folder, so the shared core is bundled in with esbuild
// and only the apify runtime stays an npm dependency.
import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const only = process.argv.slice(2);
const actorsDir = join(root, 'actors');
const names = readdirSync(actorsDir).filter((n) => existsSync(join(actorsDir, n, '.actor', 'actor.json')));
const targets = only.length ? names.filter((n) => only.includes(n)) : names;
if (!targets.length) {
  console.error(`No tools matched ${only.join(', ')}. Known: ${names.join(', ')}`);
  process.exit(1);
}

for (const name of targets) {
  const src = join(actorsDir, name);
  const out = join(root, '.deploy', name);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });

  await build({
    entryPoints: [join(src, 'src', 'main.ts')],
    outfile: join(out, 'main.js'),
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'esm',
    external: ['apify'],
    sourcemap: false,
    legalComments: 'none',
    logLevel: 'warning',
  });

  cpSync(join(src, '.actor'), join(out, '.actor'), { recursive: true });
  cpSync(join(src, 'README.md'), join(out, 'README.md'));
  const pkg = JSON.parse(readFileSync(join(src, 'package.json'), 'utf8'));
  writeFileSync(
    join(out, 'package.json'),
    JSON.stringify(
      {
        name,
        version: pkg.version,
        private: true,
        type: 'module',
        scripts: { start: 'node main.js' },
        dependencies: { apify: pkg.dependencies.apify },
      },
      null,
      2,
    ) + '\n',
  );
  console.log(`staged ${name} -> .deploy/${name}`);
}
