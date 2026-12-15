import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseTrustedKeys } from './trusted-keys.mjs';

const KEY_A = 'RWQf6LRCGA9i53mlYecO4IzT51TGPpvWucNSCh1CBM0QTaLn73Y7GFO3';
const KEY_B = 'RWTAPRW2qy9FjsBiMVdpYCtAr0LFn8ujaGl+vhmCQyhjmdTbNKOdXGeB';

test('reads one key per line, skipping comments and blank lines', () => {
  assert.deepEqual(parseTrustedKeys(`# trusted keys\n\n${KEY_A}\n  ${KEY_B}  \n`), [KEY_A, KEY_B]);
});

test('refuses a line that is not a minisign Ed25519 public key', () => {
  for (const line of ['untrusted comment: minisign public key', `${KEY_A}x`, KEY_A.slice(0, -1), `x${KEY_A.slice(1)}`]) {
    assert.throws(() => parseTrustedKeys(`${line}\n`), /not a minisign Ed25519 public key/, line);
  }
});

test('refuses a file without any key', () => {
  assert.throws(() => parseTrustedKeys('# nothing yet\n'), /no trusted public key/);
});

test('the committed keys file parses or is still waiting for its first key', () => {
  const text = readFileSync(new URL('../.github/plugin-catalog-keys', import.meta.url), 'utf8');
  try {
    parseTrustedKeys(text);
  } catch (error) {
    assert.match(error.message, /no trusted public key/);
  }
});
