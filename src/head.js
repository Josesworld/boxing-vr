// A sculpted human head (face, ears, cropped hair) that replaces the mannequin's smooth egg head.
// Everything is generated in code: the shape from a sculpting function, the face paint from a small canvas drawing.
// Coordinates are centimetres in the mannequin's bind pose, measured from the head centre HC, x to the fighter's left,
// y up, z out of the face. The head follows the head bone rigidly.
import * as THREE from 'three';

export const HC = [0, 166.4, 0.2];          // head centre in the bind pose (crown about 177, chin about 155): set low, so little neck shows
const g1 = (d, s) => Math.exp(-(d * d) / (s * s));
const g2 = (dx, sx, dy, sy) => Math.exp(-(dx * dx) / (sx * sx) - (dy * dy) / (sy * sy));
const sst = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---- the skull and face: a point for every direction (a = angle round the head, 0 at the nose; b = height angle)
function skull(a, b) {
  const cb = Math.cos(b), ux = Math.sin(a) * cb, uy = Math.sin(b), uz = Math.cos(a) * cb;
  const full = Math.pow(Math.max(cb, 1e-4), uy > 0 ? -0.30 : -0.16);   // fuller than an egg: a broad crown and a wide jaw
  let x = 7.55 * ux * full, y = (uy > 0 ? 10.7 : 11.6) * uy, z = 9.6 * uz * full;
  const d = Math.min(1, Math.max(0, -y / 11.6));                 // 0 at eye level, 1 under the chin
  const front = sst(-0.35, 0.45, uz);
  z += 3.6 * d * d * front;                                      // the lower face comes forward: jaw and chin
  x *= 1 + 0.17 * g1(d - 0.62, 0.3) * sst(-0.2, 0.5, uz);        // a squarer jaw
  x *= 1 - 0.06 * g1(y - 4.5, 3.0) * sst(0.2, 0.8, uz);          // temples
  if (uz > 0) {
    const m = sst(0.1, 0.5, uz), ax = Math.abs(x);
    let h = 0;
    h += 0.80 * g1(y - 2.0, 1.15) * (1 - 0.35 * g1(x, 1.1)) * sst(7.0, 4.5, ax);      // brow ridge
    h -= 1.05 * g2(ax - 3.2, 1.75, y - 0.15, 1.05);                                    // eye sockets
    h += 0.50 * g2(ax - 3.2, 1.25, y, 0.62);                                           // eyeballs under the lids
    h += 0.55 * g2(ax - 5.0, 1.7, y + 2.3, 1.6);                                       // cheekbones
    h -= 0.42 * g2(ax - 4.2, 1.6, y + 6.2, 1.8);                                       // hollow of the cheeks
    // nose: a ridge that grows from the bridge down to the tip, then stops sharply
    const t = Math.min(1, Math.max(0, (1.4 - y) / 5.6)), ht = 0.5 + 0.95 * Math.pow(t, 1.3), wd = 0.92 + 0.72 * t;
    const below = y < -4.2 ? g1(y + 4.2, 0.75) : 1, above = y > 1.4 ? g1(y - 1.4, 1.6) * 0.6 : 1;
    h += ht * Math.exp(-Math.pow(Math.abs(x - 0.45 * g1(y + 1.6, 1.6)) / wd, 2.6)) * below * above + 0.3 * g2(x - 0.25, 0.8, y + 0.7, 0.8);   // broken more than once
    h += 0.55 * g2(ax, 1.15, y + 3.9, 0.9);                                             // a rounded tip
    h += 0.75 * g2(ax - 1.6, 0.75, y + 4.25, 0.65);                                   // nostril wings
    h += 0.50 * g2(x, 2.5, y + 6.35, 0.50) + 0.55 * g2(x, 2.1, y + 7.65, 0.55);       // lips
    h -= 0.30 * g2(x, 2.9, y + 7.0, 0.20);                                             // the line between them
    h -= 0.30 * g2(x, 2.0, y + 8.9, 0.6);                                              // dip under the lower lip
    h += 0.62 * g2(x, 2.6, y + 10.2, 1.3);                                             // chin
    z += h * m;
  }
  return [x, y, z];
}

