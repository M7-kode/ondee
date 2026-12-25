// Le motif Averse : le dessin exact du signal. Chaque case est un octet ; la hauteur de la coupure donne sa valeur.
// Renvoie des polygones [[x,y]×4] dans un repère où une case fait w × h.
export function strokes(symbols, { cols = 16, w = 10, h = 19, t = 0.36, gapY = 0 } = {}) {
  return symbols.map(({ v, down, part }, i) => {
    const cx = (i % cols) * w, cy = Math.floor(i / cols) * (h + gapY), half = (t * w) / 2, u = v / 256;
    const seg = (x0, y0, x1, y1) => [[cx + x0 * w - half, cy + (1 - y0) * h], [cx + x0 * w + half, cy + (1 - y0) * h], [cx + x1 * w + half, cy + (1 - y1) * h], [cx + x1 * w - half, cy + (1 - y1) * h]];
    const polys = down ? [seg(0, 1, 1, 0).reverse()] : u === 0 ? [seg(0, 0, 1, 1)] : [seg(0, u, 1 - u, 1), seg(1 - u, 0, 1, u)];
    return { polys, part, i };
  });
}
export const toPath = (polys) => polys.map((p) => 'M' + p.map(([x, y]) => `${+x.toFixed(2)} ${+y.toFixed(2)}`).join('L') + 'Z').join('');
