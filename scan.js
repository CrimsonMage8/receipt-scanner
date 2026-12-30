// Image work: find the paper, flatten it, clean it, write a PDF. No libraries, no network.
const Scan = {
  // Finds the receipt in an ImageData. Returns 4 corners (TL,TR,BR,BL) as 0..1 fractions, or null.
  detect({data, width: w, height: h}) {
    const n = w * h, g = new Uint8Array(n);
    // White paper is high in every channel; wood, skin and cloth are low in at least one.
    for (let i = 0, p = 0; i < n; i++, p += 4) g[i] = Math.min(data[p], data[p + 1], data[p + 2]);
    const b = Scan.blur(g, w, h, 2), hist = new Float64Array(256);
    for (const v of b) hist[v]++;
    // Otsu threshold
    let sum = 0, sB = 0, wB = 0, best = -1, th = 128;
    for (let i = 0; i < 256; i++) sum += i * hist[i];
    for (let i = 0; i < 256; i++) {
      wB += hist[i]; if (!wB) continue;
      const wF = n - wB; if (!wF) break;
      sB += i * hist[i];
      const d = sB / wB - (sum - sB) / wF, v = wB * wF * d * d;
      if (v > best) { best = v; th = i; }
    }
    if (best / (n * n) < 150) return null; // paper and table look alike
    // Largest bright blob
    const seen = new Uint8Array(n), stack = new Int32Array(n);
    let top = null, size = 0;
    for (let s = 0; s < n; s++) {
      if (seen[s] || b[s] <= th) continue;
      let sp = 0, count = 0; const lo = new Int32Array(h).fill(w), hi = new Int32Array(h).fill(-1);
      stack[sp++] = s; seen[s] = 1;
      while (sp) {
        const i = stack[--sp], x = i % w, y = (i - x) / w; count++;
        if (x < lo[y]) lo[y] = x; if (x > hi[y]) hi[y] = x;
        if (x && !seen[i - 1] && b[i - 1] > th) { seen[i - 1] = 1; stack[sp++] = i - 1; }
        if (x < w - 1 && !seen[i + 1] && b[i + 1] > th) { seen[i + 1] = 1; stack[sp++] = i + 1; }
        if (y && !seen[i - w] && b[i - w] > th) { seen[i - w] = 1; stack[sp++] = i - w; }
        if (y < h - 1 && !seen[i + w] && b[i + w] > th) { seen[i + w] = 1; stack[sp++] = i + w; }
      }
      if (count > size) { size = count; top = {lo, hi}; }
    }
    if (!top || size < n * .05) return null;
    const pts = [];
    for (let y = 0; y < h; y++) if (top.hi[y] >= 0) pts.push([top.lo[y], y], [top.hi[y] + 1, y], [top.lo[y], y + 1], [top.hi[y] + 1, y + 1]);
    const q = Scan.quad(Scan.hull(pts)); if (!q) return null;
    const area = Scan.area(q);
    if (size / area < .7 || area > n * .97) return null;
    return Scan.order(q).map(([x, y]) => [x / w, y / h]);
  },
  blur(src, w, h, r) {
    const t = new Float32Array(w * h), out = new Uint8Array(w * h), k = 2 * r + 1, c = (v, m) => v < 0 ? 0 : v > m ? m : v;
    for (let y = 0; y < h; y++) { let s = 0; for (let x = -r; x <= r; x++) s += src[y * w + c(x, w - 1)];
      for (let x = 0; x < w; x++) { t[y * w + x] = s / k; s += src[y * w + c(x + r + 1, w - 1)] - src[y * w + c(x - r, w - 1)]; } }
    for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += t[c(y, h - 1) * w + x];
      for (let y = 0; y < h; y++) { out[y * w + x] = s / k; s += t[c(y + r + 1, h - 1) * w + x] - t[c(y - r, h - 1) * w + x]; } }
    return out;
  },
  cross: (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]),
  hull(p) {
    p.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const half = list => { const s = []; for (const q of list) { while (s.length > 1 && Scan.cross(s.at(-2), s.at(-1), q) <= 0) s.pop(); s.push(q); } s.pop(); return s; };
    const lower = half(p); return lower.concat(half(p.reverse()));
  },
  area: q => Math.abs(q.reduce((s, a, i) => { const b = q[(i + 1) % q.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2,
  // Largest four-cornered shape inside the outline
  quad(h) {
    if (h.length < 4) return null;
    if (h.length > 36) h = Array.from({length: 36}, (_, i) => h[Math.floor(i * h.length / 36)]);
    const n = h.length; let best = 0, q = null;
    for (let a = 0; a < n; a++) for (let c = a + 2; c < n; c++) {
      let m1 = 0, b1, m2 = 0, b2;
      for (let i = a + 1; i < c; i++) { const v = Math.abs(Scan.cross(h[a], h[c], h[i])); if (v > m1) { m1 = v; b1 = i; } }
      for (let i = c + 1; i < n + a; i++) { const v = Math.abs(Scan.cross(h[a], h[c], h[i % n])); if (v > m2) { m2 = v; b2 = i % n; } }
      if (m1 && m2 && m1 + m2 > best) { best = m1 + m2; q = [h[a], h[b1], h[c], h[b2]]; }
    }
    return q;
  },
  order(q) {
    const cx = q.reduce((s, p) => s + p[0], 0) / 4, cy = q.reduce((s, p) => s + p[1], 0) / 4;
    const s = [...q].sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
    let k = 0; s.forEach((p, i) => { if (p[0] + p[1] < s[k][0] + s[k][1]) k = i; });
    return [...s.slice(k), ...s.slice(0, k)];
  },
  // Pulls the four corners (in pixels) out to a flat rectangle
  warp(src, q) {
    const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    let W = Math.max(d(q[0], q[1]), d(q[3], q[2])), H = Math.max(d(q[0], q[3]), d(q[1], q[2]));
    const k = Math.min(1, 2600 / Math.max(W, H)); W = Math.max(8, Math.round(W * k)); H = Math.max(8, Math.round(H * k));
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
    const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
    const det = dx1 * dy2 - dx2 * dy1 || 1e-9, g = (sx * dy2 - dx2 * sy) / det, h = (dx1 * sy - sx * dy1) / det;
    const a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, c = y1 - y0 + g * y1, e = y3 - y0 + h * y3;
    const S = src.data, sw = src.width, sh = src.height, out = new ImageData(W, H), O = out.data;
    for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o += 4) {
      const u = (x + .5) / W, v = (y + .5) / H, z = g * u + h * v + 1;
      let X = (a * u + b * v + x0) / z - .5, Y = (c * u + e * v + y0) / z - .5;
      X = X < 0 ? 0 : X > sw - 1.001 ? sw - 1.001 : X; Y = Y < 0 ? 0 : Y > sh - 1.001 ? sh - 1.001 : Y;
      const ix = X | 0, iy = Y | 0, fx = X - ix, fy = Y - iy, i = (iy * sw + ix) * 4, j = i + sw * 4;
      for (let t = 0; t < 3; t++) O[o + t] = (S[i + t] * (1 - fx) + S[i + 4 + t] * fx) * (1 - fy) + (S[j + t] * (1 - fx) + S[j + 4 + t] * fx) * fy;
      O[o + 3] = 255;
    }
    return out;
  },
  // Divides out shadows using the local paper brightness, then deepens the ink
  clean(img, color) {
    const {data: D, width: w, height: h} = img, cell = Math.max(8, Math.round(Math.max(w, h) / 60));
    const gw = Math.ceil(w / cell), gh = Math.ceil(h / cell), out = new ImageData(w, h), O = out.data, bg = [];
    for (let t = 0; t < 3; t++) {
      const m = new Uint8Array(gw * gh);
      for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
        const v = [];
        for (let y = gy * cell; y < Math.min(h, (gy + 1) * cell); y += 2) for (let x = gx * cell; x < Math.min(w, (gx + 1) * cell); x += 2) v.push(D[(y * w + x) * 4 + t]);
        v.sort((a, b) => a - b); m[gy * gw + gx] = v[Math.floor(v.length * .85)];
      }
      const mx = new Uint8Array(gw * gh); // widen so solid black areas do not count as paper
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { let b = 0;
        for (let j = Math.max(0, y - 1); j <= Math.min(gh - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(gw - 1, x + 1); i++) b = Math.max(b, m[j * gw + i]);
        mx[y * gw + x] = b; }
      bg.push(Scan.blur(mx, gw, gh, 1));
    }
    const lut = new Uint8Array(512);
    for (let i = 0; i < 512; i++) { const v = Math.min(1, Math.max(0, (i / 255 - .32) / .58)); lut[i] = 255 * Math.pow(v, 1.15); }
    for (let y = 0, o = 0; y < h; y++) {
      const Y = Math.max(0, Math.min(gh - 1.001, (y + .5) / cell - .5)), iy = Y | 0, fy = Y - iy, jy = Math.min(gh - 1, iy + 1);
      for (let x = 0; x < w; x++, o += 4) {
        const X = Math.max(0, Math.min(gw - 1.001, (x + .5) / cell - .5)), ix = X | 0, fx = X - ix, jx = Math.min(gw - 1, ix + 1), r = [0, 0, 0];
        for (let t = 0; t < 3; t++) { const G = bg[t];
          const p = (G[iy * gw + ix] * (1 - fx) + G[iy * gw + jx] * fx) * (1 - fy) + (G[jy * gw + ix] * (1 - fx) + G[jy * gw + jx] * fx) * fy;
          r[t] = Math.min(511, 255 * D[o + t] / Math.max(30, p)) | 0; }
        if (color) { O[o] = lut[r[0]]; O[o + 1] = lut[r[1]]; O[o + 2] = lut[r[2]]; }
        else O[o] = O[o + 1] = O[o + 2] = lut[(r[0] * .3 + r[1] * .59 + r[2] * .11) | 0];
        O[o + 3] = 255;
      }
    }
    return out;
  },
  // pages: [{jpeg: Uint8Array, w, h}] -> PDF Blob, one image per page
  pdf(pages) {
    const enc = new TextEncoder(), parts = [], off = []; let len = 0;
    const put = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
    const obj = (id, f) => { off[id] = len; put(id + ' 0 obj\n'); f(); put('\nendobj\n'); };
    put('%PDF-1.4\n'); put(new Uint8Array([37, 226, 227, 207, 211, 10]));
    obj(1, () => put('<</Type/Catalog/Pages 2 0 R>>'));
    obj(2, () => put(`<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => 3 + i * 3 + ' 0 R').join(' ')}]>>`));
    pages.forEach((p, i) => {
      const id = 3 + i * 3, s = 792 / Math.max(p.w, p.h), W = (p.w * s).toFixed(2), H = (p.h * s).toFixed(2), c = `q ${W} 0 0 ${H} 0 0 cm /I Do Q`;
      obj(id, () => put(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Resources<</XObject<</I ${id + 1} 0 R>>>>/Contents ${id + 2} 0 R>>`));
      obj(id + 1, () => { put(`<</Type/XObject/Subtype/Image/Width ${p.w}/Height ${p.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${p.jpeg.length}>>\nstream\n`); put(p.jpeg); put('\nendstream'); });
      obj(id + 2, () => put(`<</Length ${c.length}>>\nstream\n${c}\nendstream`));
    });
    const x = len, n = off.length;
    put(`xref\n0 ${n}\n0000000000 65535 f \n` + off.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<</Size ${n}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF\n`);
    return new Blob(parts, {type: 'application/pdf'});
  },
};
