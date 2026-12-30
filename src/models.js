// Ring and wireframe boxers, all built in code. No downloaded models or animations.
import * as THREE from 'three';
import { makeHead, SKIN_GLSL } from './head.js';
import { addGloves } from './glove.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

// Colours of the opponent: skin, hair, trunks, boots.
export const TEAM = { skin: 0xb98562, hair: 0x15100c, trunks: 0xa01212, trim: 0xf2f2f2, boot: 0x15171b, glove: 0xb81a14 };
const C = k => new THREE.Color(TEAM[k]);
const SKIN = C('skin'), TR = C('trunks'), WH = C('trim'), BOOT = C('boot');

// a limb turned on a lathe along +y. Each profile row is [height, radius, colour]; the colour is baked into the surface.
function limbGeo(profile, around = 20) {
  const g = new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(p[1], p[0])), around);
  const n = g.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const c = profile[i % profile.length][2] || SKIN; col.set([c.r, c.g, c.b], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
function ball(r, c = SKIN) {
  const g = new THREE.SphereGeometry(r, 16, 12), n = g.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
const UPPER = limbGeo([[0, 0.066], [0.18, 0.076], [0.42, 0.077], [0.7, 0.062], [1, 0.05]]);
const FORE = limbGeo([[0, 0.049], [0.2, 0.061], [0.5, 0.054], [0.8, 0.041], [1, 0.036]]);
// thigh: loose satin shorts to just above the knee, then skin
const THIGH = limbGeo([[0, 0.001, TR], [0.04, 0.098, TR], [0.5, 0.104, TR], [0.565, 0.106, TR], [0.57, 0.107, WH], [0.65, 0.108, WH], [0.652, 0.085, TR], [0.655, 0.076], [0.9, 0.062], [1, 0.059]]);
// shin: bare calf, then a laced boot
const SHIN = limbGeo([[0, 0.057], [0.28, 0.068], [0.5, 0.05], [0.505, 0.054, WH], [0.55, 0.054, WH], [0.555, 0.053, BOOT], [0.8, 0.046, BOOT], [1, 0.05, BOOT]]);
const NECK = limbGeo([[0, 0.064], [0.5, 0.058], [1, 0.06]], 16);
// torso from the hips (0) to the base of the neck (1); radii in metres, squashed front to back when placed
const TORSO = limbGeo([[0, 0.001], [0.02, 0.125], [0.15, 0.127], [0.3, 0.122], [0.42, 0.128], [0.55, 0.158], [0.68, 0.186], [0.8, 0.198], [0.87, 0.196], [0.92, 0.165], [0.96, 0.115], [1, 0.07]], 40);   // shoulders rise high: little neck shows
// boxing trunks in one piece: a wide 10 cm waistband worn high, then loose satin hanging to mid thigh with a white hem
const HIPS = limbGeo([[-0.275, 0.18, WH], [-0.238, 0.179, WH], [-0.234, 0.178, TR], [-0.1, 0.17, TR], [0, 0.157, TR], [0.05, 0.143, TR], [0.052, 0.146, WH], [0.15, 0.139, WH], [0.152, 0.12, TR], [0.153, 0.001, TR]], 40);
const JOINT = ball(1), SHOE = ball(1, BOOT);

// skin, cloth and boots share one material. kind: 'limb', 'torso' (sculpted chest and six pack, bruising) or 'trunks' (satin shorts).
function bodyMaterial(U, kind) {
  const torso = kind === 'torso', trunks = kind === 'trunks';
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: trunks ? THREE.DoubleSide : THREE.FrontSide });
  m.customProgramCacheKey = () => kind;      // three different shaders from one function
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', `#include <begin_vertex>
      vP = position;` + (torso ? `
      { float ax = abs(position.x), fr = smoothstep(0.0, 0.06, position.z);
        transformed += normal * fr * 0.02 * exp(-pow((ax - 0.085) / 0.06, 2.0) - pow((position.y - 0.72) / 0.075, 2.0)); }` : ''));
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + SKIN_GLSL + 'varying vec3 vP; float gH = 0.0; float gRough = -1.0;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      { gGrain = skNoise(vP * 70.0); diffuseColor.rgb *= 0.94 + 0.12 * skNoise(vP * 16.0);` + (torso ? `
        float ax = abs(vP.x), t = vP.y, front = smoothstep(0.0, 0.05, vP.z);
        // the shape of the muscles, as a height in metres (it bends the light, see below)
        float edge = 0.632 + 4.0 * (ax - 0.085) * (ax - 0.085);                                        // the lower line of the chest
        float pec = smoothstep(0.006, 0.03, ax) * (1.0 - smoothstep(0.15, 0.2, ax)) * smoothstep(edge - 0.004, edge + 0.03, t) * (1.0 - smoothstep(0.78, 0.9, t));
        float col = smoothstep(0.004, 0.018, ax) * (1.0 - smoothstep(0.056, 0.076, ax)), rows = 0.0;
        for (int i = 0; i < 3; i++) { float d = t - (0.41 + 0.08 * float(i)); rows += smoothstep(-0.04, -0.016, d) * (1.0 - smoothstep(0.016, 0.04, d)); }
        float low = smoothstep(0.2, 0.24, t) * (1.0 - smoothstep(0.34, 0.37, t));                      // the long lower pair, under the navel
        float obl = skG(ax - 0.115, 0.028, t - 0.45, 0.11) * (0.6 + 0.4 * sin(t * 95.0 + ax * 30.0));  // ribs and side muscle
        float clav = exp(-pow((t - (0.925 - 0.22 * ax)) / 0.011, 2.0)) * smoothstep(0.015, 0.04, ax) * (1.0 - smoothstep(0.13, 0.18, ax));
        gH = front * (0.016 * pec + 0.009 * col * (rows + 0.7 * low) + 0.004 * obl + 0.004 * clav);
        // soft shadow in the grooves
        float sh = 0.2 * skG(ax, 0.009, t - 0.5, 0.25) + 0.34 * exp(-pow((t - edge + 0.004) / 0.014, 2.0)) * smoothstep(0.008, 0.04, ax) * (1.0 - smoothstep(0.14, 0.18, ax));
        float abw = 1.0 - smoothstep(0.05, 0.078, ax);
        for (int i = 0; i < 4; i++) sh += 0.13 * abw * exp(-pow((t - (0.37 + 0.08 * float(i))) / 0.007, 2.0));
        sh += 0.18 * skG(ax - 0.078, 0.007, t - 0.44, 0.15) + 0.6 * skG(ax, 0.008, t - 0.33, 0.012);
        diffuseColor.rgb *= 1.0 - front * clamp(sh, 0.0, 0.6);
        diffuseColor.rgb *= 1.0 + 0.1 * front * (pec + col * rows - 0.5);                              // a little light on the raised muscle
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.62, 0.36, 0.3), front * skG(ax - 0.1, 0.012, t - 0.67, 0.011));
        float hurt = uWearB * front * (skG(ax - 0.115, 0.05, t - 0.47, 0.1) + 0.5 * skG(ax, 0.06, t - 0.42, 0.07)) * (0.5 + skNoise(vP * 28.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.15, 0.6, 0.6), clamp(hurt, 0.0, 1.0) * 0.7);` : '') + (trunks ? `
        float ax = abs(vP.x), y = vP.y, band = step(0.052, y);
        float fold = skNoise(vec3(atan(vP.x, vP.z) * 7.0, y * 4.0, 2.0));                              // loose satin hangs in folds
        diffuseColor.rgb *= mix(0.8 + 0.4 * fold, 1.0, band);
        gH = (1.0 - band) * 0.012 * fold;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9), (1.0 - band) * (1.0 - smoothstep(0.022, 0.03, abs(vP.z))) * step(-0.232, y));   // side stripe
        diffuseColor.rgb *= 1.0 - 0.45 * (1.0 - band) * (1.0 - smoothstep(0.002, 0.007, ax));          // the seam down the middle
        diffuseColor.rgb *= 1.0 - 0.4 * skG(ax, 0.035, y + 0.275, 0.13) * step(0.0, vP.z);             // shadow between the legs
        diffuseColor.rgb *= 1.0 - 0.13 * band * step(0.5, fract(y * 105.0));                           // elastic rows on the waistband
        float label = band * step(0.0, vP.z) * (1.0 - smoothstep(0.036, 0.04, ax)) * smoothstep(0.072, 0.076, y) * (1.0 - smoothstep(0.124, 0.128, y));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${TR.r.toFixed(3)}, ${TR.g.toFixed(3)}, ${TR.b.toFixed(3)}), label);
        gRough = mix(0.36, 0.7, band);` : '') + `
      }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = gRough > 0.0 ? gRough : mix(roughnessFactor, 0.34 + 0.18 * gGrain, uSweat);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      {  // bend the surface normal by the muscle height, so the light picks the muscles out
        vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx);
        float det = dot(sx, r1); vec3 grad = sign(det) * (dFdx(gH) * r1 + dFdy(gH) * r2);
        normal = normalize(abs(det) * normal - 1.6 * grad);
      }`);
  };
  return m;
}

