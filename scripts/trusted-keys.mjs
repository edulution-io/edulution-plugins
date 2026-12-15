#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { isInvokedAsScript } from './build-catalog.mjs';

export const TRUSTED_KEYS_FILE = '.github/plugin-catalog-keys';
// The second line of a minisign Ed25519 .pub file; SLH-DSA keys from minisign 2 do not match.
const PUBLIC_KEY_PATTERN = /^RW[A-Za-z0-9+/]{54}$/;

export const parseTrustedKeys = (text) => {
  const keys = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));
  for (const key of keys) {
    if (!PUBLIC_KEY_PATTERN.test(key)) {
      throw new Error(`not a minisign Ed25519 public key: ${JSON.stringify(key)}`);
    }
  }
  if (keys.length === 0) {
    throw new Error('no trusted public key');
  }
  return keys;
};

const main = () => {
  const { positionals } = parseArgs({ allowPositionals: true });
  const keys = parseTrustedKeys(readFileSync(positionals[0] ?? TRUSTED_KEYS_FILE, 'utf8'));
  process.stdout.write(`${keys.join('\n')}\n`);
};

if (isInvokedAsScript(import.meta.url)) {
  main();
}
