'use strict';
// Computer opponent. From the video: a pressure fighter who walks forward, throws steady volume
// to head and body, often into the guard, and gets wilder when frustrated. Reactions are my guess.

function newBrain() {
  return { t: 0.4, queue: [], frus: 0, mode: 'high', guardUntil: 0, seen: false, retreat: 0, mashT: 0, react: 0, circ: 0, circDir: 1, hold: 0, sawShuf: false };
}

function queueCombo(b, f, dist, wild) {
  const P = f.ai;      // the fighter's style (config.js)
  const n = 1 + (Math.random() < 0.45 + P.combo ? 1 : 0) + (Math.random() < 0.2 + 0.2 * wild + P.combo ? 1 : 0);
  for (let i = 0; i < n; i++) {
    const r = Math.random();
    let kind = r < P.mix[0] ? 'jab' : r < P.mix[1] ? 'cross' : r < P.mix[2] ? 'hook' : 'upper';
    if (kind === 'upper' && dist > 78) kind = 'hook';
    const power = i === n - 1 && Math.random() < 0.07 + P.power + 0.15 * wild + (f.stamina > 60 ? 0.05 : 0);
    b.queue.push({ kind, body: Math.random() < P.body, power });
  }
}

function aiInput(f, o, dt) {
  const b = f.brain, P = f.ai, sk = Math.max(0, Math.min(1, T.oppSkill + P.sk)), ag = T.oppAggression * P.ag;
  const inp = { move: 0, orb: 0, block: false, low: false, punch: null, power: false, lean: false, shuffle: 0, weave: false, dash: 0 };
  b.t -= dt; b.guardUntil -= dt; b.react = Math.max(0, b.react - dt); b.hold = Math.max(0, b.hold - dt); b.circ = Math.max(0, b.circ - dt);
  b.frus = Math.max(0, b.frus - 0.15 * dt);
  if (f.act) {
    // A queued straight right goes in as the jab comes back; a clean avoid frees us to counter out of the shuffle.
    const link = f.act.type === 'punch' && f.act.kind === 'jab' && !f.act.power && f.act.phase === 'rec' && b.queue.length && b.queue[0].kind === 'cross' && f.stamina >= 22 && b.hold <= 0;
    if (link) { const q = b.queue.shift(); inp.punch = q.kind; inp.low = q.body; inp.power = q.power; return inp; }
    if (!(f.act.type === 'shuffle' && f.act.avoided)) return inp;
  }

  const dist = Math.abs(o.x - f.x), jabR = PUNCHES.jab.range * f.m.reach;
  const lowSta = f.stamina < 22;
  const oa = o.act;

  // React to a punch we can see winding up. Slow wind-ups (hooks, power punches) are easier to read.
  if (!oa || oa.type !== 'punch') b.seen = false;
  else if (oa.phase === 'wind' && !b.seen) {
    b.seen = true;
    const reaction = 0.22 - 0.14 * sk + Math.random() * 0.05;
    if (dist < oa.def.range * o.m.reach + 30 && oa.tm.wind > reaction && Math.random() < 0.15 + 0.75 * sk) {
      if (oa.body) { b.mode = 'low'; b.guardUntil = 0.6; b.react = 0.45; }
      else if (sk > 0.35 && f.stamina >= 8 && Math.random() < 0.45) {
        // A better opponent picks the right escape: shuffle round a straight punch, weave or shuffle against a hook's sweep, lean otherwise.
        // Shuffling against the attacker's hook sweep is the hook-safe direction (it depends on their stance).
        const k = isHook(oa.kind) ? 'hook' : oa.kind, safe = -sweepOf(o, oa.kind);
        if ((k === 'jab' || k === 'cross') && sk > 0.4 && f.stamina >= 7 && Math.random() < 0.4) inp.shuffle = Math.random() < 0.3 + 0.5 * sk ? safe : -safe;
        else if (k === 'hook' && sk > 0.5 && f.stamina >= 7 && Math.random() < 0.3) inp.shuffle = safe;
        else if (k === 'hook' && sk > 0.3 && Math.random() < 0.5) inp.weave = true;
        else inp.lean = true;
        return inp;
      }
      else { b.mode = 'high'; b.guardUntil = 0.6; b.react = 0.45; }
    }
  }

  // The opponent has just shuffled round us and is open for a moment. A hook thrown the way they are heading catches them
  // whatever they do; against the other direction we wait for their feet to settle and hit them then.
  if (oa && oa.type === 'shuffle') {
    if (!b.sawShuf) {
      b.sawShuf = true;
      if (!lowSta && !b.queue.length && dist <= PUNCHES.hook.range + 40 && Math.random() < 0.2 + 0.6 * sk) {
        if (oa.dir === hookSweep(f)) b.queue.push({ kind: 'hook', body: false, power: false });
        else { b.queue.push({ kind: Math.random() < 0.5 ? 'jab' : 'cross', body: false, power: false }); b.hold = Math.max(0, oa.dur - oa.t); }
      }
    }
  } else b.sawShuf = false;

  // We just made them miss: hit back inside the counter window. After a clean avoid a hook or an uppercut is the natural follow-up.
  if (f.counterT > 0 && !b.queue.length && !lowSta && dist <= jabR + 30 && Math.random() < dt * (3 + 5 * sk)) {
    let kind = Math.random() < 0.5 ? 'jab' : 'cross';
    if (f.counterFast && Math.random() < 0.7) kind = Math.random() < 0.6 ? 'hook' : 'upper';
    if (kind === 'upper' && dist > 78) kind = 'hook';
    b.queue.push({ kind, body: false, power: false });
  }

  // Throw the next punch of a combination as soon as we are free.
  if (b.queue.length && !lowSta && b.hold <= 0) {
    const q = b.queue.shift();
    inp.punch = q.kind; inp.low = q.body; inp.power = q.power;
    return inp;
  }

  // Decision tick.
  if (b.t <= 0) {
    const wild = Math.min(1, b.frus / 4);
    b.t = (0.38 + Math.random() * 0.3) * (1 - 0.35 * wild);
    if (b.guardUntil <= 0) b.mode = Math.random() < 0.65 + 0.30 * sk ? 'high' : 'none';
    const punishing = oa && oa.type === 'punch' && oa.phase === 'rec';
    const reach = jabR + 8 + 30 * wild;
    // Now and then circle the opponent for a moment, keeping the guard up.
    if (b.circ <= 0 && !lowSta && Math.random() < 0.05 + 0.08 * sk + P.circ) {
      b.circ = 0.6 + Math.random() * 0.8;
      // Wander either way, but once the ring has turned a long way round, mostly come back towards side on (keeps the view calm).
      const back = -Math.sign(WORLD.phi) * (f.x < o.x ? 1 : -1);
      b.circDir = Math.abs(WORLD.phi) > 0.8 && Math.random() < 0.85 ? back : (Math.random() < 0.5 ? 1 : -1);
    }
    if (lowSta) { b.mode = 'high'; b.retreat = 0.5; }
    else if (dist <= reach && Math.random() < 0.30 * ag + 0.25 * wild + (punishing ? 0.45 * (0.4 + 0.6 * sk) * P.punish : 0)) {
      queueCombo(b, f, dist, wild);
    }
  }

  // Footwork: stay at jab range, back off when tired.
  const want = lowSta ? 150 : jabR - 12 + P.range + (b.frus > 3 ? 25 : 0);
  if (b.retreat > 0) { b.retreat -= dt; inp.move = -f.dir; }
  else if (dist > want + 14) inp.move = f.dir;
  else if (dist < want - 22) inp.move = -f.dir;

  if (b.circ > 0 && !lowSta) inp.orb = b.circDir;
  if (b.mode !== 'none' || b.guardUntil > 0) { inp.block = true; inp.low = b.mode === 'low'; }
  return inp;
}
