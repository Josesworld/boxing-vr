// First person VR boxing. The rules (config.js, fighter.js, ai.js) are plain scripts loaded before this file;
// this file turns your head and Quest controllers into a fighter and draws the computer opponent.
/* global G, T, WORLD, worldOf, Fighter, PUNCHES, newBrain, aiInput, stepFighter, orbitStep, separate, clampRing,
   startPunch, resolveHit, evade, defence, staminaCost, punchFor, applyBuild, randomBuild, defaultTuning, MIN_GAP */
import * as THREE from 'three';
import { Boxer, buildRing, makeGlove } from './models.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const STEP = 1 / 120;
const NONE = () => ({ move: 0, orb: 0, block: false, low: false, punch: null, power: false, lean: false, shuffle: 0, weave: false, dash: 0 });

// ---------- scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.xr.enabled = true;
document.getElementById('view').appendChild(renderer.domElement);
const scene = new THREE.Scene();
buildRing(scene);
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 60);
addEventListener('resize', () => { if (renderer.xr.isPresenting) return; camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

const rig = new THREE.Group(), offset = new THREE.Group();     // rig: where your boxer is in the ring; offset: recentres your play space
rig.add(offset); offset.add(camera); scene.add(rig);
camera.position.set(0, 1.65, 0);

const opp = new Boxer(scene);

const hands = [0, 1].map(i => {
  const side = i ? 'right' : 'left';
  const grip = renderer.xr.getController(i); offset.add(grip);      // pointing space: -z forwards, y up
  const g = makeGlove(0x4f9dff, i ? 1 : -1);
  grip.add(g.holder);
  const t = i ? 1 : -1;                  // knuckles forwards, thumb on top, palm facing inwards
  g.bone.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, t, 0), V(0, 0, -1), V(-t, 0, 0)));
  g.holder.position.set(0, 0, 0.09);
  const h = { i, side, grip, glove: g, source: null, pos: V(0, 0, 0), prev: V(0, 0, 0), vel: V(0, 0, 0), swing: null, cool: 0, buttons: [] };
  grip.position.set(i ? 0.18 : -0.18, 1.35, -0.3);
  const c = grip;
  c.addEventListener('connected', e => {
    h.source = e.data; h.side = e.data.handedness === 'right' ? 'right' : 'left';
    const want = h.side === 'right' ? 1 : -1;
    g.holder.scale.x = want === (i ? 1 : -1) ? 1 : -1;
  });
  c.addEventListener('disconnected', () => { h.source = null; });
  return h;
});
const buzz = (h, strength, ms) => {
  const a = h.source && h.source.gamepad && h.source.gamepad.hapticActuators && h.source.gamepad.hapticActuators[0];
  if (a && a.pulse) a.pulse(Math.min(1, strength), ms);
};

// ---------- sound ----------
let actx = null;
function thud(strength, freq = 110) {
  if (!actx) return;
  const t = actx.currentTime, len = 0.14, buf = actx.createBuffer(1, actx.sampleRate * len, actx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) { const k = i / actx.sampleRate; d[i] = (Math.random() * 2 - 1) * Math.exp(-k * 55) + Math.sin(2 * Math.PI * freq * k) * Math.exp(-k * 25); }
  const s = actx.createBufferSource(), g = actx.createGain(); s.buffer = buf; g.gain.value = 0.25 + 0.5 * Math.min(1, strength);
  s.connect(g); g.connect(actx.destination); s.start(t);
}
const bell = () => { if (!actx) return; const t = actx.currentTime, o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = 880; g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 1.2); o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + 1.2); };
const sound = () => { if (!actx) { try { actx = new AudioContext(); } catch (e) { /* silent */ } } if (actx && actx.state === 'suspended') actx.resume(); };

