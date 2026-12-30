'use strict';
// A fighter, and the rules for moving, punching, blocking and getting hit.

// The feel layer (camera, sound, hit-stop) listens through FX. The rules work the same without it.
function fx(name, a, b, c) { if (typeof FX !== 'undefined' && FX[name]) FX[name](a, b, c); }

class Fighter {
  constructor(name, side) {
    this.name = name;
    this.side = side;            // -1 starts on the left, +1 on the right
    this.brain = null;
    this.stance = 'orthodox';    // or 'southpaw': the same punches and keys, thrown from the mirror image (lead right hand)
    applyBuild(this, null);      // style, strength and speed (see config.js); the default changes nothing
    this.tot = { thrown: 0, landed: 0, power: 0, kd: 0 };
    this.startFight();
  }
  startFight() {
    this.health = 100;
    this.tot = { thrown: 0, landed: 0, power: 0, kd: 0 };
    this.startRound();
  }
  startRound() {
    this.x = this.side < 0 ? 300 : 660;
    this.dir = this.side < 0 ? 1 : -1;
    this.stamina = 100; this.daze = 0; this.hurtT = 0; this.flash = 0;
    this.act = null; this.guard = null; this.buffer = null;
    this.counterT = 0; this.regenWait = 0; this.sinceHit = 9; this.pendingKd = false;
    this.guardAge = 99; this.prevBlock = false; this.guardWear = 0; this.dbuf = null; this.dashCd = 0; this.leanHeld = false; this.glide = null;
    this.orbV = 0; this.slide = 0; this.counterMax = 0; this.counterBoost = null; this.counterFast = false;
    WORLD.phi = 0; WORLD.off = 0;
    this.rd = { score: 0, kd: 0, thrown: 0, landed: 0, power: 0 };
  }
}

// The ring is a circle for movement. When the fight line sits off-centre it is a shorter chord of that circle.
function ringHalf() { return Math.sqrt(Math.max(0.25, WORLD.bound * WORLD.bound - WORLD.off * WORLD.off)) / WORLD.unit; }
function clampRing(f) { const h = ringHalf(); f.x = Math.max(WORLD.cx - h, Math.min(WORLD.cx + h, f.x)); }

function separate(a, b) {
  const d = b.x - a.x, gap = Math.abs(d);
  if (gap < MIN_GAP) {
    const push = (MIN_GAP - gap) / 2, s = d >= 0 ? 1 : -1;
    a.x -= s * push; b.x += s * push; clampRing(a); clampRing(b);
  }
}

function moveFighter(f, mv, dt) {
  if (!mv) return;
  let sp = (mv === f.dir) ? 150 : 125;
  if (f.guard) sp *= 0.5;
  if (f.hurtT > 0) sp *= 0.55;
  if (f.stamina < 10) sp *= 0.75;
  f.x += mv * sp * f.m.foot * dt; clampRing(f);
}

// A tired fighter is slower to get out of the way (the paste: lean speed drops with stamina).
const agility = f => 0.6 + 0.4 * Math.min(1, f.stamina / 30);

function startWeave(f, fromLean) {
  f.act = { type: 'weave', t: 0, dur: 0.5 };
  fx('weave', f);
}

// A planned defensive move, tried when the fighter is free. Returns true if it started.
function tryDefence(f, d) {
  if (d.kind === 'shuffle') {
    f.act = { type: 'shuffle', t: 0, dur: T.shuffleDur, settle: T.shuffleSettle, dir: d.v };
    fx('shuffle', f, f.act); return true;
  }
  if (d.kind === 'weave') {
    startWeave(f, false); return true;
  }
  if (d.kind === 'dash') {
    if (f.dashCd > 0) return false;
    f.dashCd = 0.55;
    f.act = { type: 'dash', t: 0, dur: 0.16, v: d.v };
    fx('dash', f); return true;
  }
  return false;
}

function startLean(f) {
  f.act = { type: 'lean', t: 0, rel: null };
}

