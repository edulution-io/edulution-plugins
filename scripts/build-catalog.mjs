#!/usr/bin/env node
import { lstatSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

export const CATALOG_TYPE = 'edulution-plugin-catalog';
export const CATALOG_SCHEMA_VERSION = 1;
export const CATALOG_REPOSITORY = 'edulution-io/edulution-plugins';
export const CATALOG_FILE_EXTENSION = '.yml';

const COMMIT_PATTERN = /^[0-9a-f]{40}$/;
const CATALOG_PATH_PATTERN = /^(?:[A-Za-z0-9_][A-Za-z0-9._-]*\/)*[A-Za-z0-9_][A-Za-z0-9._-]*\.yml$/;
const utf8Decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

export const assertCatalogPath = (catalogPath) => {
  if (!CATALOG_PATH_PATTERN.test(catalogPath)) {
    throw new Error(`unexpected catalog path ${JSON.stringify(catalogPath)}`);
  }
};

// A symlink would put content in the catalog that the reviewed diff shows elsewhere, or drop it silently.
const listFiles = (directory) =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = join(directory, entry.name);
    if (entry.isDirectory()) return listFiles(entryPath);
    if (entry.isFile()) return [entryPath];
    throw new Error(`${entryPath} is neither a regular file nor a directory`);
  });

export const collectCatalogFiles = (appsDirectory) => {
  if (!lstatSync(appsDirectory).isDirectory()) {
    throw new Error(`${appsDirectory} is not a directory`);
  }
  return Object.fromEntries(
    listFiles(appsDirectory)
      .filter((filePath) => filePath.endsWith(CATALOG_FILE_EXTENSION))
      .map((filePath) => [relative(appsDirectory, filePath).split(sep).join('/'), filePath])
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([catalogPath, filePath]) => {
        assertCatalogPath(catalogPath);
        return [catalogPath, utf8Decoder.decode(readFileSync(filePath))];
      }),
  );
};

export const buildCatalog = ({ files, version, commit, createdAt }) => {
  if (!Number.isSafeInteger(version) || version < 1) {
    throw new Error(`version must be a positive integer, got ${version}`);
  }
  if (!COMMIT_PATTERN.test(commit)) {
    throw new Error(`commit must be a full 40-character lowercase SHA, got ${commit}`);
  }
  if (Object.keys(files).length === 0) {
    throw new Error('catalog would contain no files');
  }

  return {
    type: CATALOG_TYPE,
    schemaVersion: CATALOG_SCHEMA_VERSION,
    repository: CATALOG_REPOSITORY,
    version,
    commit,
    createdAt,
    files,
  };
};

export const serializeCatalog = (catalog) => `${JSON.stringify(catalog, null, 2)}\n`;

const main = () => {
  const { values } = parseArgs({
    options: {
      apps: { type: 'string', default: 'apps' },
      version: { type: 'string' },
      commit: { type: 'string' },
      'created-at': { type: 'string' },
      out: { type: 'string', default: 'catalog.json' },
    },
  });

  const catalog = buildCatalog({
    files: collectCatalogFiles(values.apps),
    version: Number(values.version),
    commit: values.commit ?? '',
    createdAt: values['created-at'] ?? new Date().toISOString(),
  });

  writeFileSync(values.out, serializeCatalog(catalog));
  process.stdout.write(`Wrote ${values.out}: version ${catalog.version}, ${Object.keys(catalog.files).length} files\n`);
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
