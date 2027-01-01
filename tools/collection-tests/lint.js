'use strict';
// ESLint with DUSTLINE's rules over the scripts of the other games and the
// launcher. A page's scripts share one scope, so each page is checked as one
// script in load order. ESLint is not part of the repository:
//   npm install --prefix /some/dir eslint@9
//   NODE_PATH=/some/dir/node_modules node tools/collection-tests/lint.js
const fs = require('fs');
const path = require('path');
const { Linter } = require('eslint');
const base = require('../dustline-tests/eslint.config.js')[0];
const ROOT = process.env.ROOT || path.resolve(__dirname, '../..');
const PAGES = ['index.html', 'xfire.html', 'ironclad.html', 'underworks.html', 'warhead.html', 'comix.html', 'baxhand.html', 'baxdrive.html'];
// BAXDrive borrows BAXHAND's mutants. The court, the stands and the crates in the same file are not used there
const BORROWED = { 'baxdrive.html': /^baxhand\/07-models\.js:.*('(COURT|netTop)' is not defined|never used)/ };

// what these pages use of the browser beyond DUSTLINE's list
const more = ['Audio', 'sessionStorage', 'getComputedStyle', 'matchMedia', 'devicePixelRatio', 'innerWidth', 'innerHeight', 'addEventListener',
  'cancelAnimationFrame', 'createImageBitmap', 'ImageData', 'Path2D', 'CanvasRenderingContext2D', 'HTMLCanvasElement', 'WebGL2RenderingContext',
  'ResizeObserver', 'fetch', 'atob', 'queueMicrotask', 'Symbol', 'WeakMap', 'WeakSet', 'Uint16Array', 'Int16Array',
  'OfflineAudioContext', 'speechSynthesis', 'SpeechSynthesisUtterance', 'MouseEvent', 'MutationObserver',
  'Forge', 'Stage', 'Band'];   // the three that shared/ hangs on window
const config = [{ languageOptions: { ...base.languageOptions, globals: { ...base.languageOptions.globals, ...Object.fromEntries(more.map((g) => [g, 'readonly'])) } }, rules: base.rules }];

// the page's scripts in document order, without the picture and sound packs
function scripts(page) {
  const html = fs.readFileSync(path.join(ROOT, page), 'utf8'), out = [];
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    const src = /\bsrc="([^"?]+)/.exec(m[1]);
    if (!src) out.push({ file: page, line: html.slice(0, m.index + m[0].indexOf('>') + 1).split('\n').length, code: m[2] });
    else if (!src[1].startsWith('assets/')) out.push({ file: src[1], line: 1, code: fs.readFileSync(path.join(ROOT, src[1]), 'utf8') });
  }
  return out;
}

const found = new Map(), sharedUnused = new Map(), sharedIn = new Map();
for (const page of PAGES) {
  let code = '', rows = 0;
  const parts = [];
  for (const s of scripts(page)) {
    parts.push({ ...s, from: rows + 1 });
    code += s.code + '\n;\n';
    rows += s.code.split('\n').length + 1;
  }
  for (const msg of new Linter().verify(code, config)) {
    const p = parts.filter((x) => x.from <= msg.line).pop(), where = `${p.file}:${p.line + msg.line - p.from}`;
    const text = `${where}  ${msg.severity === 2 ? 'error' : 'warning'}  ${msg.message} (${msg.ruleId})`;
    if (BORROWED[page] && BORROWED[page].test(text)) continue;
    // a shared helper one page does not use is fine; unused on every page is not
    if (msg.ruleId === 'no-unused-vars' && p.file.startsWith('shared/')) sharedUnused.set(text, (sharedUnused.get(text) || new Set()).add(page));
    else found.set(text, page);
  }
  for (const p of parts) if (p.file.startsWith('shared/')) sharedIn.set(p.file, (sharedIn.get(p.file) || new Set()).add(page));
}
for (const [text, pages] of sharedUnused) {
  const file = text.slice(0, text.indexOf(':'));
  if (pages.size === sharedIn.get(file).size) found.set(text, file);
}
for (const text of found.keys()) console.log(text);
console.log(found.size ? `${found.size} findings` : 'ALL OK');
process.exitCode = found.size ? 1 : 0;