function startPunch(f, req, step, snap) {
  const def = PUNCHES[req.kind];
  const tm = punchTimes(def, req.power);
  tm.wind /= f.m.hand; tm.act /= f.m.hand; tm.rec /= f.m.hand;
  // A tired fighter throws slower and lighter (my guess, not seen in the video).
  const fac = f.stamina < 40 ? 0.6 + 0.4 * (f.stamina / 40) : 1;
  const slow = f.stamina < 25 ? 1.35 - 0.35 * (f.stamina / 25) : 1;
  tm.wind *= slow; tm.rec *= slow;
  // Straight out of a shuffle the punch snaps out.
  if (snap) { tm.wind *= 1 - T.shuffleSnap / 100; tm.rec *= 0.85; }
  // A stepping punch carries weight in, but is easier to see coming and slower to recover from.
  if (step) { tm.wind *= 1.12; tm.rec *= 1.2; }
  // Right after a clean avoid there is no sluggish start-up on the counter.
  if (f.counterT > 0 && f.counterFast) tm.wind *= 1 - T.counterSpeed / 100;
  f.act = { type: 'punch', kind: req.kind, def, body: req.body, power: req.power, phase: 'wind', t: 0, tm, rec: tm.rec, fac, step: !!step, phi0: WORLD.phi, res: null };
  fx('punch', f, f.act);
  f.act.cost = Math.min(f.stamina, staminaCost(def, req.power) * f.m.stam * (step ? 1.2 : 1));
  f.stamina -= f.act.cost;
  f.regenWait = 0.55;
  f.rd.thrown++; f.tot.thrown++;
}

// A combination: a straight right queued behind a jab can start before the jab has fully recovered, so the two flow as one.
// The wait is a share of the jab's normal recovery; any extra recovery (blocked, avoided) is still served in full.
const CHAINS = { jab: { cross: true } };
function canChain(a, next) {
  if (a.type !== 'punch' || a.phase !== 'rec' || a.power || !CHAINS[a.kind] || !CHAINS[a.kind][next.kind]) return false;
  return a.t >= a.tm.rec * T.chainOpen / 100 + Math.max(0, a.rec - a.tm.rec);
}