const between = (mesh, a, b) => {
  mesh.position.copy(a);
  const d = b.clone().sub(a), len = d.length();
  mesh.scale.set(1, len, 1);
  mesh.quaternion.setFromUnitVectors(UP, d.divideScalar(len || 1));
};
// two bone IK: where the middle joint goes, and the reachable end point
function ik(root, target, l1, l2, pole) {
  const d = target.clone().sub(root), dist = Math.min(l1 + l2 - 0.002, Math.max(0.08, d.length()));
  d.normalize();
  const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const side = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
  return [root.clone().addScaledVector(d, a).addScaledVector(side, h), root.clone().addScaledVector(d, dist)];
}

export function makeGlove(color, side) {
  const holder = new THREE.Group(), bone = new THREE.Group();
  bone.name = 'mixamorig' + (side < 0 ? 'Left' : 'Right') + 'Hand';   // only a label the glove builder looks for
  holder.add(bone);
  const [mesh] = addGloves(holder, { glove: color, trim: 0xf2f2f2 });   // solid leather with laces, cuff and thumb
  mesh.scale.setScalar(0.0112);
  const cap = new THREE.Mesh(new THREE.CircleGeometry(4.3, 28), new THREE.MeshBasicMaterial({ color: 0x0a0d14, side: THREE.DoubleSide }));
  cap.rotation.x = Math.PI / 2; cap.position.y = -7.2; mesh.add(cap);      // close the open end of the cuff
  return { holder, bone, mesh };
}