// ---- an ear: a flattened, dented shell set against the side of the head
function ear(side) {
  const cy = Math.cos(0.62), sy = Math.sin(0.62), cx = Math.cos(-0.2), sx = Math.sin(-0.2);
  return (a, b) => {
    const cb = Math.cos(b), ux = Math.cos(a) * cb, uy = Math.sin(b), uz = Math.sin(a) * cb;   // ux points away from the head
    let x = 1.0 * ux, y = 3.1 * uy, z = 1.9 * uz * (1 + 0.28 * uy);
    const dent = ux > 0 ? g2(y - 0.2, 1.7, z - 0.25, 0.85) * sst(0.0, 0.5, ux) : 0;
    x -= 0.75 * dent;
    let X = x * cy - z * sy, Z = x * sy + z * cy;                 // the back edge stands out from the head
    let Y = y * cx - Z * sx; Z = y * sx + Z * cx;                 // and the top leans back a little
    return [side * (7.7 + X), -1.1 + Y, -1.6 + Z, 0.998 - 0.45 * dent];
  };
}

// the hairline's height at each angle round the head (0 = front, 3.14 = back): cropped, with a temple and a gap for the ear
const HAIRLINE = [[0, 7.3], [0.55, 7.1], [0.85, 6.0], [1.12, 2.6], [1.28, 1.0], [1.5, 2.5], [1.95, 2.3], [2.25, -1.5], [2.6, -5.2], [3.15, -5.6]];
function hairline(x, z) {
  const a = Math.abs(Math.atan2(x, z));
  for (let i = 1; i < HAIRLINE.length; i++) if (a <= HAIRLINE[i][0]) { const p = HAIRLINE[i - 1], q = HAIRLINE[i], t = sst(p[0], q[0], a); return p[1] + (q[1] - p[1]) * t; }
  return HAIRLINE[HAIRLINE.length - 1][1];
}

// builds a grid surface from a function, with smooth normals worked out from the function itself
// `lines` is how many retro grid lines run round and along the surface (see src/wire.js)
export function surface(fn, nu, nv, u0, u1, v0, v1, centre, out, lines) {
  if (!out.grid) out.grid = [];
  const base = out.pos.length / 3, e = 1e-3, P = fn;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = u0 + (u1 - u0) * i / nu, v = Math.max(v0 + 1e-3, Math.min(v1 - 1e-3, v0 + (v1 - v0) * j / nv));
    const p = P(u, v), pu = P(u + e, v), pv = P(u, v + e);
    let nx = (pu[1] - p[1]) * (pv[2] - p[2]) - (pu[2] - p[2]) * (pv[1] - p[1]);
    let ny = (pu[2] - p[2]) * (pv[0] - p[0]) - (pu[0] - p[0]) * (pv[2] - p[2]);
    let nz = (pu[0] - p[0]) * (pv[1] - p[1]) - (pu[1] - p[1]) * (pv[0] - p[0]);
    let l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) { nx = p[0] - centre[0]; ny = p[1] - centre[1]; nz = p[2] - centre[2]; l = Math.hypot(nx, ny, nz) || 1; }   // a closed tip: face straight out
    nx /= l; ny /= l; nz /= l;
    if (nx * (p[0] - centre[0]) + ny * (p[1] - centre[1]) + nz * (p[2] - centre[2]) < 0) { nx = -nx; ny = -ny; nz = -nz; }
    out.pos.push(p[0], p[1], p[2]); out.nor.push(nx, ny, nz); out.tint.push(p[3] == null ? 1 : p[3]);
    out.grid.push((lines ? lines[0] : 8) * i / nu, (lines ? lines[1] : 8) * j / nv);
  }
  // triangle winding: check one quad in the middle against its normal, so every surface faces outward
  const q = base + Math.floor(nv / 2) * (nu + 1) + Math.floor(nu / 2), A = q * 3, B = (q + 1) * 3, C = (q + nu + 1) * 3, o = out.pos;
  const e1 = [o[B] - o[A], o[B + 1] - o[A + 1], o[B + 2] - o[A + 2]], e2 = [o[C] - o[A], o[C + 1] - o[A + 1], o[C + 2] - o[A + 2]];
  const fc = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  const flip = fc[0] * out.nor[A] + fc[1] * out.nor[A + 1] + fc[2] * out.nor[A + 2] < 0;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = base + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
    if (flip) out.idx.push(a, c, b, b, c, d); else out.idx.push(a, b, c, b, d, c);
  }
}