function stepFighter(f, o, inp, dt) {
  f.dir = o.x >= f.x ? 1 : -1;
  f.counterT = Math.max(0, f.counterT - dt);
  if (f.counterT <= 0) f.counterFast = false;
  f.orbV = 0;
  f.dashCd = Math.max(0, f.dashCd - dt);
  f.guardWear = Math.max(0, f.guardWear - 0.5 * dt);
  f.leanHeld = !!inp.lean;
  // Time since the block key was pressed fresh (a guard that was already up does not count as a timed block).
  if (inp.block && !f.prevBlock) f.guardAge = 0; else if (inp.block) f.guardAge += dt; else f.guardAge = 99;
  f.prevBlock = !!inp.block;
  f.hurtT = Math.max(0, f.hurtT - dt);
  f.flash = Math.max(0, f.flash - dt);
  f.regenWait = Math.max(0, f.regenWait - dt);
  f.sinceHit += dt;
  if (f.sinceHit > 1.5) f.daze = Math.max(0, f.daze - 10 * dt);

  // Two buttons pressed together (the uppercut) arrive a few milliseconds apart: take back the punch the first one started.
  if (inp.upgrade && f.act && f.act.type === 'punch' && f.act.phase === 'wind' && f.act.t < 0.1) {
    f.stamina = Math.min(100, f.stamina + f.act.cost); f.rd.thrown--; f.tot.thrown--; f.act = null;
  }
  if (inp.punch) f.buffer = { kind: inp.punch, power: !!inp.power, body: !!inp.low, t: 0.16 };
  // A punch pressed while another is still being thrown waits for it, however long its recovery turns out to be.
  if (f.buffer) { if (!(f.act && f.act.type === 'punch')) f.buffer.t -= dt; if (f.buffer.t <= 0) f.buffer = null; }
  // The quick shuffle, weave and dash are remembered for a moment too, so a press just before you are free still counts.
  if (inp.shuffle) f.dbuf = { kind: 'shuffle', v: inp.shuffle, t: 0.12 };
  else if (inp.weave) f.dbuf = { kind: 'weave', t: 0.12 };
  else if (inp.dash) f.dbuf = { kind: 'dash', v: inp.dash, t: 0.1 };
  if (f.dbuf) { f.dbuf.t -= dt; if (f.dbuf.t <= 0) f.dbuf = null; }

  if (!f.act) {
    f.guard = null;
    if (f.dbuf && tryDefence(f, f.dbuf)) f.dbuf = null;
    else if (inp.lean) startLean(f);
    else if (f.buffer && f.stamina >= 3) {
      // Pushing towards the opponent while throwing from just out of range makes it a stepping punch.
      const step = inp.move === f.dir && Math.abs(o.x - f.x) > PUNCHES[f.buffer.kind].range * f.m.reach * 0.75;
      startPunch(f, f.buffer, step); f.buffer = null;
    }
    else {
      if (inp.block) f.guard = inp.low ? 'low' : 'high';
      moveFighter(f, inp.move, dt);
      // Holding Up or Down circles the opponent: the gap stays the same, and the guard can stay up (a little slower).
      if (inp.orb) {
        let sp = T.orbitSpeed;
        if (f.guard) sp *= 0.72;
        if (f.hurtT > 0) sp *= 0.55;
        if (f.stamina < 10) sp *= 0.75;
        f.orbV = inp.orb * sp;
      }
    }
  } else {
    f.guard = null;
    // A punch can be thrown straight out of the shuffle. The feet carry on round (f.glide) while the hands go.
    if (f.act.type === 'shuffle' && f.act.t >= SHUFFLE_PUNCH && f.buffer && f.stamina >= 3) { f.glide = f.act; startPunch(f, f.buffer, false, true); f.buffer = null; }
    else if (f.buffer && f.stamina >= 3 && canChain(f.act, f.buffer)) { startPunch(f, f.buffer, false); f.buffer = null; }
    else {
      // Hold lean, then push towards the opponent: roll under and step in (the paste's quarter-circle).
      if (f.act.type === 'lean' && f.act.rel == null && inp.move === f.dir && f.act.t < 0.3) startWeave(f, true);
      advanceAction(f, o, dt);
    }
  }

  if (f.glide) {
    if (!f.act || f.act.type !== 'punch') f.glide = null;
    else {
      f.glide.t += dt;
      if (f.glide.t < f.glide.dur) f.orbV = slideSpeed(f, o, f.glide); else f.glide = null;
    }
  }

  // Stamina refills when you are not throwing, even while moving or guarding.
  if (f.regenWait <= 0 && f.stamina < 100) {
    let r = T.staminaRegen * f.m.regen;
    if (f.guard) r *= 0.75;
    if (f.hurtT > 0) r *= 0.6;
    f.stamina = Math.min(100, f.stamina + r * dt);
  }
}

// The shuffle can be punched out of this soon after it starts.
const SHUFFLE_PUNCH = 0.06;
const slideSpeed = (f, o, a) => a.dir * Math.max(MIN_GAP, Math.abs(o.x - f.x)) * (T.shuffleArc * Math.PI / 180) * (Math.PI / 2) * Math.sin(Math.PI * a.t / a.dur) / a.dur;

function advanceAction(f, o, dt) {
  const a = f.act;
  a.t += dt;
  if (a.type === 'punch') {
    if (a.phase === 'wind' && a.t >= a.tm.wind) {
      a.phase = 'active'; a.t = 0;
      f.x += f.dir * a.def.lunge * (a.power ? 1.4 : 1) * (a.step ? 2.4 : 1); clampRing(f);
      punchContact(f, o, a);
    } else if (a.phase === 'active' && a.t >= a.tm.act) { a.phase = 'rec'; a.t = 0; }
    else if (a.phase === 'rec' && a.t >= a.rec) f.act = null;
  } else if (a.type === 'lean') {
    // Holding the lean keeps the head back (planted). Letting go starts the return.
    if (a.rel == null) {
      if (!f.leanHeld && a.t >= 0.16) a.rel = a.t;
    } else if (a.t >= a.rel + 0.28) f.act = null;
  } else if (a.type === 'shuffle') {
    // A fast burst round the opponent along an arc: quickest in the middle, then the feet settle (open for a moment).
    if (a.t < a.dur) f.orbV = slideSpeed(f, o, a);
    if (a.t >= a.dur + a.settle) f.act = null;
  } else if (a.type === 'weave') {
    if (Math.abs(o.x - f.x) > MIN_GAP + 8) { f.x += f.dir * (T.weaveStep / a.dur) * dt; clampRing(f); }
    if (a.t >= a.dur) f.act = null;
  } else if (a.type === 'dash') {
    const gap = Math.abs(o.x - f.x);
    let mv = a.v * (T.dashDist / a.dur) * dt;
    if (a.v === f.dir) mv = a.v * Math.min(Math.abs(mv), Math.max(0, gap - MIN_GAP - 4));
    f.x += mv; clampRing(f);
    if (a.t >= a.dur) f.act = null;
  } else if (a.type === 'stun') {
    if (a.t >= a.dur) f.act = null;
  }
}

