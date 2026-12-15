import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catalogFiles, diffCatalogs } from './diff-catalogs.mjs';

const files = (entries) => new Map(Object.entries(entries));

test('reports nothing when the entries are identical', () => {
  assert.equal(diffCatalogs(files({ 'a/b.yml': 'x\n' }), files({ 'a/b.yml': 'x\n' })), '');
});

test('lists an added or removed empty file', () => {
  const added = diffCatalogs(files({}), files({ 'a/empty.yml': '' }));
  const removed = diffCatalogs(files({ 'a/empty.yml': '' }), files({}));

  assert.match(added, /^added +a\/empty\.yml \(0 bytes\)$/m);
  assert.match(removed, /^removed +a\/empty\.yml \(0 bytes\)$/m);
});

test('shows the contents when a file is replaced by a directory of the same name', () => {
  const output = diffCatalogs(files({ 'a/x.yml': 'old: 1\n' }), files({ 'a/x.yml/y.yml': 'privileged: true\n' }));

  assert.match(output, /^removed +a\/x\.yml /m);
  assert.match(output, /^-old: 1$/m);
  assert.match(output, /^added +a\/x\.yml\/y\.yml /m);
  assert.match(output, /^\+privileged: true$/m);
});

test('shows a unified diff of a changed file, including a CR', () => {
  const output = diffCatalogs(files({ 'a/b.yml': 'a: 1\n' }), files({ 'a/b.yml': 'a: 1\r\n' }));

  assert.match(output, /^changed +a\/b\.yml /m);
  assert.match(output, /^--- a\/a\/b\.yml$/m);
  assert.match(output, /^\+a: 1\r$/m);
});

test('refuses anything but a plugin catalog', () => {
  for (const catalog of [null, {}, { type: 'other', files: {} }, { type: 'edulution-plugin-catalog', files: ['a.yml'] }]) {
    assert.throws(() => catalogFiles(catalog), /not a plugin catalog/);
  }
});

test('refuses unexpected paths and non-string contents', () => {
  for (const catalogPath of ['../x.yml', '/etc/x.yml', 'a\\x.yml', '.hidden/x.yml', 'a/x.json', '']) {
    assert.throws(() => catalogFiles({ type: 'edulution-plugin-catalog', files: { [catalogPath]: 'x' } }), /unexpected catalog path/);
  }
  assert.throws(() => catalogFiles({ type: 'edulution-plugin-catalog', files: { 'a/b.yml': 1 } }), /not a string/);
});
