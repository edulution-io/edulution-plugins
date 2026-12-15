#!/usr/bin/env node
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { CATALOG_TYPE, assertCatalogPath } from './build-catalog.mjs';

export const catalogFiles = (catalog) => {
  const files = catalog?.files;
  if (catalog?.type !== CATALOG_TYPE || typeof files !== 'object' || files === null || Array.isArray(files)) {
    throw new Error('not a plugin catalog');
  }
  for (const [catalogPath, contents] of Object.entries(files)) {
    assertCatalogPath(catalogPath);
    if (typeof contents !== 'string') {
      throw new Error(`contents of ${catalogPath} are not a string`);
    }
  }
  return new Map(Object.entries(files));
};

const unifiedDiff = (workDirectory, oldLabel, oldContents, newLabel, newContents) => {
  const oldFile = join(workDirectory, 'old');
  const newFile = join(workDirectory, 'new');
  writeFileSync(oldFile, oldContents);
  writeFileSync(newFile, newContents);
  const result = spawnSync('diff', ['-u', '--text', '--label', oldLabel, '--label', newLabel, oldFile, newFile], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.status !== 0 && result.status !== 1) {
    throw new Error(`diff failed: ${result.error?.message ?? result.stderr}`);
  }
  return result.stdout;
};

// Compares entry by entry, so an added or removed empty file still shows up as a change.
export const diffCatalogs = (previousFiles, nextFiles) => {
  const changes = [...new Set([...previousFiles.keys(), ...nextFiles.keys()])]
    .sort((a, b) => (a < b ? -1 : 1))
    .flatMap((catalogPath) => {
      const before = previousFiles.get(catalogPath);
      const after = nextFiles.get(catalogPath);
      if (before === after) return [];
      if (before === undefined) return [{ kind: 'added', catalogPath, before: '', after }];
      if (after === undefined) return [{ kind: 'removed', catalogPath, before, after: '' }];
      return [{ kind: 'changed', catalogPath, before, after }];
    });
  if (changes.length === 0) return '';

  const byteLength = (contents) => Buffer.byteLength(contents, 'utf8');
  const listing = changes.map(({ kind, catalogPath, before, after }) => {
    const size = kind === 'removed' ? byteLength(before) : byteLength(after);
    return `${kind.padEnd(7)} ${catalogPath} (${size} bytes)\n`;
  });

  const workDirectory = mkdtempSync(join(tmpdir(), 'catalog-diff-'));
  try {
    const diffs = changes.map(({ kind, catalogPath, before, after }) =>
      unifiedDiff(
        workDirectory,
        kind === 'added' ? '/dev/null' : `a/${catalogPath}`,
        before,
        kind === 'removed' ? '/dev/null' : `b/${catalogPath}`,
        after,
      ),
    );
    return `${listing.join('')}\n${diffs.join('')}`;
  } finally {
    rmSync(workDirectory, { recursive: true, force: true });
  }
};

const readCatalogFiles = (catalogFile) => catalogFiles(JSON.parse(readFileSync(catalogFile, 'utf8')));

const main = () => {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { previous: { type: 'string' } },
  });
  if (positionals.length !== 1) {
    throw new Error('usage: diff-catalogs.mjs [--previous <catalog.json>] <catalog.json>');
  }
  const previousFiles = values.previous ? readCatalogFiles(values.previous) : new Map();
  process.stdout.write(diffCatalogs(previousFiles, readCatalogFiles(positionals[0])));
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
