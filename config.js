'use strict';
// All the numbers that shape how the fight feels. Sliders in the page edit T live.
const W = 960, H = 540, FLOOR = 430, RING_L = 70, RING_R = 890, MIN_GAP = 46;
// How game units map into the 3D ring: metres per unit, the game x of the ring centre, and how far from the centre the ropes allow a fighter to stand.
// phi is the angle of the fight line (0 = side-on), off is how far that line sits from the ring centre, and bound is the radius fighters may stand within.
const WORLD = { unit: 0.0105, cx: 480, bound: 4.305, phi: 0, off: 0 };
window.WORLD = WORLD;
// Where a spot on the fight line (game x) is in the ring, in metres.
function worldOf(x) {
  const s = (x - WORLD.cx) * WORLD.unit, c = Math.cos(WORLD.phi), n = Math.sin(WORLD.phi);
  return { x: s * c - WORLD.off * n, z: s * n + WORLD.off * c };
}
window.worldOf = worldOf;

// Moving costs no stamina: the dash, the quick shuffle, the weave and the lean are free (the owner's choice). Only punches
// cost stamina: throwing them, missing, blocking them and taking them to the body.
const TUNING = [
  // group, key, label, min, max, step, default
  { group: 'Punches', key: 'jabDmg',   label: 'Jab damage',            min: 0.5, max: 6, step: 0.1, val: 1.2 },
  { group: 'Punches', key: 'crossDmg', label: 'Straight right damage', min: 1, max: 10, step: 0.1, val: 2.2 },
  { group: 'Punches', key: 'hookDmg',  label: 'Hook damage',           min: 1, max: 10, step: 0.1, val: 2.5 },
  { group: 'Punches', key: 'upperDmg', label: 'Uppercut damage',       min: 1, max: 10, step: 0.1, val: 3 },
  { group: 'Punches', key: 'powerMult', label: 'Power punch damage multiplier', min: 1, max: 3, step: 0.1, val: 1.8 },
  { group: 'Punches', key: 'bodyDmgPct', label: 'Body shot health damage %', min: 20, max: 100, step: 5, val: 55 },
  { group: 'Punches', key: 'chainOpen', label: 'Jab into straight right: share of the jab recovery to wait first (%)', min: 0, max: 100, step: 5, val: 45 },
  { group: 'Punches', key: 'punchSpeed', label: 'Punch speed (1 = normal)', min: 0.6, max: 1.6, step: 0.05, val: 1 },
  { group: 'Defence', key: 'blockedPct', label: 'Damage that gets through a block %', min: 0, max: 50, step: 1, val: 12 },
  { group: 'Defence', key: 'blockDrain', label: 'Stamina a block loses (1 = normal)', min: 0, max: 3, step: 0.1, val: 1 },
  { group: 'Defence', key: 'leanWindow', label: 'Lean back safe time (seconds)', min: 0.1, max: 0.5, step: 0.01, val: 0.22 },
  { group: 'Defence', key: 'counterWindow', label: 'Counter window after a clean defence (seconds)', min: 0.3, max: 1.5, step: 0.05, val: 0.8 },
  { group: 'Defence', key: 'perfectWin', label: 'Perfect block timing (seconds before impact)', min: 0.05, max: 0.4, step: 0.01, val: 0.18 },
  { group: 'Defence', key: 'blockWear', label: 'Block wear per absorbed punch %', min: 0, max: 40, step: 1, val: 15 },
  { group: 'Defence', key: 'avoidWindow', label: 'Counter window after a clean avoid (seconds)', min: 0.2, max: 1.2, step: 0.05, val: 0.5 },
  { group: 'Defence', key: 'avoidRec', label: 'Extra recovery for a fighter who is avoided (seconds)', min: 0.1, max: 1, step: 0.05, val: 0.4 },
  { group: 'Defence', key: 'avoidBite', label: 'Stamina bite on a clean avoid (% of the punch cost)', min: 0, max: 250, step: 10, val: 110 },
  { group: 'Defence', key: 'counterSpeed', label: 'Counter punches start faster by %', min: 0, max: 80, step: 5, val: 40 },
  { group: 'Movement', key: 'tapWindow', label: 'Double tap window for the dash and the shuffle (seconds)', min: 0.15, max: 0.5, step: 0.01, val: 0.26 },
  { group: 'Movement', key: 'orbitSpeed', label: 'Ring circling speed (units per second)', min: 40, max: 200, step: 5, val: 95 },
  { group: 'Movement', key: 'shuffleSnap', label: 'Punches straight out of a shuffle start faster by %', min: 0, max: 60, step: 5, val: 30 },
  { group: 'Movement', key: 'shuffleArc', label: 'Quick shuffle: angle around the opponent (degrees)', min: 20, max: 70, step: 5, val: 40 },
  { group: 'Movement', key: 'shuffleDur', label: 'Quick shuffle: duration (seconds)', min: 0.2, max: 0.5, step: 0.01, val: 0.3 },
  { group: 'Movement', key: 'shuffleSettle', label: 'Quick shuffle: open for this long as the feet settle (seconds)', min: 0, max: 0.3, step: 0.01, val: 0.1 },
  { group: 'Movement', key: 'weaveStep', label: 'Weave: how far it steps in', min: 0, max: 80, step: 5, val: 35 },
  { group: 'Movement', key: 'dashDist', label: 'Quick dash distance (double-tap A or D)', min: 30, max: 140, step: 5, val: 70 },
  { group: 'Movement', key: 'stepBonus', label: 'Stepping punch damage bonus %', min: 0, max: 60, step: 5, val: 15 },
  { group: 'Defence', key: 'counterBonus', label: 'Counter punch bonus %', min: 0, max: 150, step: 5, val: 60 },
  { group: 'Stamina', key: 'staminaCost', label: 'Stamina cost of punches (1 = normal)', min: 0.3, max: 2.5, step: 0.05, val: 1 },
  { group: 'Stamina', key: 'whiffPenalty', label: 'Extra stamina lost on a miss %', min: 0, max: 150, step: 5, val: 60 },
  { group: 'Stamina', key: 'staminaRegen', label: 'Stamina recovered per second', min: 4, max: 40, step: 1, val: 16 },
  { group: 'Damage', key: 'hurtLevel', label: 'Head damage needed to rock a fighter', min: 4, max: 60, step: 1, val: 14 },
  { group: 'Computer opponent', key: 'oppAggression', label: 'Aggression', min: 0.2, max: 1.5, step: 0.05, val: 0.8 },
  { group: 'Computer opponent', key: 'oppSkill', label: 'Skill (defence and reactions)', min: 0, max: 1, step: 0.05, val: 0.5 },
  { group: 'Fight', key: 'roundSecs', label: 'Round length (seconds)', min: 30, max: 180, step: 10, val: 90 },
  { group: 'Fight', key: 'rounds', label: 'Number of rounds', min: 1, max: 6, step: 1, val: 3 },
  { group: 'Fight', key: 'cornerHealth', label: 'Health recovered between rounds %', min: 0, max: 100, step: 5, val: 35 },
  { group: 'Fight', key: 'showOpp', label: 'Show opponent bars (1 = yes)', min: 0, max: 1, step: 1, val: 1 },
];