// ---------- words in front of you ----------
function board(w, h, width) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(width, width * h / w), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, fog: false }));
  m.renderOrder = 10; scene.add(m);
  return { mesh: m, ctx: c.getContext('2d'), tex, c, key: '' };
}
const hud = board(1024, 384, 1.5);
function drawHud() {
  const p = G.p, e = G.e;
  const big = G.banner ? G.banner.text : (G.state === 'count' ? String(Math.max(1, G.count)) : '');
  const sub = G.state === 'menu' ? 'Guard up, then press A or pull a trigger to fight'
    : G.state === 'over' ? G.result + '  |  A for a new fight'
    : G.state === 'count' && G.kdFighter === p ? 'You are down! Throw punches to get up: ' + G.meter + ' of ' + G.need
    : G.note.t > 0 ? G.note.text : '';
  const key = [p.health | 0, e.health | 0, p.stamina | 0, e.stamina | 0, Math.ceil(G.roundT), big, sub].join();
  if (key === hud.key) return;
  hud.key = key;
  const x = hud.ctx; x.clearRect(0, 0, 1024, 384); x.textAlign = 'center';
  const bar = (px, val, col, h, y, right) => { x.fillStyle = '#1b2230'; x.fillRect(px, y, 420, h); x.fillStyle = col; const w = 420 * Math.max(0, val) / 100; x.fillRect(right ? px + 420 - w : px, y, w, h); };
  if (G.state !== 'menu') {
    bar(20, p.health, '#4f9dff', 34, 40, false); bar(20, p.stamina, '#d9e24a', 14, 82, false);
    bar(584, e.health, '#ff5346', 34, 40, true); bar(584, e.stamina, '#d9e24a', 14, 82, true);
    x.fillStyle = '#fff'; x.font = 'bold 40px sans-serif';
    x.fillText(String(Math.ceil(Math.max(0, G.roundT))), 512, 78);
    x.font = '26px sans-serif'; x.fillText('YOU', 60, 28); x.fillText('CPU', 964, 28);
  }
  x.fillStyle = '#fff'; x.font = 'bold 120px sans-serif';
  if (G.state === 'menu') x.fillText('BOXING VR', 512, 210); else if (big) x.fillText(big, 512, 230);
  x.font = 'bold 38px sans-serif'; x.fillStyle = '#ffd166'; x.fillText(sub, 512, 320, 1000);
  hud.tex.needsUpdate = true;
}
// a red wash when you take a shot
const flash = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff2010, side: THREE.BackSide, transparent: true, opacity: 0, depthTest: false, fog: false }));
flash.renderOrder = 9; scene.add(flash);
let hurtFlash = 0;

// ---------- hooks the rules call ----------
window.pop = (f, text) => { G.note = { text: (f === G.p ? 'You: ' : 'CPU: ') + text, t: 1 }; };
window.FX = {
  hit(f, o, info) {
    const s = info.power ? 1 : info.kind === 'jab' ? 0.4 : 0.7;
    thud(s, info.body ? 75 : 120);
    if (o === G.e) { opp.hit(info.kind, info.power, info.body); if (info.body) opp.dmg.body = Math.min(1, opp.dmg.body + 0.1 * (0.5 + s)); }
    else { hurtFlash = Math.min(0.7, 0.25 + 0.4 * s); hands.forEach(h => buzz(h, s, 160)); }
  },
  block(f, o, info) { thud(0.25, 200); if (o === G.p) hands.forEach(h => buzz(h, info.perfect ? 0.9 : 0.5, 70)); else opp.hit('jab', false, true); },
};

// ---------- the fight ----------
const G = window.G = { state: 'menu', roundT: 0, time: 0, introT: 0, banner: null, note: { text: '', t: 0 }, result: '', p: null, e: null,
  kdFighter: null, count: 0, countT: 0, meter: 0, need: 8, getT: 0, restT: 0, eye: 1.65 };
defaultTuning(); T.rounds = 1;       // one round, so guests can swap quickly
T.roundSecs = 90;
G.p = new Fighter('YOU', -1); G.e = new Fighter('CPU', 1);
G.p.brain = null; G.e.brain = newBrain();