function punchContact(f, o, a) {
  if (o.act && o.act.type === 'down') return;
  const dist = Math.abs(o.x - f.x);
  a.res = 'miss';
  if (dist > a.def.range * f.m.reach) {
    // Missing costs extra stamina and leaves you open (in and out footwork drains the other fighter).
    a.rec += a.power ? 0.18 : 0.08;
    f.stamina = Math.max(0, f.stamina - staminaCost(a.def, a.power) * T.whiffPenalty / 100);
    if (f.brain) f.brain.frus += 0.6;
    fx('whiff', f, a);
    return;
  }
  resolveHit(f, o, a);
}

// A clean defence. label and color are what pops up, win is the counter window in seconds, rec is extra recovery for the attacker,
// boost (optional) is the counter damage bonus, fast makes the counter start quickly, bite is the stamina the attacker loses (x the punch cost).
function defence(label, color, o) { return Object.assign({ label, color, win: T.counterWindow, rec: 0.1, boost: null, fast: false, avoid: false, bite: T.whiffPenalty / 100 }, o); }

function evade(f, o, a, ev) {
  o.counterT = ev.win; o.counterMax = ev.win; o.counterBoost = ev.boost; o.counterFast = ev.fast;
  a.rec += ev.rec; a.res = 'miss';
  f.stamina = Math.max(0, f.stamina - staminaCost(a.def, a.power) * ev.bite);
  pop(o, ev.label, ev.color);
  fx('slip', o, f, { label: ev.label });
  if (ev.avoid) {
    if (o.act) o.act.avoided = true;
    // already punching out of the shuffle: the counter speeds up
    if (o.act && o.act.type === 'punch' && o.act.phase === 'wind') o.act.tm.wind = o.act.t + Math.max(0, o.act.tm.wind - o.act.t) * (1 - T.counterSpeed / 100);
    const sh = o.glide || o.act;
    fx('avoid', o, f, { kind: a.kind, power: a.power, dir: sh && sh.dir ? sh.dir : 1 });
  }
  if (f.brain) f.brain.frus += ev.avoid ? 1.2 : 0.8;
}

// Which way a fighter's hook sweeps across the screen: +1 is towards the back of the ring (Up), -1 towards the camera (Down).
// The hook is thrown with the lead hand and swings across the body: an orthodox fighter's left hook goes to their right,
// a southpaw's right hook (the same animation, mirrored) goes to their left.
const hookSweep = f => (f.stance === 'southpaw' ? f.dir : -f.dir);
// Extra recovery for the fighter who was avoided, by punch weight (on top of the avoidRec slider, which is the jab's).
const AVOID_REC_ADD = { jab: 0, cross: 0.1, hook: 0.15, upper: 0.2, rhook: 0.18, rupper: 0.22 };
// The rear hook swings the other way to the lead hook.
const sweepOf = (f, kind) => (kind === 'rhook' ? -hookSweep(f) : hookSweep(f));

// The quick shuffle: beats jabs, crosses and straight body shots if it leaves just before they arrive. It does not beat an uppercut,
// and a hook thrown the way the shuffle is heading still catches it. A hook thrown against the shuffle can be avoided, but the timing is tighter.
function shuffleAvoid(f, o, a, oa, ag) {
  const k = a.kind;
  if (isUpper(k)) return null;
  let reach = 0.8 * T.shuffleDur * ag;
  if (isHook(k)) {
    if (oa.dir === sweepOf(f, k)) return null;
    reach *= 0.6;
  }
  if (oa.t < 0.03 || oa.t > 0.03 + reach) return null;
  return defence('AVOIDED!', '#7dd3fc', {
    win: T.avoidWindow, rec: T.avoidRec + AVOID_REC_ADD[k] + (a.power ? 0.1 : 0),
    boost: 0.4 + (isHook(k) ? 0.1 : 0) + (a.power ? 0.1 : 0), fast: true, avoid: true, bite: T.avoidBite / 100,
  });
}