// Punch shapes. Times are seconds: wind-up, the moment it can land, recovery.
// Totals follow the video: jab 0.25-0.35, straight 0.4-0.5, hook and uppercut 0.45-0.6, power 0.6-0.8.
const PUNCHES = {
  jab:   { name: 'Jab',            dmgKey: 'jabDmg',   wind: .06, act: .05, rec: .17, stam: 4,  range: 100, stun: .14, daze: .6,  lunge: 10, under: false },
  cross: { name: 'Straight right', dmgKey: 'crossDmg', wind: .12, act: .06, rec: .24, stam: 8,  range: 108, stun: .22, daze: 1.0, lunge: 16, under: false },
  hook:  { name: 'Hook',           dmgKey: 'hookDmg',  wind: .16, act: .07, rec: .27, stam: 10, range: 88,  stun: .26, daze: 1.1, lunge: 12, under: false },
  upper: { name: 'Uppercut',       dmgKey: 'upperDmg', wind: .16, act: .07, rec: .28, stam: 11, range: 66,  stun: .30, daze: 1.2, lunge: 6,  under: true },
  // the rear hand's hook and uppercut: a touch slower and heavier than the lead's
  rhook:  { name: 'Rear hook',     dmgKey: 'hookDmg',  mult: 1.12, wind: .19, act: .07, rec: .30, stam: 11, range: 90, stun: .27, daze: 1.15, lunge: 14, under: false },
  rupper: { name: 'Rear uppercut', dmgKey: 'upperDmg', mult: 1.10, wind: .19, act: .07, rec: .31, stam: 12, range: 68, stun: .31, daze: 1.25, lunge: 8,  under: true },
};
const isHook = k => k === 'hook' || k === 'rhook', isUpper = k => k === 'upper' || k === 'rupper';
// A punch by the hand that throws it (as on the controller): 'left' or 'right', and 'straight', 'hook' or 'upper'.
function punchFor(stance, hand, type) {
  const lead = hand === (stance === 'southpaw' ? 'right' : 'left');
  return type === 'straight' ? (lead ? 'jab' : 'cross') : type === 'hook' ? (lead ? 'hook' : 'rhook') : (lead ? 'upper' : 'rupper');
}
const PUNCH_KEYS = { KeyJ: 'jab', KeyK: 'cross', KeyL: 'hook', KeyI: 'upper', KeyO: 'rhook', KeyU: 'rupper' };

function punchTimes(def, power) {
  const s = T.punchSpeed;
  return { wind: def.wind * (power ? 2.4 : 1) / s, act: def.act / s, rec: def.rec * (power ? 1.3 : 1) / s };
}
function staminaCost(def, power) { return def.stam * (power ? 1.7 : 1) * T.staminaCost; }

