import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { extractCatalog } from './extract-catalog.mjs';

const catalogWith = (files) => ({ type: 'edulution-plugin-catalog', files });
const newDirectory = () => join(mkdtempSync(join(tmpdir(), 'catalog-extract-')), 'out');

test('writes every file under its catalog path, byte for byte', () => {
  const directory = newDirectory();

  extractCatalog(catalogWith({ 'mail/edulution-mail/mail.yml': '﻿http: {}\r\n', 'a/b.yml': 'x' }), directory);

  assert.equal(readFileSync(join(directory, 'mail', 'edulution-mail', 'mail.yml'), 'utf8'), '﻿http: {}\r\n');
  assert.equal(readFileSync(join(directory, 'a', 'b.yml'), 'utf8'), 'x');
});

test('refuses paths that would leave the directory or hide a file', () => {
  for (const catalogPath of ['../x.yml', 'a/../../x.yml', '/etc/x.yml', 'a\\x.yml', '.hidden/x.yml', 'a/x.json', '']) {
    assert.throws(() => extractCatalog(catalogWith({ [catalogPath]: 'x' }), newDirectory()), /unexpected catalog path/);
  }
});

test('refuses contents that are not a string', () => {
  assert.throws(() => extractCatalog(catalogWith({ 'a/b.yml': 1 }), newDirectory()), /not a string/);
});

test('refuses anything but a plugin catalog', () => {
  for (const catalog of [null, {}, { type: 'other', files: {} }, catalogWith(['a/b.yml'])]) {
    assert.throws(() => extractCatalog(catalog, newDirectory()), /not a plugin catalog/);
  }
});