// The computer's punches are wound up longer than on the flat game, so a real person can see them and move.
const baseStartPunch = window.startPunch;
window.startPunch = function (f, req, step, snap) {
  baseStartPunch(f, req, step, snap);
  if (f === G.e) { f.act.tm.wind = 0.2 + f.act.tm.wind * 1.6; f.act.aim = null; }
};

function recentre() {
  camera.updateMatrixWorld();
  const p = camera.position;
  offset.position.set(-p.x, 0, -p.z);
  G.eye = Math.min(1.95, Math.max(1.35, p.y));
  if (!renderer.xr.isPresenting) G.eye = 1.65;
}

function startFight() {
  sound(); recentre();
  G.e.stance = Math.random() < 0.25 ? 'southpaw' : 'orthodox';
  const b = randomBuild(); applyBuild(G.e, { style: b.style }); applyBuild(G.p, null);
  G.p.startFight(); G.e.startFight(); G.e.brain = newBrain(); G.e.isAI = true; G.p.isAI = false;
  opp.dmg = { face: 0, body: 0, low: 0, sweat: 0.2 }; opp.U.uSide.value = Math.random() < 0.5 ? -1 : 1; opp.showDamage(0, true);
  G.roundT = T.roundSecs; G.state = 'intro'; G.introT = 1.8; G.result = ''; G.note.t = 0;
  G.banner = { text: 'ROUND 1', dur: 1.2, t: 0 }; bell();
}

function finish(text) { G.state = 'over'; G.result = text; G.banner = null; bell(); G.restT = 2; }

function startCount(f) {
  const o = f === G.p ? G.e : G.p;
  f.pendingKd = false; f.rd.kd++; o.rd.score += 25;
  o.act = null; o.guard = null; o.buffer = null; if (o.brain) o.brain.queue.length = 0;
  G.kdFighter = f; G.count = 0; G.countT = 0; G.meter = 0;
  G.need = 5 + 3 * f.rd.kd + (f.health <= 0 ? 2 : 0);
  G.banner = { text: 'DOWN!', dur: 1, t: 0 }; thud(1, 60);
  if (f.rd.kd >= 3) { finish(f === G.p ? 'CPU wins by TKO' : 'You win by TKO'); return; }
  G.state = 'count';
}

function countStep(dt) {
  const f = G.kdFighter;
  G.countT += dt; f.act = { type: 'down', t: G.countT };
  G.count = Math.min(10, Math.floor(G.countT / 0.85));
  if (f === G.e && Math.random() < dt / 0.22 * (0.5 + 0.4 * T.oppSkill - 0.05 * f.rd.kd)) G.meter++;
  if (G.meter >= G.need && G.countT > 1.2) {
    const o = f === G.p ? G.e : G.p;
    f.health = Math.max(f.health, Math.max(10, 30 - 6 * (f.rd.kd - 1))); f.stamina = Math.max(f.stamina, 45); f.daze = 0; f.hurtT = 1.5;
    f.act = null; o.x = f.x + (o.x >= f.x ? 1 : -1) * 120; clampRing(o);
    G.state = 'fight'; G.banner = { text: 'FIGHT!', dur: 0.7, t: 0 };
  } else if (G.count >= 10) finish(f === G.p ? 'CPU wins by KO' : 'You win by KO');
}

// ---------- your head and hands ----------
const head = V(0, 1.65, 0), headPrevLocal = V(0, 0, 0), headVel = V(0, 0, 0);
const input = { move: 0, orb: 0 };

function readPads() {
  input.move = 0; input.orb = 0;
  let go = false;
  hands.forEach(h => {
    const pad = h.source && h.source.gamepad;
    if (!pad) return;
    const ax = pad.axes.length > 3 ? pad.axes[2] : pad.axes[0] || 0, ay = pad.axes.length > 3 ? pad.axes[3] : pad.axes[1] || 0;
    if (h.side === 'left') { if (Math.abs(ay) > 0.35) input.move = -ay; if (Math.abs(ax) > 0.35) input.orb = -ax; }
    const down = pad.buttons.map(b => b.pressed);
    if ((down[0] && !h.buttons[0]) || (down[4] && !h.buttons[4])) go = true;
    h.buttons = down;
  });
  if (go && (G.state === 'menu' || (G.state === 'over' && G.restT <= 0))) startFight();
}

