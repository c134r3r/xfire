'use strict';
// ============================================================
// ?perf=1 on any game page: what the frame rate is made of.
//
//   Hz      refresh rate of the display, learnt from the shortest usual frame
//   fps     pictures shown; late = share that came at least one refresh too late
//   JS      script time per picture (median / worst of the last seconds)
//   GPU     time on the graphics card; only Chrome and Edge can measure it
//   level   quality level 0 (best) to 3 and the size of the picture
//
// Loaded by forge.js only when asked for. "copy" copies the numbers.
// ============================================================
(() => {
  const KEEP = 240, gaps = [], work = [], gpu = [];
  const push = (a, v) => { a.push(v); if (a.length > KEEP) a.shift(); };
  const at = (a, p) => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };

  // Every animation callback of the page counts as script time of its picture
  const raf = window.requestAnimationFrame.bind(window);
  let stamp = 0, spent = 0;
  window.requestAnimationFrame = (f) => raf((t) => {
    if (t !== stamp) { if (stamp) { push(gaps, t - stamp); push(work, spent); } stamp = t; spent = 0; }
    const a = performance.now();
    try { f(t); } finally { spent += performance.now() - a; }
  });

  // Time on the graphics card, around one Forge.render
  let F = null, ext = null, open = null; const waiting = [];
  function watch() {
    if (F === Forge.last) return;
    F = Forge.last; ext = F && F.gl.getExtension('EXT_disjoint_timer_query_webgl2'); waiting.length = 0; open = null;
    if (!ext) return;
    const gl = F.gl;
    F.probe = (end) => {
      if (end) { if (open) { gl.endQuery(ext.TIME_ELAPSED_EXT); waiting.push(open); open = null; } return; }
      while (waiting.length && gl.getQueryParameter(waiting[0], gl.QUERY_RESULT_AVAILABLE)) {
        const q = waiting.shift(); if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) push(gpu, gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q);
      }
      if (waiting.length < 6) { open = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, open); }
    };
  }

  // lets clicks through, except on its copy button
  const box = document.createElement('div'), text = document.createElement('pre'), copy = document.createElement('button');
  box.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99999;padding:6px 9px;background:rgba(0,0,0,.72);pointer-events:none;max-width:min(92vw,460px)';
  text.style.cssText = 'margin:0;color:#dfe;font:12px/1.4 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap';
  copy.style.cssText = 'position:absolute;right:0;top:-20px;height:20px;padding:0 8px;border:0;background:rgba(0,0,0,.72);color:#9df;font:12px ui-monospace,Menlo,Consolas,monospace;pointer-events:auto;cursor:pointer';
  copy.textContent = 'copy'; copy.type = 'button'; copy.tabIndex = -1;
  copy.onclick = () => { copy.blur(); if (navigator.clipboard) navigator.clipboard.writeText(text.textContent + '\n' + navigator.userAgent).then(() => { copy.textContent = 'copied'; setTimeout(() => { copy.textContent = 'copy'; }, 1500); }, () => {}); };
  box.append(text, copy);
  function show() {
    watch();
    const ref = Math.max(4, at(gaps, .2)), late = gaps.filter((t) => t > ref * 1.5).length / Math.max(1, gaps.length), n = (v) => v.toFixed(1);
    const on = F && !F.dead, px = on && F.pixels;
    text.textContent = [
      `${Math.round(1000 / ref)} Hz   ${Math.round(1000 * gaps.length / Math.max(1, gaps.reduce((a, b) => a + b, 0)))} fps   late ${Math.round(late * 100)} %   worst ${Math.round(at(gaps, 1))} ms`,
      `JS ${n(at(work, .5))} / ${n(at(work, .95))} / ${n(at(work, 1))} ms   GPU ${gpu.length ? `${n(at(gpu, .5))} / ${n(at(gpu, .95))} ms` : 'not measurable here'}`,
      on ? `level ${F.level}${F.ladder.div > 1 ? '   every 2nd refresh' : ''}   ${px ? `${px[0]}×${px[1]}` : ''}   screen ×${window.devicePixelRatio}` : `2D canvas (${Forge.why || 'no WebGL2 or switched off'})`,
      `${Forge.renderer || ''}`
    ].join('\n').trim();
  }
  const start = () => { document.body.appendChild(box); setInterval(show, 500); };
  if (document.body) start(); else addEventListener('DOMContentLoaded', start);
})();
