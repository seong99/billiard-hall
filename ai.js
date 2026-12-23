// 컴퓨터 상대. 여러 가지로 미리 쳐 보고 가장 잘 될 만한 것을 고른 뒤, 실력만큼 실수를 섞는다.
import { TABLES, HALF_L, HALF_W, simulate, minElevation, isFree, placeNear } from './physics.js';
import { cueBall, cueId, targets, judge, readSagu, readThree, finishing, HEAD_LINE } from './rules.js';

export const LEVELS = {
  easy: { name: '쉬움', error: 0.02, tries: 0.35 },
  normal: { name: '보통', error: 0.009, tries: 0.7 },
  hard: { name: '어려움', error: 0.0032, tries: 1 },
};
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());

const withTheta = (t, g, cue, p) => ({ ...p, theta: minElevation(t, g.balls, cue, p.phi, p.b) + 0.01 });

function saguPlans(g, tries) {
  const cue = cueBall(g), t = TABLES.sagu, last = finishing(g), list = [];
  const spins = last ? [[0, 0.2], [0.4, 0.15], [-0.4, 0.15]] : [[0, 0.25], [0.38, 0.1], [-0.38, 0.1], [0, -0.35]];
  const speeds = last ? [2.2, 3.1, 4.2] : [1.1, 1.8, 2.8];
  for (const id of [2, 3]) {
    const o = g.balls.find(b => b.id === id), dx = o.x - cue.x, dy = o.y - cue.y, d = Math.hypot(dx, dy), base = Math.atan2(dy, dx);
    const n = last ? 12 : 9;
    for (let i = -n; i <= n; i++) {
      const off = i / (n + 0.6) * 2 * t.R;
      const phi = base + Math.asin(Math.max(-1, Math.min(1, off / d)));
      for (const V of speeds) for (const [a, b] of spins) list.push({ phi, a, b, V });
    }
  }
  const banks = last ? 60 : 20;
  for (let i = 0; i < banks; i++) for (const V of last ? [2.6, 3.8] : [2.4]) for (const a of [-0.3, 0.3]) list.push({ phi: (i + Math.random()) / banks * 2 * Math.PI, a, b: 0.1, V });
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  list.length = Math.floor(list.length * tries);
  return list;
}

function saguScore(g, p) {
  const me = cueId(g), { balls, shot } = simulate(TABLES.sagu, g.balls, me, p), r = readSagu(shot.seq, me);
  if (shot.out.length || r.enemy) return { ok: false, v: -1 };
  if (r.none) return { ok: false, v: -1 };
  if (r.reds < 2 || (finishing(g) && r.rails < 3)) return { ok: false, v: r.reds * 0.1 };
  const [c, a, b] = [me, 2, 3].map(id => balls.find(x => x.id === id));
  return { ok: true, v: 1 + 0.3 / (0.4 + Math.hypot(a.x - b.x, a.y - b.y) + 0.5 * Math.hypot(a.x - c.x, a.y - c.y)) };
}

// 3구는 두께, 회전, 세기를 고루 섞어 많이 쳐 보고 세 번 돌아 맞는 길을 찾는다
function threePlans(g, tries) {
  const cue = cueBall(g), t = TABLES.three, list = [], n = Math.round(620 * tries), pick = a => a[Math.floor(Math.random() * a.length)];
  for (let i = 0; i < n; i++) {
    const a = pick([-0.45, -0.3, -0.15, 0, 0.15, 0.3, 0.45]), b = pick([-0.2, 0, 0.15, 0.3]), V = 2.4 + Math.random() * 2.8;
    if (i % 6 === 5 && !g.isBreak) { list.push({ phi: Math.random() * 2 * Math.PI, a, b, V }); continue; } // 쿠션부터 치는 길
    const id = pick(targets(g)), o = g.balls.find(x => x.id === id), dx = o.x - cue.x, dy = o.y - cue.y, d = Math.hypot(dx, dy);
    list.push({ phi: Math.atan2(dy, dx) + Math.asin(Math.max(-1, Math.min(1, (Math.random() * 1.9 - 0.95) * 2 * t.R / d))), a, b, V });
  }
  return list;
}
function threeScore(g, p) {
  const me = cueId(g), { shot } = simulate(TABLES.three, g.balls, me, p), r = readThree(shot.seq, me);
  if (shot.out.length || r.first === undefined || (g.isBreak && r.first !== 2)) return { ok: false, v: -1 };
  return r.hits === 2 && r.rails >= 3 ? { ok: true, v: 1 } : { ok: false, v: r.hits * 0.1 };
}

