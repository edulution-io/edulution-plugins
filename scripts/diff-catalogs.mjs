#!/usr/bin/env node
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import {
  CATALOG_TYPE,
  INVISIBLE_CHARACTER,
  assertCatalogContents,
  assertCatalogPath,
  codePointName,
  isInvokedAsScript,
} from './build-catalog.mjs';

export const FOLD_WIDTH = 120;
export const CONTINUATION_MARK = '↪';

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
    assertCatalogContents(catalogPath, contents);
  }
  return new Map(Object.entries(files));
};

// The job summary's <pre> does not wrap, so a long line could carry content past the visible edge.
export const renderLine = (line) => {
  const characters = [...line.replace(INVISIBLE_CHARACTER, (character) => `[${codePointName(character)}]`)];
  if (characters.length <= FOLD_WIDTH) return [characters.join('')];

  const marker = '+- '.includes(characters[0]) ? characters[0] : '';
  const rendered = [characters.slice(0, FOLD_WIDTH).join('')];
  for (let start = FOLD_WIDTH; start < characters.length; start += FOLD_WIDTH) {
    rendered.push(`${marker}${CONTINUATION_MARK}${characters.slice(start, start + FOLD_WIDTH).join('')}`);
  }
  return rendered;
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

const describeChanges = (changes) => {
  if (changes.length === 0) return '0 changes';
  const count = (kind) => changes.filter((change) => change.kind === kind).length;
  const noun = changes.length === 1 ? 'change' : 'changes';
  return `${changes.length} ${noun}: ${count('added')} added, ${count('removed')} removed, ${count('changed')} changed`;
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

  const lines = [describeChanges(changes)];
  if (changes.length === 0) return `${lines[0]}\n`;

  for (const { kind, catalogPath, before, after } of changes) {
    const size = Buffer.byteLength(kind === 'removed' ? before : after, 'utf8');
    lines.push(`${kind.padEnd(7)} ${catalogPath} (${size} bytes)`);
  }
  lines.push('');

  const workDirectory = mkdtempSync(join(tmpdir(), 'catalog-diff-'));
  try {
    for (const { kind, catalogPath, before, after } of changes) {
      const oldLabel = kind === 'added' ? '/dev/null' : `a/${catalogPath}`;
      const newLabel = kind === 'removed' ? '/dev/null' : `b/${catalogPath}`;
      const diff = unifiedDiff(workDirectory, oldLabel, before, newLabel, after);
      lines.push(...diff.split('\n').slice(0, -1));
    }
  } finally {
    rmSync(workDirectory, { recursive: true, force: true });
  }
  return `${lines.flatMap(renderLine).join('\n')}\n`;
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

if (isInvokedAsScript(import.meta.url)) {
  main();
}