// Where the hands are and how fast they move, measured in your play space so walking the ring does not count as punching.
function trackHands(dt) {
  camera.getWorldPosition(head);
  hands.forEach(h => {
    const local = h.grip.position.clone().add(V(0, 0, -0.06).applyQuaternion(h.grip.quaternion));
    if (h.fresh !== false) { h.prev.copy(local); h.fresh = false; }
    const v = local.clone().sub(h.prev).divideScalar(Math.max(dt, 1 / 200));
    h.vel.lerp(v, 0.6); h.prev.copy(local);
    h.pos.copy(offset.localToWorld(local));
    h.cool = Math.max(0, h.cool - dt);
  });
}

// Guard: both gloves up by your chin is a high guard, both tucked in low by your ribs is a low guard.
function guardNow() {
  const near = y => hands.every(h => h.vel.length() < 1.2 && Math.hypot(h.pos.x - head.x, h.pos.z - head.z) < 0.42 && y(h.pos.y - head.y));
  return near(d => d > -0.3) ? 'high' : near(d => d < -0.3 && d > -0.68) ? 'low' : null;
}

function classify(h) {
  const q = camera.getWorldQuaternion(new THREE.Quaternion()), fwd = V(0, 0, -1).applyQuaternion(q); fwd.y = 0; fwd.normalize();
  const vw = h.vel.clone().applyQuaternion(offset.getWorldQuaternion(new THREE.Quaternion()));
  const f = vw.dot(fwd), up = vw.y, side = vw.dot(V(-fwd.z, 0, fwd.x));
  const inward = h.side === 'left' ? side : -side;
  if (up > 1.0 && up > f * 0.9 && up > Math.abs(side)) return 'upper';
  if (inward > 1.0 && inward > f * 0.8) return 'hook';
  return f > 0.9 ? 'straight' : null;
}

function punches() {
  const fighting = G.state === 'fight', counting = G.state === 'count' && G.kdFighter === G.p;
  hands.forEach(h => {
    const speed = h.vel.length();
    if (h.swing && (speed < 0.7 || (G.time - h.swing.at) > 0.5)) { h.swing = null; h.cool = 0.06; }
    if (!h.swing && !h.cool && speed > 1.7) {
      const type = classify(h);
      if (!type) return;
      if (counting) { G.meter++; h.swing = { at: G.time, done: true }; return; }
      if (!fighting || (G.p.act && (G.p.act.type === 'stun' || G.p.act.type === 'down')) || G.p.stamina < 3) return;
      const kind = punchFor(G.p.stance, h.side, type);
      G.p.act = null; G.p.guard = null;
      baseStartPunch(G.p, { kind, body: h.pos.y < head.y - 0.38, power: false }, false);
      h.swing = { at: G.time, kind, act: G.p.act, peak: speed, done: false };
    }
    const s = h.swing;
    if (!s || s.done || !fighting) return;
    s.peak = Math.max(s.peak, speed);
    const oh = opp.world(opp.headPos), oc = opp.world(opp.chest), glove = h.pos;
    const headHit = glove.distanceTo(oh) < 0.2;
    const bodyHit = !headHit && glove.y < oh.y - (/upper/.test(s.kind) ? 0.38 : 0.18) && glove.y > oh.y - 0.75 && Math.hypot(glove.x - oc.x, glove.z - oc.z) < 0.23;
    if (!headHit && !bodyHit) return;
    s.done = true;
    const a = s.act;
    a.body = bodyHit; a.power = s.peak > 4.2; a.phase = 'rec';
    if (a.power) { const extra = Math.min(G.p.stamina, staminaCost(a.def, false) * 0.7); G.p.stamina -= extra; }
    const before = G.e.health;
    resolveHit(G.p, G.e, a);
    buzz(h, G.e.health < before ? (a.power ? 1 : 0.6) : 0.25, a.power ? 120 : 60);
  });
}

