#!/usr/bin/env node
// Runs every DUSTLINE check, three at a time (more overloads a machine without a GPU).
//   node tools/dustline-tests/run.mjs
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const CHECKS = ['campaign-long', 'minigames-full', 'campaign-fuzz', 'hud-and-music', 'turn-interrupts', 'convoy-gantry', 'camera-speed', 'map-seeds', 'battle-timers', 'battle-ai', 'minigame-shooting', 'keyboard', 'no-filter', 'phone'];
let failed = 0;
const run = (name) => new Promise((done) => {
  const t0 = Date.now();
  const child = spawn(process.execPath, [path.join(DIR, name + '.js')], { timeout: 600000 });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  child.on('close', (code) => {
    const secs = ((Date.now() - t0) / 1000).toFixed(0);
    if (code !== 0) failed++;
    console.log(`${code === 0 ? 'ok  ' : 'FAIL'} ${name} (${secs} s)`);
    if (code !== 0) console.log(out.split('\n').filter((l) => /FAIL|Error/.test(l)).slice(0, 8).map((l) => '     ' + l).join('\n'));
    done();
  });
});
const queue = [...CHECKS];
await Promise.all([0, 1, 2].map(async () => { while (queue.length) await run(queue.shift()); }));
console.log(failed ? `${failed} of ${CHECKS.length} failed` : `all ${CHECKS.length} passed`);
process.exitCode = failed ? 1 : 0;
