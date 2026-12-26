'use strict';
// The renderer and GPU processes of a browser as /proc sees them (Linux): used by frame-cost.js and load-cost.js
const fs = require('fs');
const read = (pid, f) => { try { return fs.readFileSync(`/proc/${pid}/${f}`, 'utf8'); } catch { return ''; } };
const field = (pid, k) => +(new RegExp(k + ':\\s+(\\d+)').exec(read(pid, 'status')) || [0, 0])[1] / 1024;   // kB lines, in MB
function family(root) {
  const kids = {}; for (const d of fs.readdirSync('/proc')) if (/^\d+$/.test(d)) { const p = field(d, 'PPid') * 1024; (kids[p] = kids[p] || []).push(+d); }
  const out = [], walk = (p) => { for (const k of kids[p] || []) { out.push(k); walk(k); } }; walk(root);
  return out.filter((p) => /--type=(renderer|gpu-process)/.test(read(p, 'cmdline')));
}
// processor time used so far, all threads, in ms (the kernel counts in steps of 10)
const cpu = (pids) => pids.reduce((s, p) => { const t = read(p, 'stat').replace(/^.*\) /, '').split(' '); return s + (+t[11] || 0) + (+t[12] || 0); }, 0) * 10;
module.exports = { family, field, cpu };
