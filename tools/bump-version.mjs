#!/usr/bin/env node
// One release version for all pages: every ?v= on a local script or stylesheet,
// XFIRE_VERSION (xfire.html) and Forge.VERSION (shared/forge.js). Files under
// assets/ keep their own stamps.
//   node tools/bump-version.mjs              today's date + next letter
//   node tools/bump-version.mjs 20261230a    exactly that version
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PAGES = ['index.html', 'xfire.html', 'ironclad.html', 'underworks.html', 'warhead.html', 'dustline.html', 'longshot.html', 'comix.html', 'baxhand.html', 'baxdrive.html'];
// <script src> and <link href> that are neither under assets/ nor on another server
const LOCAL = /(<(?:script|link)\b[^<>]*?\s(?:src|href)=")((?!assets\/|[a-z]+:|\/\/)[^"?]+\.(?:js|css))\?v=([^"&]*)(")/g;
const EXTRA = [
  { file: 'xfire.html', name: 'XFIRE_VERSION', re: /(window\.XFIRE_VERSION = ')([^']*)(')/ },
  { file: 'shared/forge.js', name: 'Forge.VERSION', re: /(const Forge = window\.Forge = \{ VERSION: ')([^']*)(')/ },
];

const die = (msg) => { console.error(msg); process.exit(1); };
const text = new Map();
for (const f of new Set([...PAGES, ...EXTRA.map((e) => e.file)])) text.set(f, fs.readFileSync(path.join(ROOT, f), 'utf8'));

// read what is there now; a missing stamp must not go unnoticed
const found = [];
for (const f of PAGES) for (const m of text.get(f).matchAll(LOCAL)) found.push(m[3]);
for (const e of EXTRA) {
  const m = text.get(e.file).match(e.re);
  if (!m) die(`${e.name} not found in ${e.file}`);
  found.push(m[2]);
}

// '20261222a' -> ['20261222', 'a']; letters run a..z, then za, zb, ... so they still sort
function next() {
  const d = new Date(), today = String(d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate());
  const last = found.filter((v) => /^\d{8}[a-z]+$/.test(v)).sort().pop();
  if (!last || last.slice(0, 8) < today) return today + 'a';
  const day = last.slice(0, 8), s = last.slice(8), c = s.slice(-1);
  return day + (c === 'z' ? s + 'a' : s.slice(0, -1) + String.fromCharCode(c.charCodeAt(0) + 1));
}

const args = process.argv.slice(2);
if (args.length > 1 || (args[0] && !/^[0-9A-Za-z][0-9A-Za-z._-]*$/.test(args[0]))) die('usage: node tools/bump-version.mjs [version]');
const version = args[0] || next();

for (const [f, old] of text) {
  let s = old, n = 0;
  if (PAGES.includes(f)) s = s.replace(LOCAL, (_, a, file, v, z) => (n++, `${a}${file}?v=${version}${z}`));
  for (const e of EXTRA) if (e.file === f) s = s.replace(e.re, (_, a, v, z) => (n++, a + version + z));
  if (s !== old) fs.writeFileSync(path.join(ROOT, f), s);
  console.log(`${String(n).padStart(3)}  ${f}`);
}
console.log('version ' + version);
