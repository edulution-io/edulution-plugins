#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { CATALOG_TYPE, assertCatalogPath } from './build-catalog.mjs';

export const extractCatalog = (catalog, directory) => {
  const files = catalog?.files;
  if (catalog?.type !== CATALOG_TYPE || typeof files !== 'object' || files === null || Array.isArray(files)) {
    throw new Error('not a plugin catalog');
  }

  mkdirSync(directory, { recursive: true });
  for (const [catalogPath, contents] of Object.entries(files)) {
    assertCatalogPath(catalogPath);
    if (typeof contents !== 'string') {
      throw new Error(`contents of ${catalogPath} are not a string`);
    }
    const filePath = join(directory, ...catalogPath.split('/'));
    mkdirSync(dirname(filePath), { recursive: true });
    writeFileSync(filePath, contents, { flag: 'wx' });
  }
};

const main = () => {
  const { positionals } = parseArgs({ allowPositionals: true });
  if (positionals.length !== 2) {
    throw new Error('usage: extract-catalog.mjs <catalog.json> <directory>');
  }
  const [catalogFile, directory] = positionals;
  extractCatalog(JSON.parse(readFileSync(catalogFile, 'utf8')), directory);
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