function resolveHit(f, o, a) {
  const def = a.def, head = !a.body;
  let dmg = T[def.dmgKey] * (a.power ? T.powerMult : 1) * a.fac * (a.step ? 1 + T.stepBonus / 100 : 1) * f.m.dmg * o.m.take * (def.mult || 1);

  // Clean defences: the attacker misses, loses stamina, and the defender gets a counter window.
  //  lean (tap or hold) slips head punches, a held lean only keeps slipping straight ones;
  //  the quick shuffle (see shuffleAvoid) beats straight punches; weave beats head punches except the uppercut.
  if (o.act) {
    const oa = o.act, t = oa.t, ag = agility(o), straight = a.kind === 'jab' || a.kind === 'cross';
    let ev = null;
    if (oa.type === 'lean' && head) {
      const w = T.leanWindow * ag;
      if ((t >= 0.04 && t <= 0.04 + w) || (oa.rel == null && t > 0.04 + w && straight)) ev = defence('SLIPPED', '#7dd3fc', { rec: 0.10 });
    } else if (oa.type === 'shuffle') ev = shuffleAvoid(f, o, a, oa, ag);
    else if (oa.type === 'weave' && head && !def.under && t >= 0.05 && t <= 0.05 + 0.27 * ag) ev = defence('WEAVED', '#fde68a', { win: T.counterWindow * 1.25, rec: 0.18 });
    // still sliding round while punching out of a shuffle
    if (!ev && oa.type === 'punch' && o.glide) ev = shuffleAvoid(f, o, a, o.glide, ag);
    if (ev) { evade(f, o, a, ev); return; }
  }

  // A high guard stops head punches, a low guard stops body punches.
  const g = o.act ? null : o.guard;
  if (g && ((head && g === 'high') || (!head && g === 'low'))) {
    // Raising the guard just before the punch lands is a perfect block: no damage, and a counter window.
    if (o.guardAge <= T.perfectWin && (!o.isAI || (o.brain && o.brain.react > 0))) {
      o.counterT = T.counterWindow; o.counterMax = T.counterWindow; o.counterBoost = null; o.counterFast = false; a.rec += 0.12; o.flash = 0.06; a.res = 'hit';
      f.stamina = Math.max(0, f.stamina - staminaCost(def, a.power) * T.whiffPenalty / 100);
      pop(o, 'PERFECT BLOCK', '#fde68a');
      fx('block', f, o, { power: a.power, perfect: true });
      if (f.brain) f.brain.frus += 1;
      return;
    }
    a.res = 'hit';
    // A guard wears down: every punch it absorbs lets the next one through a little more.
    const through = (def.under ? 0.30 : T.blockedPct / 100) * (a.power ? 1.6 : 1) * (1 + T.blockWear / 100 * Math.min(6, o.guardWear));
    o.guardWear += 1;
    o.health -= dmg * through;
    o.stamina = Math.max(0, o.stamina - dmg * (a.power ? 1.6 : 0.9) * T.blockDrain);
    o.x += f.dir * (a.power ? 8 : 3); clampRing(o);
    o.regenWait = Math.max(o.regenWait, 0.4);
    o.flash = 0.06;
    a.rec += 0.04;
    if (a.power) pop(o, 'BLOCKED', '#b6c2cc');
    fx('block', f, o, { power: a.power });
    if (f.brain) f.brain.frus += 0.5;
    checkDown(o, false);
    return;
  }

  let mult = 1, tag = '';
  a.res = 'hit';
  if (f.counterT > 0) { mult += (f.counterBoost != null ? f.counterBoost : T.counterBonus / 100) * f.m.counter; f.counterT = 0; f.counterFast = false; f.counterBoost = null; tag = 'COUNTER!'; }
  else if (o.act && o.act.type === 'punch' && o.act.phase !== 'rec') { mult += 0.25; tag = 'CAUGHT!'; }
  else if (o.act && o.act.type === 'shuffle' && (o.act.t >= o.act.dur * 0.9 || isUpper(a.kind) || (isHook(a.kind) && o.act.dir === sweepOf(f, a.kind)))) { mult += 0.25; tag = 'CAUGHT!'; }
  const wasHurt = o.hurtT > 0;
  if (wasHurt) mult += 0.25;
  dmg *= mult;

  if (head) { o.health -= dmg; o.daze += dmg * def.daze * (a.power ? 1.5 : 1); }
  else { o.health -= dmg * T.bodyDmgPct / 100; o.stamina = Math.max(0, o.stamina - dmg * 1.5); }

  o.act = { type: 'stun', t: 0, dur: def.stun * (a.power ? 1.4 : 1) * (wasHurt ? 1.3 : 1),
            kind: a.kind, body: !head, big: head && (a.power || tag === 'COUNTER!' || wasHurt || a.kind === 'cross') };
  o.x += f.dir * (a.power ? 16 : 7); clampRing(o);
  o.flash = 0.12; o.sinceHit = 0; o.regenWait = Math.max(o.regenWait, 0.6);
  if (o.brain) o.brain.queue.length = 0;

  f.tot.landed++; f.rd.landed++;
  if (a.power) { f.tot.power++; f.rd.power++; }
  f.rd.score += dmg;
  if (f.brain) f.brain.frus = Math.max(0, f.brain.frus - 1.5);

  const label = tag || (a.power ? 'POWER SHOT' : (a.body ? '' : ''));
  if (label) pop(o, label, tag ? '#ffd166' : '#ffffff');

  if (head && !wasHurt && o.daze >= T.hurtLevel) {
    o.hurtT = 2.8; o.daze = T.hurtLevel * 0.4;
    pop(o, 'ROCKED!', '#fbbf24');
  }
  fx('hit', f, o, { power: a.power, kind: a.kind, body: !head, counter: tag === 'COUNTER!', hurt: wasHurt });
  // A power punch or counter on a rocked fighter puts them down.
  checkDown(o, head && wasHurt && (a.power || tag === 'COUNTER!'));
}