function finish(out, boneIndex, lift) {
  const n = out.pos.length / 3, pos = new Float32Array(n * 3), loc = new Float32Array(n * 3), hl = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = out.pos[i * 3], y = out.pos[i * 3 + 1], z = out.pos[i * 3 + 2];
    loc[i * 3] = x; loc[i * 3 + 1] = y; loc[i * 3 + 2] = z; hl[i] = y - hairline(x, z);
    for (let k = 0; k < 3; k++) pos[i * 3 + k] = out.pos[i * 3 + k] + HC[k] + out.nor[i * 3 + k] * lift;
  }
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { si[i * 4] = boneIndex; sw[i * 4] = 1; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(out.nor), 3));
  g.setAttribute('aLocal', new THREE.BufferAttribute(loc, 3)); g.setAttribute('aTint', new THREE.BufferAttribute(new Float32Array(out.tint), 1));
  g.setAttribute('aHair', new THREE.BufferAttribute(hl, 1)); g.setAttribute('aGrid', new THREE.BufferAttribute(new Float32Array(out.grid), 2));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  g.setIndex(out.idx);
  return g;
}

let GEO = null;
function geometries(boneIndex) {
  if (GEO) return GEO;
  const H = Math.PI / 2, head = { pos: [], nor: [], tint: [], idx: [] }, hair = { pos: [], nor: [], tint: [], idx: [] };
  // the grid's seam is at the back of the head
  surface(skull, 160, 116, -Math.PI, Math.PI, -H, H, [0, 0, 0], head, [14, 11]);
  surface(ear(1), 28, 22, -Math.PI, Math.PI, -H, H, [8.2, -1.1, -1.3], head, [4, 3]);
  surface(ear(-1), 28, 22, -Math.PI, Math.PI, -H, H, [-8.2, -1.1, -1.3], head, [4, 3]);
  surface(skull, 110, 60, -Math.PI, Math.PI, -0.75, H, [0, 0, 0], hair);
  GEO = { head: finish(head, boneIndex, 0), hair: finish(hair, boneIndex, 0.42) };
  return GEO;
}