// Fighter space: +z towards the opponent, +x to the fighter's own left, y up from the floor.
export class Boxer {
  constructor(scene) {
    this.root = new THREE.Group(); scene.add(this.root);
    // damage shown on the skin: wear on the face and body (0 to 1), a cut under one eye when nearly beaten, sweat
    this.U = { uSweat: { value: 0.2 }, uWearF: { value: 0 }, uWearB: { value: 0 }, uSide: { value: Math.random() < 0.5 ? -1 : 1 }, uLow: { value: 0 } };
    this.dmg = { face: 0, body: 0, low: 0, sweat: 0.2 };
    const mat = bodyMaterial(this.U, 'limb');
    const part = (geo, m = mat) => { const x = new THREE.Mesh(geo, m); this.root.add(x); return x; };
    this.torso = part(TORSO, bodyMaterial(this.U, 'torso')); this.hips = part(HIPS, bodyMaterial(this.U, 'trunks')); this.neck = part(NECK);
    this.head = makeHead(TEAM, this.U); this.root.add(this.head);
    this.arm = [1, -1].map(s => ({ s, up: part(UPPER), fore: part(FORE), delt: part(JOINT), elbow: part(JOINT), glove: makeGlove(TEAM.glove, s > 0 ? -1 : 1) }));
    this.arm.forEach(a => this.root.add(a.glove.holder));
    this.leg = [1, -1].map(s => ({ s, thigh: part(THIGH), shin: part(SHIN), knee: part(JOINT), foot: part(SHOE) }));
    this.jolt = V(0, 0, 0); this.joltV = V(0, 0, 0); this.walk = 0; this.fall = 0;
    this.headPos = V(0, 1.65, 0); this.chest = V(0, 1.3, 0); this.glovePos = [V(0, 0, 0), V(0, 0, 0)];
  }
  // ease the marks in so nothing pops; now = true sets them at once (new fight, tests)
  showDamage(dt, now) {
    const k = now ? 1 : Math.min(1, dt * 1.2), U = this.U, d = this.dmg;
    U.uWearF.value += (d.face - U.uWearF.value) * k; U.uWearB.value += (d.body - U.uWearB.value) * k;
    U.uLow.value += (d.low - U.uLow.value) * (now ? 1 : Math.min(1, dt * 0.6)); U.uSweat.value += (d.sweat - U.uSweat.value) * k;
  }
  hit(kind, power, body) {
    const k = power ? 1.8 : 1;
    if (body) this.joltV.y -= 1.2 * k;
    else if (kind === 'hook' || kind === 'rhook') this.joltV.x += (Math.random() < 0.5 ? -2.2 : 2.2) * k;
    else this.joltV.z -= 2.0 * k;
  }
  // pose: what the rules say this fighter is doing; aim: the player's head, in fighter space
  update(f, dt, time, aim, eye, moving) {
    for (let i = 0; i < 3; i++) {
      const k = 'xyz'[i];
      this.joltV[k] += (-this.jolt[k] * 90 - this.joltV[k] * 11) * dt; this.jolt[k] += this.joltV[k] * dt;
    }
    const act = f.act, lead = f.stance === 'southpaw' ? 1 : 0, leadS = lead ? -1 : 1;       // arm 0 is the fighter's left
    let sway = Math.sin(time * 2.6) * 0.018, bob = Math.sin(time * 5.2) * 0.012, lean = 0.07, drop = 0;
    if (f.hurtT > 0) sway += Math.sin(time * 7) * 0.05;
    if (act && act.type === 'lean') lean = -0.22;
    if (act && act.type === 'weave') { const u = Math.sin(Math.PI * act.t / act.dur); drop = 0.3 * u; sway += 0.22 * Math.sin(Math.PI * 2 * act.t / act.dur); }
    if (act && act.type === 'shuffle') drop = 0.06;
    const punching = act && act.type === 'punch';
    let ext = 0, wind = 0;
    if (punching) {
      if (act.phase === 'wind') { wind = Math.min(1, act.t / act.tm.wind); ext = Math.max(0, wind - 0.6) / 0.4 * 0.45; }
      else if (act.phase === 'active') ext = 1;
      else ext = Math.max(0, 1 - act.t / (act.rec * 0.7));
      lean += 0.14 * ext + (act.body ? 0.18 * ext : 0);
      if (act.body) drop += 0.14 * Math.max(ext, wind);
    }
    this.fall += ((f.act && f.act.type === 'down' ? 1 : 0) - this.fall) * Math.min(1, dt * 5);
    const H = Math.max(1.3, eye), j = this.jolt;
    const hip = V(sway * 0.4, H * 0.56 - drop * 0.6 + bob, -0.02);
    const chest = V(sway * 0.8 + j.x * 0.3, H - 0.245 - drop + bob + j.y * 0.5, lean * 0.6 + j.z * 0.3);
    const head = V(sway + j.x, H - 0.03 - drop + bob + j.y * 0.4, lean + 0.03 + j.z);
    const base = chest.clone().add(V(0, 0.1, 0));                 // the base of the neck
    between(this.torso, hip, base);
    this.torso.scale.x = 1.08; this.torso.scale.z = 0.7;
    const twist = punching ? (act.kind === 'jab' || act.kind === 'hook' || act.kind === 'upper' ? -0.35 : 0.5) * leadS * ext : 0.28 * -leadS;
    this.torso.rotateY(twist);
    this.hips.position.copy(hip); this.hips.scale.set(1.05, 1, 0.8); this.hips.rotation.y = twist * 0.5;
    between(this.neck, base.clone().add(V(0, -0.02, 0)), head.clone().add(V(0, -0.06, -0.01)));
    this.head.position.copy(head);
    this.head.rotation.set(0.12 - j.z * 1.6, j.x * 2.5, -j.x * 1.2);

    this.arm.forEach((a, i) => {
      const s = a.s, isLead = i === lead;
      const sh = chest.clone().add(V(s * 0.2, 0.012, -Math.sin(twist) * s * 0.18));
      const high = f.guard !== 'low';
      let hand = head.clone().add(V(s * 0.17, -0.34, isLead ? 0.31 : 0.22)), pole = V(s * 0.45, -1, -0.15);   // resting: face open
      if (f.guard === 'high') hand = head.clone().add(V(s * 0.07, -0.05, 0.2)), pole = V(s * 0.05, -1, 0.15);   // block: face covered
      if (!high) hand = chest.clone().add(V(s * 0.12, -0.14, 0.2)), pole = V(s * 0.3, -1, -0.5);
      const mine = punching && (act.kind === 'jab' || act.kind === 'hook' || act.kind === 'upper' ? isLead : !isLead);
      if (mine) {
        const tgt = aim.clone(); if (act.body) tgt.y -= 0.42;
        tgt.add(hand.clone().sub(tgt).normalize().multiplyScalar(0.3));
        const hook = act.kind === 'hook' || act.kind === 'rhook', up = act.kind === 'upper' || act.kind === 'rupper';
        const pull = wind * (1 - ext);                                   // the cock back you can see coming
        const start = hand.clone().add(V(hook ? s * 0.2 * pull : 0, up ? -0.24 * pull : 0, -0.16 * pull));
        hand = start.clone().lerp(tgt, ext);
        const arc = Math.sin(Math.PI * Math.min(1, ext));
        if (hook) { hand.x += s * 0.34 * Math.max(arc, ext * 0.35); pole = V(s, 0.15, -0.2); }
        if (up) hand.y -= 0.3 * arc;
      }
      // the hands glide between poses; a punch goes exactly where it is aimed
      const off = hand.clone().sub(head);
      if (!a.off) a.off = off.clone(); else a.off.lerp(off, mine ? 1 : Math.min(1, dt * 18));
      hand = head.clone().add(a.off);
      const reach = mine ? 1.12 : 1;
      const [elbow, end] = ik(sh, hand, 0.31 * reach, 0.33 * reach, pole);
      between(a.up, sh, elbow); between(a.fore, elbow, end);
      // the shoulder muscle: a long cap lying along the upper arm, its top sunk into the slope of the shoulder
      const ad = elbow.clone().sub(sh).normalize();
      a.delt.position.copy(sh).addScaledVector(ad, 0.06).add(V(s * 0.006, 0, 0)); a.delt.quaternion.setFromUnitVectors(UP, ad); a.delt.scale.set(0.074, 0.112, 0.08); a.elbow.position.copy(elbow); a.elbow.scale.setScalar(0.05);
      const dir = end.clone().sub(elbow).normalize();
      a.glove.holder.position.copy(end).addScaledVector(dir, -0.03);
      const t = mine ? ext : 0, thumb = V(-s * (0.5 + 0.5 * t), 0.2, t - 1);
      thumb.addScaledVector(dir, -thumb.dot(dir)).normalize();
      const x = thumb.multiplyScalar(-s);                               // the thumb is on -x of a left glove, +x of a right one
      a.glove.bone.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, dir, x.clone().cross(dir)));
      a.glove.mesh.material.emissive.setHex(f.guard ? 0x8a6a00 : 0x000000);   // gloves light up gold while he blocks
      this.glovePos[i].copy(end).addScaledVector(dir, 0.07);
    });

    this.walk += moving * dt;
    this.leg.forEach((l, i) => {
      const fwd = (i === lead ? 0.24 : -0.2) + Math.sin(this.walk * 9 + i * Math.PI) * 0.07 * Math.min(1, Math.abs(moving));
      const foot = V(l.s * 0.17, 0.07, fwd), top = hip.clone().add(V(l.s * 0.09, -0.06, 0));
      const [knee, end] = ik(top, foot, H * 0.26, H * 0.27, V(l.s * 0.2, 0, 1));
      between(l.thigh, top, knee); between(l.shin, knee, end);
      l.knee.position.copy(knee); l.knee.scale.setScalar(0.06);
      l.foot.position.copy(end).add(V(0, -0.025, 0.06)); l.foot.scale.set(0.05, 0.045, 0.125);
    });
    this.root.rotation.order = 'YXZ'; this.root.rotation.x = -this.fall * 1.45;
    this.headPos.copy(head); this.chest.copy(chest);
    this.root.updateMatrixWorld(true);
  }
  world(v) { return this.root.localToWorld(v.clone()); }
}

