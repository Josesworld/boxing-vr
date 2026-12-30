// A lace up boxing glove, shaped like a real 10 oz fight glove: a padded fist that curls at the tip, an attached thumb,
// and a long cuff with a lace panel on the palm side, a bound edge and a label on the back.
// Built in the glove's own frame (centimetres): T towards the thumb, L along the hand from the wrist, P towards the palm.
import * as THREE from 'three';
import { surface } from './head.js';

const g = (d, s) => Math.exp(-(d * d) / (s * s));
const sst = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const PROFILE = [[-7.5, 4.25], [-6.6, 4.3], [-3, 4.5], [0.5, 4.65], [2.5, 5.3], [5.5, 6.5], [9.5, 7.0], [13, 6.6]];
function radius(L) {
  if (L >= 13) return 6.6 * Math.sqrt(Math.max(0, 1 - Math.pow((L - 13) / 4.2, 2)));      // a round end, like a closed fist
  for (let i = 1; i < PROFILE.length; i++) if (L <= PROFILE[i][0]) { const a = PROFILE[i - 1], b = PROFILE[i], t = sst(a[0], b[0], L); return a[1] + (b[1] - a[1]) * (0.5 * t + 0.5 * (L - a[0]) / (b[0] - a[0])); }
  return 0;
}
function mitt(u, v) {
  const L = -7.5 + 24.7 * v, r = v > 0.9985 ? 0 : radius(L), cu = Math.cos(u), su = Math.sin(u), fist = sst(0, 4.5, L);
  let T = r * cu * (0.93 + 0.05 * fist), P = r * su * (0.93 - 0.13 * fist) * (su > 0 ? 1 - 0.12 * fist : 1);
  P -= 0.9 * Math.max(0, -su) * g(L - 11.5, 3.6);            // padding over the knuckles
  P += 1.4 * sst(9, 17.2, L);                                // the fist curls towards the palm
  return [T, L, P];
}
function thumb(u, v) {
  const b = (v - 0.5) * Math.PI, cb = Math.cos(b), l = 4.9 * Math.sin(b);
  return [4.5 + 2.6 * cb * Math.cos(u) - 0.22 * l, 7.2 + l, 1.3 + 2.3 * cb * Math.sin(u) + 0.05 * l];
}

const GEO = {};
function geometry(side) {                                    // side: -1 for the left hand, +1 for the right (which way the thumb points on the bone)
  if (GEO[side]) return GEO[side];
  const loc = { pos: [], nor: [], tint: [], idx: [] };
  const wrap = fn => (u, v) => { const p = fn(u, v); return [side * p[0], p[1], p[2]]; };      // the hand bone's own axes: x thumb side, y along the hand, z palm
  surface(wrap(mitt), 56, 64, -Math.PI, Math.PI, 0, 1, [0, 6, 0], loc, [10, 9]);
  surface(wrap(thumb), 28, 24, -Math.PI, Math.PI, 0, 1, [side * 4.5, 7.2, 1.3], loc, [6, 4]);
  const n = loc.pos.length / 3, gl = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { gl[i * 3] = side * loc.pos[i * 3]; gl[i * 3 + 1] = loc.pos[i * 3 + 1]; gl[i * 3 + 2] = loc.pos[i * 3 + 2]; }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(loc.pos), 3)); geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(loc.nor), 3));
  geo.setAttribute('aG', new THREE.BufferAttribute(gl, 3)); geo.setAttribute('aGrid', new THREE.BufferAttribute(new Float32Array(loc.grid), 2)); geo.setIndex(loc.idx);
  return (GEO[side] = geo);
}

function material(team) {
  const m = new THREE.MeshStandardMaterial({ color: team.glove, roughness: 0.4, metalness: 0.0 });
  m.onBeforeCompile = sh => {
    sh.uniforms.uTrim = { value: new THREE.Color(team.trim) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aG; varying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = aG;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
      uniform vec3 uTrim; varying vec3 vG; float gRough = 0.4;
      float glHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float glNoise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(glHash(i), glHash(i + vec3(1,0,0)), f.x), mix(glHash(i + vec3(0,1,0)), glHash(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(glHash(i + vec3(0,0,1)), glHash(i + vec3(1,0,1)), f.x), mix(glHash(i + vec3(0,1,1)), glHash(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        float T = vG.x, L = vG.y, P = vG.z, aa = max(fwidth(L), 0.03);
        float grain = glNoise(vG * 3.5), wear = glNoise(vG * 0.7 + 4.0);
        vec3 leather = diffuseColor.rgb * (0.90 + 0.12 * wear) * (0.97 + 0.06 * grain);
        leather *= 1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.22, abs(L - 1.7)));                                           // seam where the cuff joins
        gRough = 0.34 + 0.14 * grain;
        vec3 col = leather;
        // the lace panel on the inside of the wrist: a darker strip crossed by white laces
        float panel = smoothstep(0.5, 1.2, P) * (1.0 - smoothstep(1.7, 2.0, abs(T))) * (1.0 - smoothstep(3.2, 3.5, L));
        float la = abs(fract((L + T * 1.1) / 1.9) - 0.5), lb = abs(fract((L - T * 1.1) / 1.9) - 0.5);
        float lace = (1.0 - smoothstep(0.07, 0.11, min(la, lb))) * (1.0 - smoothstep(1.3, 1.5, abs(T))) * step(-6.4, L);
        col = mix(col, mix(leather * 0.42, vec3(0.86), lace), panel);
        // the label on the back of the cuff, and the bound edge
        float label = (1.0 - smoothstep(-1.2, -0.6, P)) * (1.0 - smoothstep(2.5, 2.7, abs(T))) * smoothstep(-5.4, -5.2, L) * (1.0 - smoothstep(-1.4, -1.2, L));
        float mark = 1.0 - smoothstep(0.9, 1.0, abs(T) / 1.5 + abs(L + 3.3) / 1.3);
        col = mix(col, mix(uTrim, leather, mark), label);
        float edge = 1.0 - smoothstep(-6.5 - aa, -6.5 + aa, L);
        col = mix(col, uTrim * 0.93, edge);
        gRough = mix(gRough, 0.7, max(edge, max(label * (1.0 - mark), panel * lace)));
        diffuseColor.rgb = col;
      }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = gRough;');
  };
  return m;
}

export function addGloves(model, team) {
  const mat = material(team), made = [];
  ['Left', 'Right'].forEach(side => {
    const hand = model.getObjectByName('mixamorig' + side + 'Hand');
    if (!hand) return;
    const glove = new THREE.Mesh(geometry(side === 'Left' ? -1 : 1), mat);
    glove.castShadow = true; hand.add(glove); made.push(glove);      // no cast shadows on the glove itself: they made the thumb crease look like a hole
  });
  return made;
}