// ---- face paint: brows, eyes, nostrils, lips and soft shadows, drawn once per fighter and laid over the front of the head
const PX = 32, CW = 512, CH = 768;                      // 32 pixels per centimetre; the canvas covers 16 by 24 cm
const hex = (c, k) => { const o = new THREE.Color(c).multiplyScalar(k == null ? 1 : k); return [Math.round(o.r * 255), Math.round(o.g * 255), Math.round(o.b * 255)]; };
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const mixc = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
function faceTexture(team) {
  const cv = document.createElement('canvas'); cv.width = CW; cv.height = CH;
  const c = cv.getContext('2d'), X = x => (x + 8) * PX, Y = y => (12 - y) * PX;
  const skin = hex(team.skin), shade = hex(team.skin, 0.42), hairc = hex(team.hair), lip = mixc(skin, [122, 52, 48], 0.5);
  const blob = (x, y, rx, ry, col, al) => {
    c.save(); c.translate(X(x), Y(y)); c.scale(rx * PX, ry * PX);
    const gr = c.createRadialGradient(0, 0, 0, 0, 0, 1); gr.addColorStop(0, rgba(col, al)); gr.addColorStop(0.55, rgba(col, al * 0.55)); gr.addColorStop(1, rgba(col, 0));
    c.fillStyle = gr; c.beginPath(); c.arc(0, 0, 1, 0, 6.3); c.fill(); c.restore();
  };
  // soft shadows first
  blob(0, -8.6, 5.6, 3.6, mixc(skin, hairc, 0.6), 0.26);
  for (let i = 0; i < 3800; i++) {                                       // stubble
    const sx = (((i * 0.6180339) % 1) - 0.5) * 12.4, sy = -11.6 + ((i * 0.754877) % 1) * 7.2;
    if ((Math.abs(sx) < 2.7 && sy > -8.15 && sy < -6.25) || Math.abs(sx) > 6.2 - 0.25 * (sy + 11.6) * 0 - Math.max(0, sy + 7) * 0.9) continue;
    c.fillStyle = rgba(hairc, 0.2 + 0.25 * ((i * 0.3247) % 1)); c.fillRect(X(sx), Y(sy), 1.6, 2.2);
  }                 // a faint shaved beard area
  blob(0, -5.6, 2.6, 1.0, mixc(skin, hairc, 0.6), 0.14);
  [-1, 1].forEach(s => {
    blob(s * 3.1, 0.35, 2.3, 1.35, shade, 0.5); blob(s * 3.2, -1.15, 1.7, 0.5, shade, 0.26);                         // eye socket
    blob(s * 1.55, -0.3, 0.9, 2.2, shade, 0.16);                         // side of the nose
    blob(s * 1.95, -4.6, 0.75, 0.7, shade, 0.22);                        // crease round the nostril wing
    blob(s * 3.3, -6.2, 0.8, 2.0, shade, 0.07);                          // line from nose to mouth corner
  });
  blob(0, -5.25, 1.5, 0.5, shade, 0.34);                                 // under the nose
  blob(0, -8.75, 1.9, 0.55, shade, 0.22);                                // under the lower lip
  [-1, 1].forEach(s => {
    // brow: a tapered bar that sits low and level, built from short hair strokes
    c.save(); c.lineCap = 'round';
    for (let i = 0; i < 170; i++) {
      const t = (i * 0.6180339) % 1, r = (i * 0.754877) % 1, bx = 1.15 + 4.2 * t;
      const mid = 1.66 - 0.36 * (1 - t) * (1 - t) + 0.55 * Math.sin(Math.min(1, t * 1.25) * 1.9) - 0.42 * t * t, thick = 0.26 * (1 - 0.62 * t * t) * (t < 0.08 ? 0.6 + 5 * t : 1);
      const by = mid + (r - 0.5) * 2 * thick, ln = 0.34, an = 0.5 - 0.75 * t;
      c.strokeStyle = rgba(hairc, 0.6); c.lineWidth = 2.6;
      c.beginPath(); c.moveTo(X(s * bx), Y(by)); c.lineTo(X(s * (bx + ln * Math.cos(an))), Y(by + ln * Math.sin(an))); c.stroke();
    }
    c.restore();
    // eye
    const ex = s * 3.2, xi = s * 1.85, xo = s * 4.55, yi = -0.12, yo = 0.10;
    const almond = () => { c.beginPath(); c.moveTo(X(xi), Y(yi)); c.quadraticCurveTo(X(ex - s * 0.25), Y(0.72), X(xo), Y(yo)); c.quadraticCurveTo(X(ex + s * 0.1), Y(-0.78), X(xi), Y(yi)); };
    c.save(); almond(); c.clip();
    c.fillStyle = 'rgb(214,206,196)'; c.fillRect(X(-8), Y(2), CW, 4 * PX);
    blob(xi, 0, 0.9, 0.9, [120, 80, 70], 0.35); blob(xo, 0, 0.9, 0.9, [90, 70, 62], 0.4);
    let gr = c.createRadialGradient(X(ex), Y(0.06), 0, X(ex), Y(0.06), 0.62 * PX);
    gr.addColorStop(0, 'rgb(34,20,12)'); gr.addColorStop(0.45, 'rgb(58,35,18)'); gr.addColorStop(0.85, 'rgb(46,27,14)'); gr.addColorStop(1, 'rgb(18,10,6)');
    c.fillStyle = gr; c.beginPath(); c.arc(X(ex), Y(0.06), 0.62 * PX, 0, 6.3); c.fill();
    c.fillStyle = 'rgb(6,4,3)'; c.beginPath(); c.arc(X(ex), Y(0.06), 0.27 * PX, 0, 6.3); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.75)'; c.beginPath(); c.arc(X(ex - 0.2), Y(0.26), 0.085 * PX, 0, 6.3); c.fill();
    gr = c.createLinearGradient(0, Y(0.6), 0, Y(0.05)); gr.addColorStop(0, 'rgba(10,6,4,0.62)'); gr.addColorStop(1, 'rgba(10,6,4,0)');
    c.fillStyle = gr; c.fillRect(X(-8), Y(1), CW, 1.2 * PX);                   // the upper lid's shadow on the eye
    c.restore();
    c.lineCap = 'round';
    c.strokeStyle = rgba(hex(team.skin, 0.12), 0.95); c.lineWidth = 4.6;      // upper lid and lashes
    c.beginPath(); c.moveTo(X(xi), Y(yi)); c.quadraticCurveTo(X(ex - s * 0.25), Y(0.72), X(xo), Y(yo)); c.stroke();
    c.strokeStyle = rgba(shade, 0.55); c.lineWidth = 2;                         // lower lid
    c.beginPath(); c.moveTo(X(xo), Y(yo)); c.quadraticCurveTo(X(ex + s * 0.1), Y(-0.78), X(xi), Y(yi)); c.stroke();
    c.strokeStyle = rgba(shade, 0.4); c.lineWidth = 3;                          // fold of the upper lid
    c.beginPath(); c.moveTo(X(xi + s * 0.15), Y(0.42)); c.quadraticCurveTo(X(ex - s * 0.2), Y(1.22), X(xo - s * 0.05), Y(0.52)); c.stroke();
    // nostril
    c.fillStyle = rgba(hex(team.skin, 0.1), 0.85); c.beginPath(); c.ellipse(X(s * 0.92), Y(-4.88), 0.42 * PX, 0.2 * PX, -s * 0.25, 0, 6.3); c.fill();
  });
  // lips
  c.fillStyle = rgba(lip, 0.6);
  c.beginPath(); c.moveTo(X(-2.45), Y(-6.98)); c.quadraticCurveTo(X(-1.2), Y(-6.5), X(-0.55), Y(-6.33)); c.quadraticCurveTo(X(0), Y(-6.55), X(0.55), Y(-6.33)); c.quadraticCurveTo(X(1.2), Y(-6.5), X(2.45), Y(-6.98));
  c.quadraticCurveTo(X(0), Y(-7.12), X(-2.45), Y(-6.98)); c.fill();
  c.fillStyle = rgba(lip, 0.5);
  c.beginPath(); c.moveTo(X(-2.45), Y(-6.98)); c.quadraticCurveTo(X(0), Y(-7.12), X(2.45), Y(-6.98)); c.quadraticCurveTo(X(1.3), Y(-8.0), X(0), Y(-8.02)); c.quadraticCurveTo(X(-1.3), Y(-8.0), X(-2.45), Y(-6.98)); c.fill();
  blob(0, -7.6, 1.2, 0.3, [255, 235, 225], 0.10);
  c.strokeStyle = rgba(hex(team.skin, 0.14), 0.9); c.lineWidth = 3; c.lineCap = 'round';
  c.beginPath(); c.moveTo(X(-2.5), Y(-7.0)); c.quadraticCurveTo(X(-1.0), Y(-7.02), X(0), Y(-7.1)); c.quadraticCurveTo(X(1.0), Y(-7.02), X(2.5), Y(-7.0)); c.stroke();
  // the marks of a long career: frown lines, an old scar through one brow and another on the cheek
  const stroke = (pts, col, al, w) => { c.strokeStyle = rgba(col, al); c.lineWidth = w; c.lineCap = 'round'; c.beginPath(); c.moveTo(X(pts[0]), Y(pts[1])); c.quadraticCurveTo(X(pts[2]), Y(pts[3]), X(pts[4]), Y(pts[5])); c.stroke(); };
  const pale = mixc(skin, [255, 232, 220], 0.5);
  stroke([-0.5, 2.7, -0.38, 2.1, -0.5, 1.5], shade, 0.4, 3); stroke([0.5, 2.7, 0.38, 2.1, 0.5, 1.5], shade, 0.4, 3);
  stroke([-3.6, 4.5, 0, 4.9, 3.6, 4.5], shade, 0.2, 3); stroke([-3.2, 5.7, 0, 6.05, 3.2, 5.7], shade, 0.16, 3);
  stroke([-3.5, 3.0, -3.3, 2.2, -3.7, 1.35], pale, 0.85, 4.5); stroke([-3.5, 3.0, -3.3, 2.2, -3.7, 1.35], shade, 0.25, 1.2);
  stroke([4.9, -2.5, 4.3, -3.2, 3.7, -3.5], pale, 0.6, 3.5);
  stroke([-0.5, -0.2, 0, -0.05, 0.6, -0.3], pale, 0.5, 3);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}