// The computer's punch arrives: did your head move, is a glove in the way, or does it land?
window.punchContact = function (f, o, a) {
  if (f === G.p) return;                       // your own punches are judged by where your glove really is
  if (o.act && o.act.type === 'down') return;
  const from = opp.world(opp.chest), aim = a.aim || head.clone();
  const tgt = a.body ? aim.clone().add(V(0, -0.42, 0)) : aim;
  const now = a.body ? head.clone().add(V(0, -0.42, 0)) : head;
  a.res = 'miss';
  if (Math.hypot(from.x - tgt.x, from.z - tgt.z) > 1.3 || Math.hypot(from.x - now.x, from.z - now.z) > 1.3) { a.rec += 0.1; return; }
  const off = Math.hypot(now.x - tgt.x, now.z - tgt.z), ducked = tgt.y - now.y;
  if (off > (a.body ? 0.34 : 0.19) || (!a.body && ducked > 0.2)) {
    evade(f, o, a, defence(ducked > 0.2 ? 'DUCKED' : 'SLIPPED', '#7dd3fc', { rec: 0.25 }));
    return;
  }
  const line = new THREE.Line3(from, tgt), pt = V(0, 0, 0);
  const guard = guardNow();
  const covering = hands.some(h => line.closestPointToPoint(h.pos, true, pt).distanceTo(h.pos) < 0.15 && h.pos.distanceTo(tgt) < 0.45);
  o.guard = (covering || guard === (a.body ? 'low' : 'high')) ? (a.body ? 'low' : 'high') : null;
  o.act = null;
  resolveHit(f, o, a);
};

// keep the two boxers' rules positions, your play space and the drawn opponent together
function place(dt) {
  const wp = worldOf(G.p.x), we = worldOf(G.e.x);
  const dx = we.x - wp.x, dz = we.z - wp.z, yaw = Math.atan2(-dx, -dz);
  rig.position.set(wp.x, 0, wp.z);
  if (G.yaw == null) G.yaw = yaw;
  G.yaw += Math.atan2(Math.sin(yaw - G.yaw), Math.cos(yaw - G.yaw)) * Math.min(1, dt * 4);
  rig.rotation.y = G.yaw;
  opp.root.position.set(we.x, 0, we.z);
  opp.root.rotation.y = Math.atan2(-dx, -dz);
  rig.updateMatrixWorld(true); opp.root.updateMatrixWorld(true);
}

function rules(dt) {
  G.time += dt;
  G.note.t = Math.max(0, G.note.t - dt);
  G.restT = Math.max(0, G.restT - dt);
  if (G.banner) { G.banner.t += dt; if (G.banner.t >= G.banner.dur) G.banner = null; }
  if (G.state === 'intro') {
    G.introT -= dt;
    if (G.introT <= 0) { G.state = 'fight'; G.banner = { text: 'FIGHT!', dur: 0.7, t: 0 }; }
  } else if (G.state === 'fight') {
    const p = G.p, e = G.e;
    const inp = NONE();
    inp.move = Math.abs(input.move) > 0 ? Math.sign(input.move) * p.dir : 0;
    inp.orb = Math.sign(input.orb);
    const g = guardNow(); inp.block = !!g; inp.low = g === 'low';
    stepFighter(p, e, inp, dt);
    const ai = window.__noai ? NONE() : aiInput(e, p, dt);
    // He cannot hide behind a block for long: after about a second the gloves come down and stay down, so there is a face to hit.
    G.openT = Math.max(0, (G.openT || 0) - dt);
    if (ai.block && !G.openT) { G.blockT = (G.blockT || 0) + dt; if (G.blockT > 0.9) { G.openT = 1.6; G.blockT = 0; } }
    else if (!ai.block) G.blockT = 0;
    if (G.openT) ai.block = false;
    stepFighter(e, p, ai, dt);
    if (e.act && e.act.type === 'punch' && !e.act.aim && e.act.t > e.act.tm.wind * 0.45) e.act.aim = head.clone();   // it commits part way through the wind up
    orbitStep(p, e, dt); separate(p, e);
    G.roundT -= dt;
    if (p.pendingKd || e.pendingKd) { const f = p.pendingKd ? p : e; const o = f === p ? e : p; if (o.pendingKd) { o.pendingKd = false; o.act = null; } startCount(f); }
    else if (G.roundT <= 0) finish(p.rd.score > e.rd.score ? 'You win on points' : p.rd.score < e.rd.score ? 'CPU wins on points' : 'A draw');
  } else if (G.state === 'count') countStep(dt);
}

