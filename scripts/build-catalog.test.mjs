import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildCatalog, collectCatalogFiles, serializeCatalog } from './build-catalog.mjs';

const COMMIT = 'd4e0aff1d4e0aff1d4e0aff1d4e0aff1d4e0aff1';

const createAppsDirectory = () => {
  const appsDirectory = mkdtempSync(join(tmpdir(), 'catalog-apps-'));
  mkdirSync(join(appsDirectory, 'mail', 'edulution-mail', 'sogo'), { recursive: true });
  mkdirSync(join(appsDirectory, 'filesharing', 'edulution-onlyoffice'), { recursive: true });
  writeFileSync(join(appsDirectory, 'mail', 'edulution-mail', 'docker-compose.yml'), 'services:\n  mail: {}\n');
  writeFileSync(join(appsDirectory, 'mail', 'edulution-mail', 'mail.yml'), '# version: v1.0\nhttp: {}\n');
  writeFileSync(join(appsDirectory, 'mail', 'edulution-mail', 'sogo', 'custom-theme.css'), 'body {}\n');
  writeFileSync(join(appsDirectory, 'filesharing', 'edulution-onlyoffice', 'docker-compose.yml'), 'services: {}\r\n');
  writeFileSync(join(appsDirectory, 'filesharing', 'edulution-onlyoffice', 'docker-compose.yml.template'), 'x\n');
  return appsDirectory;
};

test('collects only yml files, keyed by their path under apps, in sorted order', () => {
  const files = collectCatalogFiles(createAppsDirectory());

  assert.deepEqual(Object.keys(files), [
    'filesharing/edulution-onlyoffice/docker-compose.yml',
    'mail/edulution-mail/docker-compose.yml',
    'mail/edulution-mail/mail.yml',
  ]);
});

test('keeps file contents byte for byte, including CRLF', () => {
  const files = collectCatalogFiles(createAppsDirectory());

  assert.equal(files['filesharing/edulution-onlyoffice/docker-compose.yml'], 'services: {}\r\n');
});

test('keeps a byte order mark', () => {
  const appsDirectory = createAppsDirectory();
  writeFileSync(join(appsDirectory, 'mail', 'edulution-mail', 'mail.yml'), '﻿http: {}\n');

  assert.equal(collectCatalogFiles(appsDirectory)['mail/edulution-mail/mail.yml'], '﻿http: {}\n');
});

test('refuses a file that is not valid UTF-8', () => {
  const appsDirectory = createAppsDirectory();
  writeFileSync(join(appsDirectory, 'mail', 'edulution-mail', 'mail.yml'), Buffer.from([0xff, 0xfe, 0x00]));

  assert.throws(() => collectCatalogFiles(appsDirectory));
});

test('refuses a symlinked file', () => {
  const appsDirectory = createAppsDirectory();
  symlinkSync(join(appsDirectory, 'mail', 'edulution-mail', 'mail.yml'), join(appsDirectory, 'mail', 'linked.yml'));

  assert.throws(() => collectCatalogFiles(appsDirectory), /neither a regular file nor a directory/);
});

test('refuses a symlinked apps directory', () => {
  const linkedApps = join(mkdtempSync(join(tmpdir(), 'catalog-link-')), 'apps');
  symlinkSync(createAppsDirectory(), linkedApps);

  assert.throws(() => collectCatalogFiles(linkedApps), /not a directory/);
});

test('refuses a yml file whose path cannot be extracted safely', () => {
  const appsDirectory = createAppsDirectory();
  writeFileSync(join(appsDirectory, 'mail', 'edulution-mail', 'mail copy.yml'), 'x\n');

  assert.throws(() => collectCatalogFiles(appsDirectory), /unexpected catalog path/);
});

test('runs as a command from a path containing a space', () => {
  const scriptDirectory = mkdtempSync(join(tmpdir(), 'catalog script-'));
  const script = join(scriptDirectory, 'build-catalog.mjs');
  copyFileSync(fileURLToPath(new URL('./build-catalog.mjs', import.meta.url)), script);
  const out = join(scriptDirectory, 'catalog.json');

  execFileSync(process.execPath, [script, '--apps', createAppsDirectory(), '--version', '2', '--commit', COMMIT, '--out', out]);

  assert.equal(JSON.parse(readFileSync(out, 'utf8')).version, 2);
});

test('builds the catalog with its identifying fields', () => {
  const catalog = buildCatalog({ files: { 'a/b/docker-compose.yml': 'x' }, version: 3, commit: COMMIT, createdAt: 't' });

  assert.equal(
    serializeCatalog(catalog),
    `${JSON.stringify(
      {
        type: 'edulution-plugin-catalog',
        schemaVersion: 1,
        repository: 'edulution-io/edulution-plugins',
        version: 3,
        commit: COMMIT,
        createdAt: 't',
        files: { 'a/b/docker-compose.yml': 'x' },
      },
      null,
      2,
    )}\n`,
  );
});

test('rejects a version that is not a positive integer', () => {
  for (const version of [0, -1, 1.5, Number.NaN]) {
    assert.throws(() => buildCatalog({ files: { a: 'x' }, version, commit: COMMIT, createdAt: 't' }), /version/);
  }
});

test('rejects a short or uppercase commit', () => {
  for (const commit of ['d4e0aff', COMMIT.toUpperCase(), '']) {
    assert.throws(() => buildCatalog({ files: { a: 'x' }, version: 1, commit, createdAt: 't' }), /commit/);
  }
});

test('rejects an empty catalog', () => {
  assert.throws(() => buildCatalog({ files: {}, version: 1, commit: COMMIT, createdAt: 't' }), /no files/);
});