// ---- materials
// small smooth noise used by all skin: stops the tone looking like flat plastic and breaks up bruises and sweat
export const SKIN_GLSL = `
float skHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float skNoise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(skHash(i), skHash(i + vec3(1,0,0)), f.x), mix(skHash(i + vec3(0,1,0)), skHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(skHash(i + vec3(0,0,1)), skHash(i + vec3(1,0,1)), f.x), mix(skHash(i + vec3(0,1,1)), skHash(i + vec3(1,1,1)), f.x), f.y), f.z); }
float skG(float dx, float sx, float dy, float sy) { return exp(-(dx * dx) / (sx * sx) - (dy * dy) / (sy * sy)); }
uniform float uSweat; uniform float uWearF; uniform float uWearB; uniform float uSide; uniform float uLow;
float skSeg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
float gBlood = 0.0; float gSkin = 1.0; float gGrain = 0.5; float gCloth = 0.7;
`;
function headMaterial(team, U) {
  const m = new THREE.MeshStandardMaterial({ color: team.skin, roughness: 0.6, metalness: 0 });
  const tex = faceTexture(team);
  m.onBeforeCompile = sh => {
    sh.uniforms.uFace = { value: tex }; sh.uniforms.uHairCol = { value: new THREE.Color(team.hair) }; Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aLocal; attribute float aTint; attribute float aHair; varying vec3 vHP; varying float vTint; varying float vHair;')
      .replace('#include <common>', '#include <common>\nuniform float uWearF; uniform float uSide;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vHP = aLocal; vTint = aTint; vHair = aHair;
      {  // swelling grows with the punishment taken: brow and upper lid, cheekbone, a little at the lip; one eye takes more than the other
        float ax = abs(aLocal.x), sd = aLocal.x * uSide > 0.0 ? 1.0 : 0.5, y = aLocal.y;
        float sw = sd * (0.60 * exp(-pow((ax - 3.5) / 1.8, 2.0) - pow((y - 0.8) / 1.0, 2.0)) + 0.50 * exp(-pow((ax - 4.7) / 1.9, 2.0) - pow((y + 2.1) / 1.5, 2.0)))
                 + 0.16 * exp(-pow(aLocal.x / 2.0, 2.0) - pow((y + 7.2) / 0.8, 2.0));
        transformed += objectNormal * sw * uWearF * step(1.0, aLocal.z) * step(0.999, aTint);
      }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + SKIN_GLSL + 'uniform sampler2D uFace; uniform vec3 uHairCol; varying vec3 vHP; varying float vTint; varying float vHair;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        float ax = abs(vHP.x), y = vHP.y, isEar = 1.0 - step(0.999, vTint);
        float front = smoothstep(1.0, 4.0, vHP.z) * (1.0 - isEar);
        float sd = vHP.x * uSide > 0.0 ? 1.0 : 0.5, hurt = uWearF * sd;
        gGrain = skNoise(vHP * 2.6); float blotch = skNoise(vHP * 0.9 + 7.0);
        vec3 skin = diffuseColor.rgb * (0.955 + 0.09 * skNoise(vHP * 0.45));
        // living colour: a little more blood in the cheeks, nose and ears
        float flush = front * (0.55 * skG(ax - 4.4, 2.0, y + 2.6, 2.0) + 0.45 * skG(vHP.x, 1.5, y + 3.6, 1.4)) + 0.6 * isEar;
        skin *= mix(vec3(1.0), vec3(1.07, 0.94, 0.93), clamp(flush, 0.0, 1.0));
        vec4 fc = texture2D(uFace, vec2((vHP.x + 8.0) / 16.0, (y + 12.0) / 24.0));
        // a badly swollen eye starts to close
        float shut = smoothstep(0.45, 1.0, hurt), lid = mix(1.0, -0.15, shut);
        fc.a *= 1.0 - step(1.7, ax) * step(ax, 4.7) * step(-0.9, y) * step(y, 1.0) * smoothstep(lid - 0.15, lid + 0.05, y) * smoothstep(0.45, 0.6, hurt);
        skin = mix(skin, fc.rgb, fc.a * front);
        // damage: first the skin reddens, then bruises come up under the eye and on the cheekbone, and late on a small cut by the brow
        float red = hurt * front * (skG(ax - 4.6, 2.2, y + 1.8, 1.8) + 0.8 * skG(ax - 3.3, 1.9, y - 1.3, 0.9) + 0.5 * skG(vHP.x, 1.2, y + 1.5, 2.0));
        skin = mix(skin, skin * vec3(1.16, 0.66, 0.64), clamp(red, 0.0, 1.0) * 0.75);
        float br = smoothstep(0.3, 1.0, hurt) * front * (skG(ax - 3.4, 1.6, y + 0.95, 0.65) + 0.6 * skG(ax - 4.9, 1.4, y + 2.3, 1.0) + 0.5 * skG(ax - 3.5, 1.7, y - 0.9, 0.5)) * (0.55 + 0.9 * blotch);
        skin = mix(skin, skin * vec3(0.50, 0.30, 0.46), clamp(br, 0.0, 1.0) * 0.7);
        vec3 blood = vec3(0.16, 0.008, 0.008); float wob = (skNoise(vHP * 1.3) - 0.5), rag = 0.6 + 0.8 * skNoise(vHP * 9.0);
        float c1 = smoothstep(0.26, 0.38, uWearF), c2 = smoothstep(0.48, 0.6, uWearF), c3 = smoothstep(0.7, 0.82, uWearF);
        float d1 = skSeg(vHP.xy, vec2(uSide * 3.0, 2.85), vec2(uSide * 4.5, 2.5));          // on the brow
        float d2 = skSeg(vHP.xy, vec2(-uSide * 4.9, 1.25), vec2(-uSide * 5.4, 0.2));        // the corner of the other eye
        float d3 = skSeg(vHP.xy, vec2(-0.6, 1.25), vec2(0.5, 0.95));                        // the bridge of the nose
        float d4 = skSeg(vHP.xy, vec2(uSide * 2.2, -1.5), vec2(uSide * 4.5, -1.95));        // under the eye, only when nearly beaten
        float cut = max(max(c1 * (1.0 - smoothstep(0.05, 0.15 * rag, d1)), c2 * (1.0 - smoothstep(0.04, 0.13 * rag, d2))), max(c3 * (1.0 - smoothstep(0.035, 0.11 * rag, d3)), uLow * (1.0 - smoothstep(0.08, 0.24 * rag, d4))));
        float sore = c1 * exp(-d1 * 2.2) + c2 * exp(-d2 * 2.4) + c3 * exp(-d3 * 2.6) + uLow * exp(-d4 * 1.8);
        // blood runs down from the brow past the eye, and from the cut under the eye down the cheek
        float l1 = 5.5 * c1 * smoothstep(0.35, 1.0, uWearF), t1 = 2.6 - y, l4 = 6.5 * uLow, t4 = -1.8 - y;
        float run = (1.0 - smoothstep(0.05, 0.19 * rag, abs(vHP.x - uSide * (4.75 + 0.5 * wob)))) * step(0.0, t1) * (1.0 - smoothstep(l1 - 0.7, l1, t1)) * step(0.05, l1);
        run = max(run, (1.0 - smoothstep(0.08, 0.27 * rag, abs(vHP.x - uSide * (3.4 + 0.9 * wob)))) * step(0.0, t4) * (1.0 - smoothstep(l4 - 0.9, l4, t4)) * step(0.05, l4));
        skin = mix(skin, skin * vec3(1.2, 0.55, 0.52), clamp(sore, 0.0, 1.0) * 0.6 * front);
        skin = mix(skin, blood * 1.5, run * 0.85 * front);
        skin = mix(skin, blood, cut * front); gBlood = max(cut, run) * front;
        skin = mix(skin, uHairCol, 0.38 * smoothstep(-1.6, 0.0, vHair) * (1.0 - isEar));   // the scalp shows through at the faded edge
        diffuseColor.rgb = skin * vTint;
      }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(roughnessFactor, 0.36 + 0.16 * gGrain, uSweat), 0.18, gBlood);');
  };
  return m;
}
function hairMaterial(team) {
  const m = new THREE.MeshStandardMaterial({ color: team.hair, roughness: 0.95 });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aHair; varying float vHair;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHair = aHair;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHair;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vHair < 0.0) discard;');
  };
  return m;
}