// ---------- fighter builds: a style plus strength and speed, chosen on the menu ----------
// Each number multiplies one thing for that fighter only. 1 means "as the game always played", so Default at strength 3 and
// speed 3 changes nothing. The differences are mild on purpose (about 10 to 15 per cent).
//   dmg: damage dealt   take: damage received   hand: punch speed   foot: walking speed   reach: punch range
//   stam: stamina cost of punches   regen: stamina recovery   counter: bonus damage on a counter punch
// ai: how the computer fights in that style. ag multiplies aggression, sk adds to skill, range moves where it likes to stand,
// mix is the share of jabs, straights and hooks (the rest are uppercuts), body is how often it goes downstairs,
// power adds power punches, combo adds longer combinations, circ adds circling, punish multiplies how keenly it hits back after a miss.
const NEUTRAL_AI = { ag: 1, sk: 0, range: 0, mix: [0.42, 0.62, 0.84], body: 0.3, power: 0, combo: 0, circ: 0, punish: 1 };
const STYLES = {
  default:  { name: 'Default', blurb: 'The fight as it has always played.', m: {}, ai: {} },
  outboxer: { name: 'Out-boxer', blurb: 'Long reach and a quick jab, but lighter punches. Stays outside and picks you off.',
              m: { reach: 1.10, hand: 1.06, dmg: 0.90 }, ai: { ag: 0.9, range: 12, mix: [0.60, 0.84, 0.94], body: 0.15, circ: 0.10 } },
  pressure: { name: 'Pressure fighter', blurb: 'Great stamina and quick feet, but short reach. Walks you down and works the body.',
              m: { regen: 1.15, stam: 0.88, foot: 1.10, reach: 0.93 }, ai: { ag: 1.3, range: -10, mix: [0.36, 0.54, 0.82], body: 0.45, combo: 0.2 } },
  slugger:  { name: 'Slugger', blurb: 'Heavy hands and a sturdy chin, but slower punches that cost more stamina.',
              m: { dmg: 1.15, take: 0.90, hand: 0.92, stam: 1.12 }, ai: { ag: 0.85, mix: [0.22, 0.48, 0.80], body: 0.25, power: 0.18, combo: -0.15 } },
  counter:  { name: 'Counter puncher', blurb: 'Hits much harder after a clean block, lean or weave, but lighter otherwise.',
              m: { counter: 1.30, dmg: 0.92 }, ai: { ag: 0.6, sk: 0.2, range: 4, punish: 1.5 } },
};
const STYLE_KEYS = Object.keys(STYLES);
// strength, speed, height, reach and weight run from 1 to 5, with 3 as normal.
// Taller: snappier and a touch longer, but lighter. Heavier: stockier, hits harder and takes more, but slower.
const LEVELS = ['str', 'spd', 'hgt', 'rch', 'wgt'];
const levelOf = (build, k) => (build && build[k]) || 3;
function buildMods(build) {
  const st = STYLES[build && build.style] || STYLES.default, [s, v, h, r, w] = LEVELS.map(k => levelOf(build, k) - 3);
  const m = Object.assign({ dmg: 1, take: 1, hand: 1, foot: 1, reach: 1, stam: 1, regen: 1, counter: 1 }, st.m);
  m.dmg *= 1 + 0.05 * s; m.take *= 1 - 0.04 * s; m.hand *= 1 + 0.04 * v; m.foot *= 1 + 0.05 * v;
  m.hand *= (1 + 0.03 * h) * (1 - 0.04 * w); m.reach *= (1 + 0.02 * h) * (1 + 0.04 * r); m.foot *= 1 - 0.04 * w;
  m.dmg *= (1 - 0.03 * h) * (1 + 0.05 * w); m.take *= 1 - 0.03 * w;
  return m;
}
function applyBuild(f, build) {
  f.build = { style: STYLES[build && build.style] ? build.style : 'default' }; LEVELS.forEach(k => { f.build[k] = levelOf(build, k); });
  f.m = buildMods(f.build); f.ai = Object.assign({}, NEUTRAL_AI, STYLES[f.build.style].ai);
}
const randomBuild = () => {
  const b = { style: STYLE_KEYS[1 + Math.floor(Math.random() * (STYLE_KEYS.length - 1))] };
  LEVELS.forEach(k => { b[k] = 1 + Math.floor(Math.random() * 5); });
  return b;
};

const T = {};
const STORE_KEY = 'boxing-prototype-tuning-v1';
function defaultTuning() { TUNING.forEach(t => { T[t.key] = t.val; }); }
function loadTuning() {
  defaultTuning();
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
    TUNING.forEach(t => { if (typeof s[t.key] === 'number') T[t.key] = Math.min(t.max, Math.max(t.min, s[t.key])); });
  } catch (e) { /* storage unavailable: run on defaults */ }
}
function saveTuning() { try { localStorage.setItem(STORE_KEY, JSON.stringify(T)); } catch (e) { /* ignore */ } }
function changedTuning() {
  const out = {};
  TUNING.forEach(t => { if (T[t.key] !== t.val) out[t.key] = T[t.key]; });
  return out;
}
