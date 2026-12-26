'use strict';
// ============================================================
// Sprite sheets as tools/asset-baker/atlas.py packs them: every cell cut to its visible
// part, the parts packed tightly into one AVIF picture.
//
//   if (await Sheet.load(e))       e = { src, cells, mask?, shadow? } from a bundle
//     c = Sheet.cut(e, i, '#c33')  cell i as a canvas, team paint in that colour;
//                                  c.ox, c.oy: where the part sat in the full cell
//
// Nothing is unpacked ahead of time: a cell costs memory once it is first drawn, a sheet
// nobody uses costs none. load() resolves to false where the browser cannot read AVIF
// (before Chrome 85, Firefox 93, Safari 16.4); every game then falls back to plainer art.
// ============================================================
const Sheet = (() => {
  const picture = (src) => new Promise((done) => {
    if (!src) { done(null); return; }
    const i = new Image(); i.onload = () => done(i); i.onerror = () => done(null); i.src = src;
  });
  async function load(e) {
    [e.img, e.paint] = await Promise.all([picture(e.src), picture(e.mask), e.shadow ? load(e.shadow) : null]);
    e.src = e.mask = null;   // the pictures hold their own copy
    return !!e.img;
  }

  // Part of a gray picture as a silhouette: gray becomes alpha, all in one colour. The
  // canvas is reused by the next call.
  let pad = null;
  function silhouette(img, x, y, w, h, colour, limit) {
    if (!pad) pad = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    if (pad.canvas.width < w) pad.canvas.width = w;
    if (pad.canvas.height < h) pad.canvas.height = h;
    pad.fillStyle = colour; const n = parseInt(pad.fillStyle.slice(1), 16), r = n >> 16, g = n >> 8 & 255, b = n & 255;
    pad.globalCompositeOperation = 'copy'; pad.drawImage(img, x, y, w, h, 0, 0, w, h);
    const part = pad.getImageData(0, 0, w, h), d = part.data;
    for (let i = 0; i < d.length; i += 4) { const v = d[i]; d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = v > limit ? v : 0; }
    pad.putImageData(part, 0, 0);
    return pad.canvas;
  }

  function blank(e, i) {
    const k = i * 6, c = document.createElement('canvas');
    c.width = e.cells[k + 2]; c.height = e.cells[k + 3]; c.ox = e.cells[k + 4]; c.oy = e.cells[k + 5];
    return c;
  }
  function cut(e, i, colour) {
    const c = blank(e, i), g = c.getContext('2d'), x = e.cells[i * 6], y = e.cells[i * 6 + 1], w = c.width, h = c.height;
    g.drawImage(e.img, x, y, w, h, 0, 0, w, h);
    if (colour && e.paint) {
      // team paint: shaded light-grey base x team colour
      g.globalCompositeOperation = 'multiply'; g.drawImage(silhouette(e.paint, x, y, w, h, colour, 8), 0, 0, w, h, 0, 0, w, h);
      g.globalCompositeOperation = 'destination-in'; g.drawImage(e.img, x, y, w, h, 0, 0, w, h);
      g.globalCompositeOperation = 'source-over';
    }
    return c;
  }
  // a cell of a gray sheet (shadows)
  function shade(e, i, colour = '#000000') {
    const c = blank(e, i), w = c.width, h = c.height;
    c.getContext('2d').drawImage(silhouette(e.img, e.cells[i * 6], e.cells[i * 6 + 1], w, h, colour, 6), 0, 0, w, h, 0, 0, w, h);
    return c;
  }
  return { load, cut, shade };
})();