// Adds the head and hair to a fighter. `src` is the body's skinned mesh (the new meshes share its skeleton).
export function addHead(src, team, U) {
  const bi = src.skeleton.bones.findIndex(b => b.name === 'mixamorigHead');
  const geo = geometries(bi), made = [];
  [[geo.head, headMaterial(team, U)], [geo.hair, hairMaterial(team)]].forEach(([g, mat]) => {
    const mesh = new THREE.SkinnedMesh(g, mat);
    mesh.position.copy(src.position); mesh.quaternion.copy(src.quaternion); mesh.scale.copy(src.scale);
    src.parent.add(mesh); mesh.updateMatrixWorld(true);
    mesh.bind(src.skeleton, src.bindMatrix);
    mesh.frustumCulled = false; mesh.castShadow = true;      // the face takes no cast shadows: the brow's own hard shadow hid the eyes
    made.push(mesh);
  });
  return { head: made[0], hair: made[1] };
}

// A head on its own (no skeleton): the centre of the group is eye level, the nose points along +z. Sizes in metres.
export function makeHead(team, U) {
  const geo = geometries(0), g = new THREE.Group();
  [[geo.head, headMaterial(team, U)], [geo.hair, hairMaterial(team)]].forEach(([ge, mat]) => {
    const m = new THREE.Mesh(ge, mat); m.scale.setScalar(0.01); m.position.set(-HC[0] * 0.01, -HC[1] * 0.01, -HC[2] * 0.01); m.frustumCulled = false; g.add(m);
  });
  return g;
}