export function buildRing(scene) {
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x2a2420, 1.5));
  const lamp = new THREE.DirectionalLight(0xfff1dd, 2.2); lamp.position.set(1.5, 5, 2); scene.add(lamp);
  const fill = new THREE.DirectionalLight(0xbfd0ff, 0.7); fill.position.set(-2, 3, -3); scene.add(fill);
  scene.background = new THREE.Color(0x05070a);
  scene.fog = new THREE.Fog(0x05070a, 9, 24);
  const line = (w, h, d, color, x, y, z, ry = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color }));
    m.position.set(x, y, z); m.rotation.y = ry; scene.add(m); return m;
  };
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(9.4, 9.4), new THREE.MeshBasicMaterial({ color: 0x141a24 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.005; scene.add(floor);
  const grid = new THREE.GridHelper(9.4, 18, 0x33415a, 0x222c3d); scene.add(grid);
  const R = 4.7;
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) line(0.14, 1.6, 0.14, sx * sz > 0 ? 0xdddddd : (sx > 0 ? 0xff5346 : 0x4f9dff), sx * R, 0.8, sz * R);
  [0.55, 0.95, 1.35].forEach((y, i) => {
    const c = [0x4f9dff, 0xe8e8e8, 0xff5346][i];
    line(2 * R, 0.025, 0.025, c, 0, y, R); line(2 * R, 0.025, 0.025, c, 0, y, -R);
    line(0.025, 0.025, 2 * R, c, R, y, 0); line(0.025, 0.025, 2 * R, c, -R, y, 0);
  });
  const n = 1400, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, r = 7 + Math.random() * 7;
    pos.set([Math.cos(a) * r, 0.2 + (r - 7) * 0.45 + Math.random() * 0.5, Math.sin(a) * r], i * 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0x6b7488, size: 0.09 })));
}
