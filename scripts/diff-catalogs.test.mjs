import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { FOLD_WIDTH, catalogFiles, diffCatalogs, renderLine } from './diff-catalogs.mjs';

const DIFF_SCRIPT = fileURLToPath(new URL('./diff-catalogs.mjs', import.meta.url));
const files = (entries) => new Map(Object.entries(entries));
const catalogWith = (entries) => ({ type: 'edulution-plugin-catalog', files: entries });

const writeCatalog = (entries) => {
  const file = join(mkdtempSync(join(tmpdir(), 'catalog-diff-cli-')), 'catalog.json');
  writeFileSync(file, JSON.stringify(catalogWith(entries)));
  return file;
};
const runDiff = (args) => execFileSync(process.execPath, [DIFF_SCRIPT, ...args], { encoding: 'utf8', stdio: 'pipe' });

test('reports zero changes when the entries are identical', () => {
  assert.equal(diffCatalogs(files({ 'a/b.yml': 'x\n' }), files({ 'a/b.yml': 'x\n' })), '0 changes\n');
});

test('starts with a count of every kind of change', () => {
  const output = diffCatalogs(
    files({ 'a/kept.yml': 'k\n', 'a/old.yml': 'o\n', 'a/edit.yml': '1\n' }),
    files({ 'a/kept.yml': 'k\n', 'a/new.yml': 'n\n', 'a/edit.yml': '2\n' }),
  );

  assert.equal(output.split('\n')[0], '3 changes: 1 added, 1 removed, 1 changed');
});

test('lists an added or removed empty file', () => {
  const added = diffCatalogs(files({}), files({ 'a/empty.yml': '' }));
  const removed = diffCatalogs(files({ 'a/empty.yml': '' }), files({}));

  assert.match(added, /^added +a\/empty\.yml \(0 bytes\)$/m);
  assert.match(removed, /^removed +a\/empty\.yml \(0 bytes\)$/m);
});

test('gives the size of a removed file from its previous contents', () => {
  assert.match(diffCatalogs(files({ 'a/gone.yml': 'abc\n' }), files({})), /^removed +a\/gone\.yml \(4 bytes\)$/m);
});

test('diffs added and removed files against /dev/null', () => {
  const added = diffCatalogs(files({}), files({ 'a/new.yml': 'n\n' }));
  const removed = diffCatalogs(files({ 'a/old.yml': 'o\n' }), files({}));

  assert.match(added, /^--- \/dev\/null\n\+\+\+ b\/a\/new\.yml$/m);
  assert.match(removed, /^--- a\/a\/old\.yml\n\+\+\+ \/dev\/null$/m);
});

test('lists changes in path order', () => {
  const output = diffCatalogs(files({}), files({ 'b/z.yml': 'z\n', 'a/y.yml': 'y\n', 'a/x.yml': 'x\n' }));
  const listed = output.split('\n').filter((line) => line.startsWith('added'));

  assert.deepEqual(listed.map((line) => line.split(/ +/)[1]), ['a/x.yml', 'a/y.yml', 'b/z.yml']);
});

test('shows the contents when a file is replaced by a directory of the same name', () => {
  const output = diffCatalogs(files({ 'a/x.yml': 'old: 1\n' }), files({ 'a/x.yml/y.yml': 'privileged: true\n' }));

  assert.match(output, /^removed +a\/x\.yml /m);
  assert.match(output, /^-old: 1$/m);
  assert.match(output, /^added +a\/x\.yml\/y\.yml /m);
  assert.match(output, /^\+privileged: true$/m);
});

test('diffs contents as text and shows invisible characters', () => {
  const output = diffCatalogs(files({ 'a/b.yml': 'a\n' }), files({ 'a/b.yml': 'a\u0000b\n' }));

  assert.match(output, /^\+a\[U\+0000\]b$/m);
  assert.doesNotMatch(output, /Binary files/);
});

test('fails when diff cannot run', (context) => {
  const path = process.env.PATH;
  process.env.PATH = '';
  context.after(() => {
    process.env.PATH = path;
  });

  assert.throws(() => diffCatalogs(files({ 'a/b.yml': '1\n' }), files({ 'a/b.yml': '2\n' })), /diff failed/);
});

test('folds a long line, marking every continuation', () => {
  const hidden = `+  web: {image: nginx,${' '.repeat(300)}privileged: true}`;
  const rendered = renderLine(hidden);

  assert.ok(rendered.every((line) => [...line].length <= FOLD_WIDTH + 2));
  assert.ok(rendered.slice(1).every((line) => line.startsWith('+↪')));
  assert.equal(rendered.map((line, index) => (index === 0 ? line : line.slice(2))).join(''), hidden);
  assert.match(rendered.at(-1), /privileged: true/);
});

test('folds by display width, as every character it leaves unmarked is one column wide', () => {
  const rendered = renderLine(`+  web: {image: x, n: ${'\u6f22'.repeat(78)}, privileged: true}`);

  assert.ok(rendered.every((line) => /^[\x20-\x7E↪]*$/.test(line)));
  assert.ok(rendered.every((line) => [...line].length <= FOLD_WIDTH + 2));
  assert.match(rendered[0], /^\+  web: \{image: x, n: \[U\+6F22\]/);
});

test('leaves a short line as it is', () => {
  assert.deepEqual(renderLine(' context: ä — ß'), [' context: ä — ß']);
});

test('refuses anything but a plugin catalog', () => {
  for (const catalog of [null, {}, { type: 'other', files: {} }, catalogWith(['a.yml'])]) {
    assert.throws(() => catalogFiles(catalog), /not a plugin catalog/);
  }
});

test('refuses unexpected paths, non-string contents and invisible characters', () => {
  for (const catalogPath of ['../x.yml', '/etc/x.yml', 'a\\x.yml', '.hidden/x.yml', 'a/.x.yml', 'a/x.json', 'a/b.ymlx', '']) {
    assert.throws(() => catalogFiles(catalogWith({ [catalogPath]: 'x' })), /unexpected catalog path/, catalogPath);
  }
  assert.throws(() => catalogFiles(catalogWith({ 'a/b.yml': 1 })), /not a string/);
  assert.throws(() => catalogFiles(catalogWith({ 'a/b.yml': 'a b' })), /contains U\+2028/);
});

test('compares with a previous catalog on the command line', () => {
  const previous = writeCatalog({ 'a/b.yml': 'old\n' });
  const next = writeCatalog({ 'a/b.yml': 'new\n' });

  const output = runDiff(['--previous', previous, next]);

  assert.match(output, /^1 change: 0 added, 0 removed, 1 changed$/m);
  assert.match(output, /^-old$/m);
});

test('treats every file as added without a previous catalog on the command line', () => {
  assert.match(runDiff([writeCatalog({ 'a/b.yml': 'x\n' })]), /^1 change: 1 added, 0 removed, 0 changed$/m);
});

test('requires exactly one catalog on the command line', () => {
  const catalog = writeCatalog({ 'a/b.yml': 'x\n' });
  for (const args of [[], [catalog, catalog]]) {
    assert.throws(() => runDiff(args), /usage: diff-catalogs\.mjs/);
  }
});