function checkDown(o, bigShot) {
  if (o.pendingKd) return;
  if (o.health <= 0 || bigShot) {
    o.health = Math.max(0, o.health);
    o.pendingKd = true;
    o.act = { type: 'down', t: 0 };
    fx('down', o);
  }
}


// Both fighters' circling (hold Up or Down, or a quick shuffle) turns the fight line. Seen from above, each fighter's sideways speed
// is a rigid motion of the line: it turns by the difference of the two speeds over the gap and slides by their average. The gap along
// the line never changes, so circling keeps the distance. A fighter who is not circling stays where they stand.
function orbitStep(p, e, dt) {
  const L = p.x <= e.x ? p : e, R = L === p ? e : p;
  if (!L.orbV && !R.orbV) return;
  const gap = Math.max(MIN_GAP, R.x - L.x);
  const dphi = (L.orbV - R.orbV) / gap * dt;
  const slide = -(L.orbV + R.orbV) / 2 * WORLD.unit * dt;          // along the line's normal; Up is negative
  let cu = Math.cos(WORLD.phi), su = Math.sin(WORLD.phi);
  const sm = ((L.x + R.x) / 2 - WORLD.cx) * WORLD.unit;
  let mx = -WORLD.off * su + sm * cu, mz = WORLD.off * cu + sm * su;   // the midpoint in the ring
  mx += -su * slide; mz += cu * slide;
  const phi = WORLD.phi + dphi;
  cu = Math.cos(phi); su = Math.sin(phi);
  const off = Math.max(-WORLD.bound + 0.9, Math.min(WORLD.bound - 0.9, -mx * su + mz * cu));
  // Turning the line moves the midpoint's place along it a little; slide both fighters by that much so neither is nudged.
  const shift = (mx * cu + mz * su - sm) / WORLD.unit;
  WORLD.phi = phi; WORLD.off = off;
  L.x += shift; R.x += shift; L.slide += shift; R.slide += shift;      // slide is remembered so the renderer can tell it from real footwork
  clampRing(L); clampRing(R);
}
