// Ring and wireframe boxers, all built in code. No downloaded models or animations.
import * as THREE from 'three';
import { wireMaterial } from './wire.js';
import { addGloves } from './glove.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

// a tapered limb along +y from 0 to 1, with the grid attribute the wire material draws
function limbGeo(profile, around = 14, rows = 10) {
  const g = new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(p[1], p[0])), around);
  const uv = g.attributes.uv, grid = new Float32Array(uv.count * 2);
  for (let i = 0; i < uv.count; i++) { grid[i * 2] = uv.getX(i) * around * 0.72; grid[i * 2 + 1] = uv.getY(i) * rows; }
  g.setAttribute('aGrid', new THREE.BufferAttribute(grid, 2));
  g.computeVertexNormals();
  return g;
}
const UPPER = limbGeo([[0, 0.001], [0.03, 0.062], [0.2, 0.072], [0.55, 0.055], [0.95, 0.046], [1, 0.001]]);
const FORE = limbGeo([[0, 0.001], [0.05, 0.05], [0.3, 0.056], [0.75, 0.04], [1, 0.034]]);
const THIGH = limbGeo([[0, 0.001], [0.05, 0.085], [0.3, 0.09], [0.9, 0.058], [1, 0.001]]);
const SHIN = limbGeo([[0, 0.001], [0.05, 0.055], [0.3, 0.065], [0.8, 0.042], [1, 0.045]]);
const NECK = limbGeo([[0, 0.06], [1, 0.052]], 12, 3);
// torso and head are lathes too, squashed front to back
const TORSO = limbGeo([[0, 0.001], [0.01, 0.13], [0.12, 0.125], [0.3, 0.135], [0.5, 0.175], [0.57, 0.17], [0.62, 0.075], [0.63, 0.001]], 22, 12);
const HIPS = limbGeo([[-0.12, 0.001], [-0.11, 0.13], [0.03, 0.15], [0.09, 0.133], [0.1, 0.001]], 22, 6);
const HEAD = limbGeo([[-0.125, 0.001], [-0.115, 0.04], [-0.07, 0.072], [0, 0.095], [0.06, 0.092], [0.105, 0.06], [0.12, 0.001]], 20, 10);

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

export function makeGlove(color, side, hurt = { value: 0 }) {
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
  constructor(scene, color) {
    this.root = new THREE.Group(); scene.add(this.root);
    this.hurt = { value: 0 };
    const mat = wireMaterial(color, this.hurt);
    const trim = wireMaterial(0xffffff, this.hurt);
    const part = (geo, m = mat) => { const x = new THREE.Mesh(geo, m); this.root.add(x); return x; };
    this.torso = part(TORSO); this.hips = part(HIPS, trim); this.head = part(HEAD); this.neck = part(NECK);
    this.arm = [1, -1].map(s => ({ s, up: part(UPPER), fore: part(FORE), glove: makeGlove(color, s > 0 ? -1 : 1, this.hurt) }));
    this.arm.forEach(a => this.root.add(a.glove.holder));
    this.leg = [1, -1].map(s => ({ s, thigh: part(THIGH, trim), shin: part(SHIN), foot: part(new THREE.BoxGeometry(0.1, 0.07, 0.25), new THREE.MeshBasicMaterial({ color, wireframe: true })) }));
    this.jolt = V(0, 0, 0); this.joltV = V(0, 0, 0); this.walk = 0; this.fall = 0;
    this.headPos = V(0, 1.65, 0); this.chest = V(0, 1.3, 0); this.glovePos = [V(0, 0, 0), V(0, 0, 0)];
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
    const chest = V(sway * 0.8 + j.x * 0.3, H - 0.31 - drop + bob + j.y * 0.5, lean * 0.6 + j.z * 0.3);
    const head = V(sway + j.x, H - 0.03 - drop + bob + j.y * 0.4, lean + 0.03 + j.z);
    between(this.torso, hip, chest.clone().add(V(0, 0.1, 0)));
    this.torso.scale.y /= Math.max(0.3, chest.clone().add(V(0, 0.1, 0)).distanceTo(hip)) / 0.6;
    this.torso.scale.x = 1.12; this.torso.scale.z = 0.72;
    const twist = punching ? (act.kind === 'jab' || act.kind === 'hook' || act.kind === 'upper' ? -0.35 : 0.5) * leadS * ext : 0.28 * -leadS;
    this.torso.rotateY(twist);
    this.hips.position.copy(hip); this.hips.scale.set(1.05, 1, 0.75);
    between(this.neck, chest.clone().add(V(0, 0.08, 0)), head.clone().add(V(0, -0.07, 0)));
    this.head.position.copy(head); this.head.scale.set(0.92, 1, 1.05);
    this.head.rotation.set(0.12 - j.z * 1.6, j.x * 2.5, -j.x * 1.2);

    this.arm.forEach((a, i) => {
      const s = a.s, isLead = i === lead;
      const sh = chest.clone().add(V(s * 0.2, 0.03, -Math.sin(twist) * s * 0.18));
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
      l.foot.position.copy(end).add(V(0, -0.02, 0.05));
    });
    this.root.rotation.order = 'YXZ'; this.root.rotation.x = -this.fall * 1.45;
    this.headPos.copy(head); this.chest.copy(chest);
    this.root.updateMatrixWorld(true);
  }
  world(v) { return this.root.localToWorld(v.clone()); }
}

export function buildRing(scene) {
  scene.add(new THREE.HemisphereLight(0xffffff, 0x303040, 2.2));
  const lamp = new THREE.DirectionalLight(0xffffff, 1.4); lamp.position.set(1, 4, 2); scene.add(lamp);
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
