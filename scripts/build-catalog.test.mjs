import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { assertCatalogContents, buildCatalog, collectCatalogFiles, serializeCatalog } from './build-catalog.mjs';

const COMMIT = 'd4e0aff1d4e0aff1d4e0aff1d4e0aff1d4e0aff1';
const BUILDER = fileURLToPath(new URL('./build-catalog.mjs', import.meta.url));

const createAppsDirectory = () => {
  const appsDirectory = mkdtempSync(join(tmpdir(), 'catalog-apps-'));
  mkdirSync(join(appsDirectory, 'mail', 'edulution-mail', 'sogo'), { recursive: true });
  mkdirSync(join(appsDirectory, 'filesharing', 'edulution-onlyoffice'), { recursive: true });
  writeFileSync(join(appsDirectory, 'mail', 'edulution-mail', 'docker-compose.yml'), 'services:\n  mail: {}\n');
  writeFileSync(join(appsDirectory, 'mail', 'edulution-mail', 'mail.yml'), '# version: v1.0\nhttp: {}\n');
  writeFileSync(join(appsDirectory, 'mail', 'edulution-mail', 'sogo', 'custom-theme.css'), 'body {}\n');
  writeFileSync(join(appsDirectory, 'filesharing', 'edulution-onlyoffice', 'docker-compose.yml'), 'services: {}\n');
  writeFileSync(join(appsDirectory, 'filesharing', 'edulution-onlyoffice', 'docker-compose.yml.template'), 'x\n');
  return appsDirectory;
};

const runBuilder = (script, args) => execFileSync(process.execPath, [script, ...args], { stdio: 'pipe' });

test('collects only yml files, keyed by their path under apps, in sorted order', () => {
  const files = collectCatalogFiles(createAppsDirectory());

  assert.deepEqual(Object.keys(files), [
    'filesharing/edulution-onlyoffice/docker-compose.yml',
    'mail/edulution-mail/docker-compose.yml',
    'mail/edulution-mail/mail.yml',
  ]);
});

test('keeps file contents byte for byte, including umlauts and dashes', () => {
  const appsDirectory = createAppsDirectory();
  const contents = '# Größe — für Übersicht – ÄÖÜ äöü ß\nhttp: {}\n';
  writeFileSync(join(appsDirectory, 'mail', 'edulution-mail', 'mail.yml'), contents);

  assert.equal(collectCatalogFiles(appsDirectory)['mail/edulution-mail/mail.yml'], contents);
});

test('refuses line breaks other than LF and characters outside the allowlist', () => {
  const refused = {
    'CR': 'a: 1\r\n',
    'NEL': 'image: nginx\u0085    privileged: true\n',
    'LINE SEPARATOR': 'image: nginx\u2028    privileged: true\n',
    'PARAGRAPH SEPARATOR': 'a\u2029b\n',
    'ESC': '# \u001b[1A\n',
    'TAB': 'a:\t1\n',
    'NUL': 'a\u0000\n',
    'BOM': '\ufeffa: 1\n',
    'ZERO WIDTH SPACE': 'a\u200b: 1\n',
    'RIGHT-TO-LEFT OVERRIDE': '# \u202e\n',
    'NO-BREAK SPACE': 'a:\u00a01\n',
    'SOFT HYPHEN': 'a\u00ad\n',
    'VARIATION SELECTOR': 'a\ufe0f\n',
    'TAG CHARACTER': 'a\u{e0041}\n',
    'HANGUL FILLER': 'a\u3164\n',
    'BRAILLE BLANK': 'a\u2800\n',
    'CJK IDEOGRAPH': 'n: \u6f22\n',
    'FULLWIDTH LETTER': 'image: \uff4e\uff47\uff49\uff4e\uff58\n',
    'CYRILLIC LOOK-ALIKE': 'privil\u0435ged: true\n',
    'ACCENTED LATIN LETTER': '# caf\u00e9\n',
    'CURLY QUOTE': 'a: \u201ctrue\u201d\n',
  };
  for (const [name, contents] of Object.entries(refused)) {
    assert.throws(() => assertCatalogContents('a/b.yml', contents), /a\/b\.yml:1 contains U\+/, name);
  }
});

test('names the line of a refused character', () => {
  assert.throws(() => assertCatalogContents('a/b.yml', 'a: 1\nb: 2\u2028\n'), /a\/b\.yml:2 contains U\+2028/);
});

test('refuses a file that is not valid UTF-8', () => {
  const appsDirectory = createAppsDirectory();
  writeFileSync(join(appsDirectory, 'mail', 'edulution-mail', 'mail.yml'), Buffer.from([0xff, 0xfe, 0x00]));

  assert.throws(() => collectCatalogFiles(appsDirectory));
});

test('refuses YAML files the catalog would leave out', () => {
  for (const name of ['mail.yaml', 'mail.YML', 'mail.Yaml']) {
    const appsDirectory = createAppsDirectory();
    writeFileSync(join(appsDirectory, 'mail', name), 'a: 1\n');

    assert.throws(() => collectCatalogFiles(appsDirectory), /would be left out of the catalog/, name);
  }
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

test('refuses a yml file whose path is outside the allowed characters', () => {
  for (const name of ['mail copy.yml', '.hidden.yml']) {
    const appsDirectory = createAppsDirectory();
    writeFileSync(join(appsDirectory, 'mail', 'edulution-mail', name), 'x\n');

    assert.throws(() => collectCatalogFiles(appsDirectory), /unexpected catalog path/, name);
  }
});

test('runs as a command from a path containing a space', () => {
  const scriptDirectory = realpathSync(mkdtempSync(join(tmpdir(), 'catalog script-')));
  const script = join(scriptDirectory, 'build-catalog.mjs');
  copyFileSync(BUILDER, script);
  const out = join(scriptDirectory, 'catalog.json');

  runBuilder(script, ['--apps', createAppsDirectory(), '--version', '2', '--commit', COMMIT, '--out', out]);

  assert.equal(JSON.parse(readFileSync(out, 'utf8')).version, 2);
});

test('runs as a command through a symlinked path', () => {
  const linkDirectory = mkdtempSync(join(tmpdir(), 'catalog-symlink-'));
  const link = join(linkDirectory, 'build-catalog.mjs');
  symlinkSync(BUILDER, link);
  const out = join(linkDirectory, 'catalog.json');

  runBuilder(link, ['--apps', createAppsDirectory(), '--version', '3', '--commit', COMMIT, '--out', out]);

  assert.equal(JSON.parse(readFileSync(out, 'utf8')).version, 3);
});

test('refuses a version that is not a plain decimal number on the command line', () => {
  const out = join(mkdtempSync(join(tmpdir(), 'catalog-version-')), 'catalog.json');
  for (const version of ['0x10', '1e3', ' 7 ', '07', '0']) {
    assert.throws(
      () => runBuilder(BUILDER, ['--apps', createAppsDirectory(), '--version', version, '--commit', COMMIT, '--out', out]),
      /--version must be a positive decimal integer/,
      version,
    );
  }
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

test('rejects a short, long or uppercase commit', () => {
  for (const commit of ['d4e0aff', `${COMMIT}0`, COMMIT.toUpperCase(), '']) {
    assert.throws(() => buildCatalog({ files: { a: 'x' }, version: 1, commit, createdAt: 't' }), /commit/);
  }
});

test('rejects an empty catalog', () => {
  assert.throws(() => buildCatalog({ files: {}, version: 1, commit: COMMIT, createdAt: 't' }), /no files/);
});