let acc = 0, last = 0;
function frame(dt) {
  readPads();
  place(dt);
  trackHands(dt);
  punches();
  const before = G.e.x;
  acc += dt; while (acc >= STEP) { rules(STEP); acc -= STEP; }
  place(0);
  const aim = opp.root.worldToLocal(head.clone());
  opp.update(G.e, dt, G.time, aim, G.eye, G.state === 'fight' ? (G.e.x - before) / Math.max(dt, 0.001) / 100 : 0);
  // his face shows the fight: marks build as his health goes, and never heal; nearly beaten opens a cut under one eye
  if (G.state !== 'menu' && !window.__fixDamage) {
    opp.dmg.face = Math.max(opp.dmg.face, Math.min(1, (100 - G.e.health) / 85));
    if (G.e.health < 35) opp.dmg.low = 1;
    if (G.state === 'fight') opp.dmg.sweat = Math.min(1, opp.dmg.sweat + dt / 70);
  }
  opp.showDamage(dt);
  hurtFlash = Math.max(0, hurtFlash - dt * 1.8);
  camera.getWorldPosition(head);
  flash.position.copy(head);
  flash.material.opacity = Math.max(hurtFlash, G.state === 'count' && G.kdFighter === G.p ? 0.35 : 0, G.p.hurtT > 0 ? 0.12 : 0);
  flash.visible = flash.material.opacity > 0.01;
  drawHud();
  // the panel hangs above and behind the opponent
  const we = worldOf(G.e.x), dir = V(we.x - head.x, 0, we.z - head.z).normalize();
  hud.mesh.position.set(we.x + dir.x * 0.5, G.eye + 0.5, we.z + dir.z * 0.5);
  hud.mesh.lookAt(head.x, G.eye, head.z);
}

window.__manual = /[?&]manual/.test(location.search);
renderer.setAnimationLoop(window.__manual ? null : now => {
  const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016); last = now;
  frame(dt);
  renderer.render(scene, camera);
});
renderer.xr.addEventListener('sessionstart', () => { sound(); hands.forEach(h => { h.fresh = true; }); G.state = 'menu'; setTimeout(recentre, 600); });
renderer.xr.addEventListener('sessionend', () => { offset.position.set(0, 0, 0); camera.position.set(0, 1.65, 0); camera.quaternion.identity(); G.state = 'menu'; });

// ---------- the button on the page ----------
const btn = document.getElementById('enter'), why = document.getElementById('why');
const no = text => { btn.disabled = true; btn.textContent = 'VR not available here'; why.textContent = text; };
if (!navigator.xr) no('Open this page in the browser on your Quest headset. It needs a secure (https) link.');
else navigator.xr.isSessionSupported('immersive-vr').then(ok => {
  if (!ok) return no('No headset found. Open this page on your Quest.');
  btn.disabled = false; btn.textContent = 'Enter VR';
  btn.onclick = () => navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor'] })
    .then(s => renderer.xr.setSession(s)).catch(err => { why.textContent = 'Could not start VR: ' + err.message; });
}).catch(() => no('This browser blocked VR.'));

// test hooks: fake a head and two hands, then step frames
window.__vr = { camera, offset, hands, opp, head, startFight, buzz,
  tick(dt = 1 / 72) { frame(dt); }, draw() { renderer.render(scene, camera); } };