function clear(t, balls, x1, y1, x2, y2, skip) {
  const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy || 1e-9;
  return balls.every(b => {
    if (!b.on || skip.includes(b.id)) return true;
    const s = Math.max(0, Math.min(1, ((b.x - x1) * dx + (b.y - y1) * dy) / l2));
    return Math.hypot(b.x - x1 - dx * s, b.y - y1 - dy * s) >= 2 * t.R;
  });
}
function potLines(g, ids) {
  const t = TABLES.pool, list = [];
  for (const id of ids) {
    const b = g.balls.find(x => x.id === id);
    t.pockets.forEach((p, i) => {
      const side = i % 3 === 1;
      const px = side ? p.x : Math.sign(p.x) * (HALF_L - 0.022), py = Math.sign(p.y) * (side ? HALF_W : HALF_W - 0.022);
      const dx = px - b.x, dy = py - b.y, d = Math.hypot(dx, dy) || 1e-3, ux = dx / d, uy = dy / d;
      if ((side && Math.abs(uy) < 0.6) || !clear(t, g.balls, b.x, b.y, px, py, [0, id])) return;
      list.push({ id, d, ux, uy, gx: b.x - ux * 2 * t.R, gy: b.y - uy * 2 * t.R });
    });
  }
  return list;
}
function potShots(g, ids) {
  const t = TABLES.pool, cue = g.balls[0], list = [];
  for (const l of potLines(g, ids)) {
    const dx = l.gx - cue.x, dy = l.gy - cue.y, d = Math.hypot(dx, dy) || 1e-3, cut = (dx * l.ux + dy * l.uy) / d;
    if (cut < 0.22 || !clear(t, g.balls, cue.x, cue.y, l.gx, l.gy, [0, l.id])) continue;
    list.push({ phi: Math.atan2(dy, dx), need: (0.6 + 0.55 * l.d + 0.35 * d) / cut, ease: cut * cut / (l.d + 0.3) / (d + 0.6) });
  }
  return list.sort((a, b) => b.ease - a.ease);
}
function poolScore(g, p) {
  const legal = targets(g), me = g.turn, { balls, shot } = simulate(TABLES.pool, g.balls, 0, p);
  const copy = { ...g, balls, groups: [...g.groups], best: [...g.best], innings: [...g.innings] };
  const r = judge(copy, shot, legal);
  if (copy.winner !== null) return { ok: copy.winner === me, v: copy.winner === me ? 9 : -9 };
  if (r.type === 'foul') return { ok: false, v: -1 };
  const next = potShots(copy, targets(copy)), ease = next.length ? Math.min(0.5, next[0].ease * 0.25) : 0;
  return copy.turn === me ? { ok: true, v: 1 + ease } : { ok: false, v: -ease };
}

export function aiPlace(g) {
  const t = TABLES.pool;
  let best = null;
  for (const l of potLines(g, targets(g))) for (const back of [0.22, 0.36, 0.5]) {
    const x = l.gx - l.ux * back, y = l.gy - l.uy * back;
    if (!isFree(t, g.balls, x, y, 0) || !clear(t, g.balls, x, y, l.gx, l.gy, [0, l.id])) continue;
    const cost = l.d + back * 0.5;
    if (!best || cost < best.cost) best = { x, y, z: t.R, cost };
  }
  if (!best) return placeNear(t, g.balls, 0, HEAD_LINE, 0);
  return { x: best.x, y: best.y, z: best.z };
}

// 실력만큼 실수를 섞는다. shake 는 겐세이에 흔들린 정도(1이 보통)
export function spoil(g, levelName, p, shake = 1) {
  const e = (LEVELS[levelName] || LEVELS.normal).error * shake * (g.game === 'three' ? 1.6 : 1);
  const q = { ...p, phi: p.phi + gauss() * e, V: Math.max(0.4, p.V * (1 + gauss() * e * 5)), a: p.a + gauss() * e * 2, b: p.b + gauss() * e * 2 };
  return { ...q, theta: Math.max(p.theta, minElevation(TABLES[g.game], g.balls, cueBall(g), q.phi, q.b)) };
}

// pause 는 화면이 멈추지 않게 쉬는 함수이고 true 를 돌려주면 그만둔다
export async function plan(g, levelName, pause) {
  const level = LEVELS[levelName] || LEVELS.normal, t = TABLES[g.game], cue = cueBall(g);
  if (g.game === 'pool' && g.isBreak) {
    const one = g.balls[1];
    return withTheta(t, g, cue, { phi: Math.atan2(one.y - cue.y, one.x - cue.x), a: 0, b: 0.05, V: 6.8 });
  }
  const score = g.game === 'sagu' ? saguScore : g.game === 'three' ? threeScore : poolScore, done = [];
  const tryAll = async list => {
    for (const raw of list) {
      const p = withTheta(t, g, cue, raw);
      done.push({ p, ...score(g, p) });
      if (await pause()) return;
    }
  };
  if (g.game === 'sagu') await tryAll(saguPlans(g, level.tries)); else if (g.game === 'three') await tryAll(threePlans(g, level.tries));
  else {
    const list = [];
    for (const c of potShots(g, targets(g)).slice(0, 12)) for (const [k, b] of [[1, 0], [1.4, -0.3], [1.5, 0.3]]) for (const da of [-0.006, 0, 0.006]) list.push({ phi: c.phi + da, a: 0, b, V: Math.min(5.5, c.need * k) });
    list.length = Math.floor(list.length * Math.max(0.5, level.tries));
    await tryAll(list);
    if (!done.some(d => d.ok)) {
      const n = Math.floor(70 * level.tries), more = [];
      for (let i = 0; i < n; i++) more.push({ phi: (i + Math.random()) / n * 2 * Math.PI, a: 0, b: 0, V: 1.5 + Math.random() * 2 });
      for (const id of targets(g)) { const b = g.balls.find(x => x.id === id); more.push({ phi: Math.atan2(b.y - cue.y, b.x - cue.x), a: 0, b: 0, V: 1.8 }); }
      await tryAll(more);
    }
  }
  done.sort((a, b) => b.v - a.v);
  const top = done.filter(d => d.ok).slice(0, Math.ceil(12 * level.tries));
  let best = done[0];
  // 조금 틀어져도 되는 길을 고른다
  for (const d of top) {
    let sum = d.v;
    for (const [dp, dv] of [[-0.004, 1], [0.004, 1], [-0.0015, 1.03], [0.0015, 0.97]]) sum += score(g, { ...d.p, phi: d.p.phi + dp, V: d.p.V * dv }).v;
    d.sum = sum;
    if (best.sum === undefined || sum > best.sum) best = d;
    if (await pause()) break;
  }
  return best.p;
}
