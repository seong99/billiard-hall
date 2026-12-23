// 게임 진행, 조작, 시점
import { TABLES, HALF_L, HALF_W, strike, step, newShot, record, minElevation, placeNear } from './physics.js';
import { newGame, judge, targets, cueId, cueBall, finishing, table, HEAD_LINE, groupOf, carom, objects } from './rules.js';
import { plan as think, spoil, aiPlace } from './ai.js';
import { createHall, EDGE, BED, MENU, pos, seatAt } from './scene.js';
import { Online, makeCode, packGame, BETS } from './net.js';
import * as snd from './sound.js';
import { TALK, CALLS, SAY, CHAT, ANSWER, SPOT } from './lines.js';
import { PARTS, DEFAULT, openLook, randomLook, hides } from './looks.js';

const $ = id => document.getElementById(id);
const wait = ms => new Promise(r => setTimeout(r, ms));
const lerp = (a, b, k) => a + (b - a) * k;
const turnTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const pickOne = a => a[Math.floor(Math.random() * a.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const coarse = matchMedia('(pointer: coarse)').matches;

const prefs = { game: 'sagu', mode: 'ai', level: 'normal', h0: 10, h1: 10, t0: 5, t1: 5, bet: 'fee', nick: '', guide: 'long', sound: 'on' };
try { Object.assign(prefs, JSON.parse(localStorage.getItem('hall-prefs'))); } catch { /* 저장된 설정이 없다 */ }
const looks = [0, 1].map(i => openLook(prefs.looks?.[i]) || [...DEFAULT[i]]); // 나, 상대
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 저장이 막힌 브라우저 */ } };

const hall = createHall($('view')), { T, camera, people, boss, rider } = hall;
let rec = null, replay = null, wall = 0, g = null, phase = 'idle', view = 'me', token = 0, shot = null, legal = null, clock = 0, lastPlan = null, history = [];
const A = { phi: 0, lift: 0, a: 0, b: 0, power: 0, pull: 0.03, head: 0.35 };
const look = { yaw: Math.PI / 2, pitch: -0.42, hand: false };
const chalk = [1, 1], names = ['나', '컴퓨터'];
let bill = { start: Date.now(), food: 0 }, sway = 0, swayPow = 0, genLeft = 0, aiShake = 1, aiGenAt = 0, net = null, netN = 0, seenShot = -1, seenGen = -1, pendingState = null, starter = 0, seenAgain = 0;
let hit = null, near = null; // hit 은 친 직후 큐를 뻗는 동작, near 는 아깝게 빗나간 거리

const vmax = () => ({ sagu: 5.6, three: 6.4, pool: 7 })[g.game];
const both = seq => objects(g).every(v => seq.includes(v)); // 두 공을 다 맞혔는지
const unit = () => g.game === 'three' ? '점' : '개';
const seat = () => g?.mode === 'online' ? net.seat : g?.mode === 'two' ? g.turn : 0;
const mine = () => !!g && g.winner === null && (g.mode === 'solo' || g.mode === 'two' || g.turn === seat()) && (g.mode !== 'online' || !!net?.other);
const canAct = () => !replay && mine() && ['walk', 'goto', 'aim'].includes(phase);
const limitNow = () => 0.34 + 0.24 * chalk[g ? g.turn : 0];
const swayPhi = () => sway > 0 ? Math.sin(performance.now() / 95) * swayPow * Math.min(1, sway) : 0;
const curTheta = () => Math.max(A.lift, minElevation(table(g), g.balls, cueBall(g), A.phi, A.b));
const curPlan = () => ({ phi: A.phi + swayPhi(), theta: curTheta(), a: A.a, b: A.b, V: 0.35 + (vmax() - 0.35) * A.power ** 1.6 });
const say = t => { $('msg').textContent = t; };

// ---------- 당구대 둘레를 걷기 ----------
const PX = HALF_L + 0.47, PY = HALF_W + 0.47, ROUND = 4 * (PX + PY);
function ringPoint(s) {
  s = ((s % ROUND) + ROUND) % ROUND;
  if (s < 2 * PX) return [-PX + s, -PY]; s -= 2 * PX;
  if (s < 2 * PY) return [PX, -PY + s]; s -= 2 * PY;
  if (s < 2 * PX) return [PX - s, PY]; s -= 2 * PX;
  return [-PX, PY - s];
}
function ringAt(x, y) {
  if (Math.abs(x) / PX > Math.abs(y) / PY) { const c = clamp(y, -PY, PY); return x > 0 ? 2 * PX + c + PY : 4 * PX + 2 * PY + PY - c; }
  const c = clamp(x, -PX, PX); return y < 0 ? c + PX : 2 * PX + 2 * PY + PX - c;
}
function standAt(phi, cue) {
  const dx = -Math.cos(phi), dy = -Math.sin(phi);
  const t = Math.max(0.92, Math.min(dx ? (Math.sign(dx) * PX - cue.x) / dx : 9, dy ? (Math.sign(dy) * PY - cue.y) / dy : 9));
  return [cue.x + dx * t, cue.y + dy * t];
}
const walks = [null, null];
const NOOK = -3.3; // 소파와 탁자 사이. 이 안쪽은 탁자를 돌아서 드나든다
function walkTo(i, x, y, yaw) {
  const p = people[i], via = [], end = v => v > 0.3 ? 1.12 : -0.52;
  if (p.sitting) { p.sitting = false; p.bowl = null; p.bite = 0; hall.sticks(i, true); [p.x, p.y] = [-3.72, seatAt(i).y]; }
  if (p.x < NOOK) via.push([-3.72, end(p.y)], [-2.85, end(p.y)]);
  if (x < NOOK) via.push([-2.85, end(y)], [-3.72, end(y)]);
  return new Promise(done => { walks[i]?.done(false); walks[i] = { x, y, yaw, done, via }; });
}
function moveBody(p, nx, ny, dt) {
  const d = Math.hypot(nx - p.x, ny - p.y);
  p.x = nx; p.y = ny;
  const v = dt > 0 ? d / dt : 0;
  p.move += (Math.min(1, v / 1.1) - p.move) * Math.min(1, dt * 10);
  const before = Math.floor(p.phase / Math.PI); p.phase += d * 4.6;
  if (Math.floor(p.phase / Math.PI) !== before && v > 0.5) snd.play('step');
}
function runWalks(dt) {
  walks.forEach((w, i) => {
    if (!w) return;
    const p = people[i], v = (w.fast ? 4 : 2.7) * dt, nook = p.x < -2.7 && (w.via.length || w.x < NOOK);
    if (w.via.length && Math.hypot(w.via[0][0] - p.x, w.via[0][1] - p.y) < 0.12) w.via.shift();
    const goal = w.via[0] || [w.x, w.y], far = Math.hypot(w.x - p.x, w.y - p.y);
    const s0 = ringAt(p.x, p.y), s1 = ringAt(...goal);
    let ds = ((s1 - s0) % ROUND + ROUND) % ROUND; if (ds > ROUND / 2) ds -= ROUND;
    let tx, ty;
    if (nook || Math.abs(ds) < 0.35 || far < 0.3) [tx, ty] = goal;
    else { const [ax, ay] = ringPoint(s0), off = Math.hypot(ax - p.x, ay - p.y); [tx, ty] = off > 0.25 ? [ax, ay] : ringPoint(s0 + Math.sign(ds) * Math.min(Math.abs(ds), 0.3)); }
    const d = Math.hypot(tx - p.x, ty - p.y);
    if (!w.via.length && (far <= v || (d < 1e-6 && far < 0.05))) { moveBody(p, w.x, w.y, dt); p.yaw = w.yaw; walks[i] = null; w.done(true); return; }
    const k = Math.min(1, v / Math.max(d, 1e-6));
    p.yaw += turnTo(p.yaw, Math.atan2(ty - p.y, tx - p.x)) * Math.min(1, dt * 9);
    moveBody(p, p.x + (tx - p.x) * k, p.y + (ty - p.y) * k, dt);
  });
}
function pushOut(x, y) {
  for (const cy of [0, -3.6]) {
    const hx = HALF_L + EDGE + 0.24, hy = HALF_W + EDGE + 0.24, dx = x, dy = y - cy;
    if (Math.abs(dx) < hx && Math.abs(dy) < hy) { if (hx - Math.abs(dx) < hy - Math.abs(dy)) x = Math.sign(dx || 1) * hx; else y = cy + Math.sign(dy || 1) * hy; }
  }
  return [clamp(x, -3.0, 3.3), clamp(y, -5.8, 2.5)];
}

// ---------- 자세 ----------
function cuePose(ball, p, pull) {
  const R = table(g).R, k = Math.cos(p.theta), s = Math.sin(p.theta), dx = Math.cos(p.phi), dy = Math.sin(p.phi), c = [dx * k, dy * k, -s];
  const f = Math.sqrt(Math.max(0, 1 - p.a * p.a - p.b * p.b)), at = i => R * (p.a * [dy, -dx, 0][i] + p.b * [dx * s, dy * s, k][i] - f * c[i]) - c[i] * pull;
  return { tip: pos(ball.x + at(0), ball.y + at(1), ball.z + at(2)), dir: new T.Vector3(c[0], c[2], -c[1]), theta: p.theta, pull };
}
async function takeStance(phi) {
  if (!canAct()) return;
  A.phi = phi; look.hand = false; people[seat()].act = null;
  const me = people[seat()], cue = cueBall(g), [x, y] = standAt(phi, cue);
  if (Math.hypot(me.x - x, me.y - y) > 0.45) {
    me.aim = null; phase = 'goto'; ui();
    if (!await walkTo(seat(), x, y, phi) || phase !== 'goto') return;
  }
  if (phase !== 'aim') { phase = 'aim'; aiGenAt = g.mode === 'ai' && Math.random() < 0.35 ? performance.now() + 2500 + Math.random() * 5000 : 0; }
  clearWay(); say(finishing(g) ? '쿠션 세 번을 먼저 맞고 빨간 공 두 개' : ''); ui();
}
function standUp() {
  if (!canAct()) return;
  walks[seat()]?.done(false); walks[seat()] = null;
  people[seat()].aim = null; phase = 'walk'; setPower(0); faceTable(true); ui();
}
// 기다리는 사람이 치는 사람을 막고 서 있으면 비켜 준다
function clearWay() {
  const i = 1 - g.turn, p = people[i], q = people[g.turn];
  if (g.mode === 'solo' || (g.mode === 'online' && i === net.seat) || (g.mode === 'ai' && i === 0) || p.sitting || walks[i] || p.act?.kind === 'peek') return;
  if (Math.hypot(p.x - q.x, p.y - q.y) < 1.1 || (view === 'me' && Math.abs(turnTo(A.phi, Math.atan2(p.y - q.y, p.x - q.x))) < 0.35)) {
    const [x, y] = ringPoint(ringAt(q.x, q.y) + ROUND * (Math.random() < 0.5 ? 0.27 : 0.73)); walkTo(i, x * 1.12, y * 1.2, Math.atan2(-y, -x));
  }
}
function faceTable(cueToo) {
  const p = people[seat()], b = cueToo && g ? cueBall(g) : { x: 0, y: 0 };
  look.goal = { yaw: Math.atan2(b.y - p.y, b.x - p.x), pitch: -Math.atan2(1.62 - BED, Math.max(0.9, Math.hypot(b.x - p.x, b.y - p.y))) };
}
function nearestPhi() {
  const cue = cueBall(g), ids = targets(g), list = ids.map(id => g.balls.find(b => b.id === id)).filter(b => b.on);
  list.sort((a, b) => Math.hypot(a.x - cue.x, a.y - cue.y) - Math.hypot(b.x - cue.x, b.y - cue.y));
  const o = g.isBreak ? (g.game === 'three' ? g.balls[2] : g.game === 'sagu' ? g.balls.find(b => b.id > 1 && Math.sign(b.x) !== Math.sign(cue.x)) : g.balls[1]) : list[0];
  return Math.atan2(o.y - cue.y, o.x - cue.x);
}

// ---------- 치기 ----------
function setPower(v) {
  A.power = clamp(v, 0, 1);
  $('fill').style.transform = `scaleX(${A.power})`; $('power').setAttribute('aria-valuenow', Math.round(A.power * 100));
  $('plabel').textContent = A.power > 0 ? `힘 ${Math.round(A.power * 100)}` : phase === 'aim' ? '끌었다 놓으면 칩니다' : '먼저 자세를 잡으세요';
  if (phase === 'aim') A.pull = 0.03 + A.power * 0.27;
}
function shoot() {
  if (phase !== 'aim' || !mine() || A.power < 0.02) { setPower(0); return; }
  const p = curPlan(), i = g.turn;
  p.miss = Math.hypot(p.a, p.b) > limitNow() + (Math.random() - 0.5) * 0.02;
  chalk[i] = Math.max(0, chalk[i] - 0.13);
  if (g.mode === 'solo') history.push(JSON.stringify({ g, bill }));
  if (g.mode === 'online') { const c = cueBall(g); net.send({ shot: { n: netN, plan: p, x: c.x, y: c.y } }); }
  release(p, A.pull);
}
async function release(p, pull) {
  stopReplay(); rec = { t: 0, by: g.turn, frames: [], ev: [], game: g.game };
  const id = ++token; phase = 'stroke'; lastPlan = p; ui();
  const man = people[g.turn], cue = cueBall(g), ms = clamp(pull / Math.max(0.6, p.V) * 1000, 45, 260), t0 = performance.now();
  for (;;) {
    const k = Math.min(1, (performance.now() - t0) / ms); man.aim = cuePose(cue, p, lerp(pull, 0.001, k * k));
    if (k >= 1) break; await wait(8); if (id !== token) return;
  }
  legal = targets(g); shot = newShot(); near = null; wall = 0; hit = { at: { ...cue }, p, t: 0, man };
  strike(table(g), cue, p);
  if (p.miss) { snd.play('miss'); bubble(g.turn, '삑사리'); tease('slip', 700); } else snd.play('cue', p.V);
  if (!p.miss && p.theta > 0.75 && g.game === 'sagu' && g.handi[g.turn] <= 30) bossSay('masse'); else if (p.V > vmax() * 0.93) bossSay('hard');
  phase = 'roll'; clock = 0; setPower(0); look.hand = false; ui();
}
function roll(dt) {
  const t = table(g), log = record(shot, cueId(g), (kind, v, b, p) => {
    snd.play(kind, v); rec?.ev.push({ t: rec.t, kind, v }); if (kind === 'pocket') { hall.sink(b, p); if (rec && b.id !== 0) { rec.hit = rec.t; rec.who = b.id; } }
    if (rec && kind === 'ball') { rec.first ??= rec.t; if (carom(g) && !rec.hit && both(shot.seq)) rec.hit = rec.t; }
  });
  // 화면이 느리거나 다른 탭에 가 있던 사이에 상대 쪽 결과가 먼저 왔으면 끝까지 바로 굴린다
  clock = pendingState && g.mode === 'online' && g.turn !== net?.seat ? 40 : Math.min(clock + Math.max(dt, rawDt), 0.6);
  let moving = true;
  while (clock >= 1 / 800 && moving) { moving = step(t, g.balls, 1 / 800, log); clock -= 1 / 800; closest(t); }
  hall.placeBalls(g.balls, dt);
  if (!moving && !hall.sinking()) settle();
}
// ---------- 리플레이 ----------
// 볼 만한 순간과 자막을 정한다
function tagShot() {
  if (!rec) return; const r = rec, slip = lastPlan?.miss, reds = carom(g) && both(shot.seq), rails = reds ? shot.seq.slice(0, Math.max(...objects(g).map(v => shot.seq.indexOf(v)))).filter(v => v === 'r').length : 0, pots = shot.potted.filter(v => v !== 0);
  const mm = carom(g) && !reds && near !== null && near < 0.03 ? Math.max(1, Math.round(near * 1000)) : 0;
  r.key = slip ? r.struck : r.hit ?? (mm ? r.close : null) ?? r.first ?? r.struck; r.end = r.t;
  r.text = slip ? '삑사리' : shot.out.length ? '공이 나갔습니다' : reds && g.game === 'three' ? (rails >= 3 ? `쿠션 ${rails}번, 성공` : `쿠션 ${rails}번이라 모자랍니다`) : reds ? (rails ? `쿠션 ${rails}번 돌아서 성공` : '두 개 다 맞혔습니다') : mm ? `${mm}mm 차이` : pots.length ? `${pots.join('번, ')}번 들어감` : '';
  r.star = slip || shot.out.length > 0 || (mm && mm <= 12) || rails >= 3 || pots.length > 1; r.done = true;
}
function record3d(dt) {
  if (!rec || rec.done || (phase !== 'stroke' && phase !== 'roll') || rec.frames.length > 2400) return;
  rec.t += dt; const p = people[rec.by]; if (phase === 'roll') rec.struck ??= rec.t;
  rec.frames.push({ t: rec.t, balls: hall.snap(), man: { x: p.x, y: p.y, yaw: p.yaw, aim: p.aim } });
}
function startReplay() {
  if (!rec?.done || replay || rec.frames.length < 3 || phase === 'stroke' || phase === 'roll') return;
  if (charge || A.power) { charge = false; setPower(0); }
  const man = hall.actor(rec.by), a = rec.frames[0], id = rec.text === '삑사리' ? cueId({ ...g, turn: rec.by }) : rec.who ?? cueId({ ...g, turn: rec.by }), at = t => { const f = rec.frames.find(f => f.t >= t) || rec.frames.at(-1); return f.balls.find(b => b.id === id).p; };
  // 주인공 공이 달리는 방향의 옆에서 찍는다. 두 쪽 가운데 당구대 바깥에 가까운 쪽
  const k = at(rec.key), from = at(Math.max(rec.t0 ?? 0, rec.key - 0.25)), dir = k.clone().sub(from).setY(0); if (dir.length() < 0.01) dir.set(Math.cos(a.man.yaw), 0, -Math.sin(a.man.yaw)); dir.normalize();
  const side = new T.Vector3(-dir.z, 0, dir.x); if (side.dot(k) < 0) side.negate();
  Object.assign(man, { lean: 1, sitting: false, act: null, smoke: false, bowl: null, mood: 'plain' }); man.root.visible = true; man.show('full');
  replay = { t: Math.max(0, rec.key - 2.6), i: 0, ev: 0, stop: Math.min(rec.end, rec.key + 1.1), key: k.clone(), side, dir, man, id, hold: 0 };
  replay.ev = rec.ev.findIndex(e => e.t >= replay.t); if (replay.ev < 0) replay.ev = rec.ev.length;
  $('play').classList.add('rep'); $('repText').textContent = rec.text || '다시 보기'; $('rep').hidden = false; hall.roof(true); snap = true; ui();
}
function stopReplay() {
  if (!replay) return; replay.man.root.visible = false; replay.man.aim = null; replay = null;
  $('play').classList.remove('rep'); $('rep').hidden = true; hall.roof(view === 'me'); if (g) hall.placeBalls(g.balls); snap = true; ui();
}
function runReplay(dt) {
  const r = replay, near = Math.abs(r.t - rec.key), speed = near < 0.35 ? 0.16 : near < 0.7 ? 0.45 : 1; r.t += dt * speed;
  if (r.t >= r.stop) { r.t = r.stop; r.hold += dt; if (r.hold > 0.9) { stopReplay(); return; } }
  while (rec.ev[r.ev] && rec.ev[r.ev].t <= r.t) { const e = rec.ev[r.ev++]; snd.play(e.kind, e.v); }
  const F = rec.frames; while (r.i < F.length - 2 && F[r.i + 1].t <= r.t) r.i++;
  const a = F[r.i], b = F[r.i + 1], k = clamp((r.t - a.t) / Math.max(1e-4, b.t - a.t), 0, 1);
  hall.unsnap(a.balls, b.balls, k); Object.assign(r.man, { x: a.man.x, y: a.man.y, yaw: a.man.yaw, aim: a.man.aim, lookAt: a.balls.find(o => o.id === r.id).p }); if (a.man.aim) r.man.lean = 1;
  $('repSpeed').textContent = speed < 1 ? '느리게' : '';
}
function replayCamera(dt) {
  const r = replay, c = rec.frames[r.i].balls.find(o => o.id === r.id).p, near = clamp(1 - Math.abs(r.t - rec.key) / 1.6, 0, 1), k = near * near * (3 - 2 * near), wide = innerWidth < innerHeight ? 1.45 : 1;
  const focus = c.clone().lerp(r.key, 0.35 + 0.6 * k), e = r.key.clone().addScaledVector(r.side, lerp(1.35, 0.52, k) * wide).addScaledVector(r.dir, lerp(0.5, 0.22, k)).setY(BED + lerp(0.85, 0.24, k) * wide);
  const s = snap ? 1 : 1 - Math.exp(-dt * 5); eye.lerp(e, s); at.lerp(focus, s); snap = false; camera.up.set(0, 1, 0);
  const fov = innerWidth < innerHeight ? 62 : 46; if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); } if (camera.view?.enabled) camera.clearViewOffset(); lifted = 0;
  camera.position.copy(eye); camera.lookAt(at);
}

// 하나를 맞힌 뒤 남은 빨간 공을 얼마나 아깝게 비껴갔는지
function closest(t) {
  if (!carom(g)) return;
  const [o1, o2] = objects(g), hits = shot.seq.filter(v => v === o1 || v === o2); if (!hits.length || both(hits)) return;
  const c = cueBall(g), o = g.balls.find(b => b.id === (hits[0] === o1 ? o2 : o1)), d = Math.hypot(c.x - o.x, c.y - o.y) - 2 * t.R; if (c.on && o.on && (near === null || d < near)) { near = d; if (rec) rec.close = rec.t; }
}
function settle() {
  const by = g.turn; tagShot();
  if (g.mode === 'online' && by !== net.seat) { phase = 'sync'; ui(); takePending(); return; }
  const before = g.mode === 'solo' ? '' : names[by] + ': ', r = judge(g, shot, legal);
  let note = '';
  if (r.type === 'foul') note = `${before}파울. ${r.foul}`;
  else if (r.type === 'pot') note = carom(g) ? (r.finish ? `${before}다 쳤습니다. 이제 쓰리쿠션` : g.run > 1 ? `${before}${g.run}${unit()} 연속 성공` : `${before}1${unit()} 성공`) : `${before}${r.potted.join('번, ')}번 넣음`;
  else if (r.near === 'cushion') note = g.game === 'three' ? `${before}쿠션이 ${r.rails}번이라 모자랍니다` : `${before}쿠션이 모자랍니다`;
  else if (r.near === 'red') note = `${before}첫 공은 빨간 공부터 맞혀야 합니다`;
  else if (r.near === 'none') note = `${before}아무 공도 못 맞혔습니다`;
  else if (r.near === 'one') note = near !== null && near < 0.03 ? `${before}${Math.max(1, Math.round(near * 1000))}mm 차이로 빗나갔습니다` : `${before}한 개만 맞았습니다`;
  if (r.type === 'pot' && carom(g) && r.rails >= (g.game === 'three' ? 5 : 4) && !r.finish) { note = `${before}쿠션 ${r.rails}번 돌아서 맞았습니다`; r.fluke = true; }
  if (r.assigned) note = `${names[0]}: ${g.groups[0] === 'solid' ? '1번부터 7번' : '9번부터 15번'}, ${names[1]}: ${g.groups[1] === 'solid' ? '1번부터 7번' : '9번부터 15번'}`;
  if (r.type === 'pot' && carom(g)) snd.play('bead');
  if (g.winner !== null) g.fee = feeNow();
  if (g.mode === 'online') { netN++; net.send({ st: { n: netN, g: packGame(g), note }, shot: null }); }
  react(r, by);
  nextTurn(note);
}
// 치고 난 뒤 사람들의 반응. 온라인에서는 각자 자기 몸짓만 정하고 상대 것은 받아서 보여 준다
function react(r, by) {
  const other = 1 - by, solo = g.mode === 'solo', auto = i => (g.mode === 'ai' && i === 1) || (g.mode === 'two' && i !== g.turn), act = (i, k, n) => { if (!people[i].sitting && (g.mode !== 'online' || i === net.seat)) people[i].do(k, n); };
  const line = (i, k, p) => { if (auto(i) && Math.random() < p) bubble(i, pickOne(SAY[k])); };
  mood(by, r.type === 'pot' || r.type === 'end' ? 'happy' : 'sad'); if (!solo) mood(other, r.type === 'foul' ? 'happy' : 'plain');
  if (r.type === 'pot' && g.run >= 3) { act(by, 'cheer', 1.5); line(by, 'streak', 0.6); }
  if (r.type === 'miss' && near !== null && near < 0.012) { act(by, 'despair', 2.2); line(by, 'close', 0.8); if (Math.random() < 0.4) bossSay('close'); return; }
  if (r.type === 'miss') { line(by, 'miss', 0.35); if (carom(g) && !shot.seq.some(v => v !== 'r')) bossSay('air'); }
  if (r.fluke) { line(by, 'sorry', 0.8); if (auto(other)) setTimeout(() => bubble(other, pickOne(SAY.fluke)), 1100); }
  else if (r.type === 'pot') line(other, 'nice', 0.3);
  if (r.type === 'foul') { act(by, 'despair', 1.8); if (!solo) { if (Math.random() < 0.6) act(other, 'cheer', 1.3); if (auto(other) && Math.random() < 0.6) bubble(other, pickOne(SAY.thanks.filter(v => g.game === 'sagu' || !v.includes('늘었'))));  } if (shot.out.length) bossSay('out'); }
}
function mood(i, m) { const p = people[i]; p.mood = m; clearTimeout(p.moodT); p.moodT = setTimeout(() => { p.mood = 'plain'; }, 4500); }
// 옆에서 놀린다
function tease(kind, ms) {
  const i = 1 - g.turn, id = token;
  setTimeout(() => { if (id !== token) return; if (g.mode === 'ai' || g.mode === 'two') { bubble(i, pickOne(SAY[kind])); mood(i, 'happy'); snd.play('laugh'); } else if (g.mode === 'online') { bubble(i, '푸하하'); snd.play('laugh'); } if (Math.random() < 0.5) setTimeout(() => bossSay('cloth'), 900); }, ms);
}
let bossAt = 0;
function bossSay(kind, sure) { const now = performance.now(); if (!sure && now < bossAt) return; bossAt = now + 9000; bubble(2, pickOne(SAY[kind])); boss.do('talk', 1.6); }

function nextTurn(note = '') {
  token++; walks.forEach((w, i) => { if (w && (i === g.turn || w.x > NOOK)) { w.done(false); walks[i] = null; } });
  people.forEach(p => { p.aim = null; });
  hall.setGame(g.game, g.balls); A.a = A.b = 0; A.lift = 0; sway = 0; aiGenAt = 0; aiShake = 1; genLeft = 2; $('genList').hidden = true; look.hand = false; phase = 'walk'; setPower(0);
  A.phi = g.winner === null ? nearestPhi() : A.phi;
  scoreboard(); save();
  if (g.winner !== null) return finish();
  if (g.mode === 'two' && people[g.turn].sitting) { const [x, y] = ringPoint(ringAt(-3, seatAt(g.turn).y)); walkTo(g.turn, x - 0.3, y, 0); }
  const who = g.mode === 'solo' ? '' : g.mode === 'two' ? `${names[g.turn]} 차례` : mine() || g.turn === seat() ? '내 차례' : `${names[g.turn]} 차례`;
  const ball = carom(g) && g.isBreak && g.mode !== 'solo' ? ` (${g.turn ? '노란' : '흰'} 공)` : '';
  const more = finishing(g) && mine() ? '쓰리쿠션을 치면 이깁니다' : g.inHand && mine() ? '흰 공을 끌어 옮길 수 있습니다' : '';
  say([note, who + ball, more].filter(Boolean).join('. ') || '맞힐 공을 누르면 자세를 잡습니다');
  if (g.mode === 'online' && !net.other) phase = 'wait';
  else if (!mine()) { phase = g.mode === 'ai' ? 'ai' : 'wait'; if (g.mode === 'ai') aiTurn(); }
  faceTable(true); ui();
}
function finish() {
  phase = 'over';
  const fee = g.fee || feeNow(), book = settleBet(fee);
  if (g.mode !== 'solo') { mood(g.winner, 'happy'); mood(1 - g.winner, 'sad'); for (const [i, k] of [[g.winner, 'cheer'], [1 - g.winner, 'despair']]) if (!people[i].sitting && !(g.mode === 'online' && i !== net.seat)) people[i].do(k, 3.4); }
  setTimeout(() => { if (phase === 'over') bossSay('pay', true); }, 500);
  const solo = g.mode === 'solo', won = g.winner === seat() && g.mode !== 'two';
  $('overT').textContent = solo ? '다 쳤습니다' : g.mode === 'two' || !won ? `${names[g.winner]} 승리` : '내가 이겼습니다';
  const avg = i => g.innings[i] ? ((g.handi[i] - Math.max(0, g.left[i])) / g.innings[i]).toFixed(3) : '0.000';
  const score = carom(g) ? ` ${g.innings[g.winner]}이닝, 최고 연속 ${g.best[g.winner]}${unit()}.${g.game === 'three' ? ` 에버리지 ${solo ? avg(0) : [0, 1].map(i => `${names[i]} ${avg(i)}`).join(', ')}.` : ''}` : '';
  const bet = g.bet || 'fee', lose = names[1 - g.winner];
  const pay = solo ? `요금 ${money(fee)}입니다.` : bet === 'none' ? `요금 ${money(fee)}은 반반 냅니다.` : `${g.mode === 'two' || won ? `${lose} 쪽이` : '내가'} ${[bet !== 'food' && `게임비 ${money(fee)}`, bet !== 'fee' && '짜장면 한 그릇'].filter(Boolean).join('과 ')}을 냅니다.${bet === 'food' ? ` 게임비 ${money(fee)}은 반반입니다.` : ''}`;
  $('overP').textContent = `${g.reason}.${score} ${pay}`; $('overBook').hidden = !book; if (book) $('overBook').textContent = `장부: ${book.key} ${bookLine(book.row)}`;
  if (book && book.row.sum <= -30000 && g.mode !== 'two') setTimeout(() => { if (phase === 'over') bossSay('debt', true); }, 2600);
  if (solo || won || g.mode === 'two') snd.play('clap');
  say(''); ui(); setTimeout(() => { if (phase === 'over' && !$('over').open) $('over').showModal(); }, 3000);
}

// ---------- 내기 ----------
const BET = { none: '요금은 반반', fee: '진 사람이 게임비', food: '진 사람이 짜장면', both: '진 사람이 게임비와 짜장면' }, BOWL = 7000, money = v => `${Math.abs(v).toLocaleString('ko-KR')}원`;
const readBook = () => { try { const b = JSON.parse(localStorage.getItem('hall-book')); return b && typeof b === 'object' && !Array.isArray(b) ? b : {}; } catch { return {}; } };
let settledAt = 0;
// 장부는 이 기기에만 남는다. 진짜 돈은 오가지 않는다
function settleBet(fee) {
  if (g.mode === 'solo') return null;
  const key = g.mode === 'ai' ? '컴퓨터' : g.mode === 'two' ? '1번 대 2번' : names[1 - net.seat], book = readBook(), old = Object.hasOwn(book, key) ? book[key] : {}, n = k => Number.isFinite(old[k]) ? old[k] : 0, bet = g.bet || 'fee';
  const stake = (bet === 'fee' || bet === 'both' ? Math.round(fee / 2) : 0) + (bet === 'food' || bet === 'both' ? BOWL : 0), win = g.winner === (g.mode === 'online' ? net.seat : 0), row = { w: n('w') + (win ? 1 : 0), l: n('l') + (win ? 0 : 1), sum: n('sum') + (win ? stake : -stake), bowl: n('bowl') + (bet === 'food' || bet === 'both' ? (win ? 1 : -1) : 0), at: Date.now() };
  if (settledAt === bill.start) return { key, row: old, stake, bet }; settledAt = bill.start;
  book[key] = row; const keep = Object.entries(book).sort((a, b) => (b[1]?.at || 0) - (a[1]?.at || 0)).slice(0, 20); store('hall-book', Object.fromEntries(keep));
  return { key, row, stake, bet };
}
const bookLine = r => `${r.w}승 ${r.l}패, ${r.sum > 0 ? `${money(r.sum)} 땄음` : r.sum < 0 ? `${money(r.sum)} 잃음` : '본전'}${r.bowl ? `, 짜장면 ${Math.abs(r.bowl)}그릇 ${r.bowl > 0 ? '얻어먹음' : '사 줌'}` : ''}`;
function drawBook() {
  const list = Object.entries(readBook()).filter(([, r]) => r && Number.isFinite(r.w) && Number.isFinite(r.l) && Number.isFinite(r.sum)); $('book').replaceChildren(); $('bookClear').hidden = !list.length; $('bookClear').textContent = '장부 지우기';
  if (!list.length) { $('book').textContent = '아직 내기한 판이 없습니다'; return; }
  for (const [k, r] of list) { const li = document.createElement('li'), b = document.createElement('b'); b.textContent = k; li.append(b, ' ' + bookLine(r)); $('book').append(li); }
}

// ---------- 꾸미기 ----------
let dressing = null;
// 온라인에서는 받은 차림을 상대에게 입힌다. 나와 똑같이 입고 왔으면 헷갈리지 않게 기본 옷을 준다
function wearLooks(other) {
  const me = seat(); if (g?.mode !== 'online') { looks.forEach((v, i) => hall.setLook(i, v)); return; }
  hall.setLook(me, looks[0]); if (other !== undefined) theirs = other;
  const v = theirs || DEFAULT[1]; hall.setLook(1 - me, v.join() === looks[0].join() ? DEFAULT[v.join() === DEFAULT[1].join() ? 0 : 1] : v);
}
let theirs = null;
function openWear() { readForm(); $('start').close(); dressing = { who: 0, back: false, turn: Math.PI, t: 0 }; $('wear').showModal(); drawWear(); }
function drawWear() {
  const v = looks[dressing.who], off = hides(v); hall.model(v);
  document.querySelectorAll('#wearWho button').forEach((b, i) => { b.setAttribute('aria-pressed', i === dressing.who); });
  $('parts').replaceChildren(...PARTS.map((p, i) => {
    const f = document.createElement('fieldset'), l = document.createElement('legend'), d = document.createElement('div'); l.textContent = p.name; d.className = 'pick'; f.hidden = !!off[p.key]; f.append(l, d);
    (p.list || p.colors).forEach((x, n) => {
      const la = document.createElement('label'), r = document.createElement('input'), s = document.createElement('span'); r.type = 'radio'; r.name = 'w-' + p.key; r.value = n; r.checked = v[i] === n;
      if (p.colors) { la.className = 'color'; s.style.background = x; r.setAttribute('aria-label', p.names[n]); la.title = p.names[n]; } else s.textContent = x;
      r.addEventListener('change', () => { v[i] = n; const h = hides(v); PARTS.forEach((q, k) => { $('parts').children[k].hidden = !!h[q.key]; }); if (['hair', 'hairColor'].includes(p.key)) dressing.t = 0; hall.model(v); saveLooks(); });
      la.append(r, s); d.append(la);
    }); return f;
  }));
}
function saveLooks() { prefs.looks = looks; store('hall-prefs', prefs); wearLooks(); net?.send({ look: looks[0] }); }
function closeWear() { dressing = null; hall.model(null); snap = true; saveLooks(); if (!live()) showStart(); }
function dressCamera(dt) {
  const W = innerWidth, H = innerHeight, d = dressing, p = hall.model(looks[d.who]), side = W > 760 || H <= 520, r = $('wear').getBoundingClientRect(); d.t += dt;
  const want = Math.PI + (d.back ? Math.PI : 0) + Math.sin(d.t * 0.7) * 0.55; d.turn += (want - d.turn) * Math.min(1, dt * 5); p.yaw = d.turn; p.lookAt = null;
  camera.up.set(0, 1, 0); eye.set(0.35, 1.6, -0.2); at.set(3.1, 0.93, -0.2); const fov = side ? 42 : 42 / Math.max(0.4, r.top / H); if (camera.fov !== Math.min(88, fov)) { camera.fov = Math.min(88, fov); camera.updateProjectionMatrix(); }
  camera.setViewOffset(W, H, side ? (W - r.left) / 2 : 0, side ? 0 : (H - r.top) / 2, W, H); lifted = 0; camera.position.copy(eye); camera.lookAt(at);
}

// ---------- 컴퓨터 ----------
async function aiTurn() {
  const id = token, gone = () => id !== token, man = people[1];
  await wait(500); while (replay) await wait(120); if (gone()) return;
  const eating = man.sitting; if (eating) bubble(1, pickOne(SAY.leaveFood)); else if (Math.random() < 0.6) { man.do('chalk', 1.7); snd.play('chalk'); }
  if (g.inHand && !g.isBreak) { Object.assign(cueBall(g), aiPlace(g)); hall.placeBalls(g.balls); }
  let last = performance.now();
  const p = await think(g, prefs.level, async () => { if (performance.now() - last > 9) { await wait(0); last = performance.now(); } return gone(); });
  if (gone()) return;
  const cue = cueBall(g), [x, y] = standAt(p.phi, cue);
  while (man.act?.kind === 'chalk') { await wait(80); if (gone()) return; }
  if (!await walkTo(1, x, y, p.phi) || gone()) return;
  man.act = null; chalk[1] = 1; aiShake = 1;
  const t0 = performance.now(), hold = 1700 + Math.random() * 1300, off = (Math.random() - 0.5) * 0.05;
  for (;;) {
    const t = performance.now() - t0; if (t > hold) break;
    const k = Math.min(1, t / (hold * 0.6)), wob = aiShake > 1 ? Math.sin(t / 70) * 0.006 * aiShake : 0;
    man.yaw = p.phi; man.aim = cuePose(cue, { ...p, phi: p.phi + off * (1 - k) ** 2 + wob }, 0.09 + Math.sin(t / 210) * 0.07);
    await wait(12); if (gone()) return;
  }
  while (replay) await wait(120); if (gone()) return;
  release(spoil(g, prefs.level, p, aiShake), 0.05 + p.V * 0.035);
}

// ---------- 겐세이 ----------
const GEN = ['말 걸기', '기침', '큐로 쿵쿵', '재채기', '전화 받기', '앞에서 쳐다보기'], ACT = ['talk', 'cough', 'knock', 'sneeze', 'phone', 'peek'], POWER = [1, 1, 1, 1.5, 1.2, 1.3];
function doGen(by, kind, line) {
  const p = people[by], c = cueBall(g);
  snd.play(['talk', 'cough', 'knock', 'sneeze', 'ring', 'talk'][kind]);
  if (kind === 5) { // 치는 방향 맞은편에 가서 눈을 크게 뜨고 본다
    const phi = g.mode === 'ai' && by === 0 ? people[1].yaw : g.mode === 'online' && by === net.seat ? people[1 - by].yaw : A.phi;
    if (g.mode !== 'online' || by === net.seat) { const [x, y] = standAt(phi + Math.PI + (Math.random() < 0.5 ? 0.12 : -0.12), c); walkTo(by, x, y, phi + Math.PI).then(ok => { if (ok && ['aim', 'ai', 'wait', 'walk'].includes(phase)) { p.do('peek', 4.5); bubble(by, pickOne(SAY.peek)); } }); if (walks[by]) walks[by].fast = true; }
    else bubble(by, pickOne(SAY.peek));
    return;
  }
  p.do(ACT[kind], [1.8, 1.1, 1, 1.5, 4.2][kind]);
  if (kind === 4) { const t = CALLS[line % CALLS.length]; bubble(by, t[0]); setTimeout(() => { if (p.act?.kind === 'phone') bubble(by, t[1]); }, 2000); }
  else if (kind === 3) { bubble(by, '에... 에...'); setTimeout(() => bubble(by, '에취!'), 680); }
  else bubble(by, kind === 1 ? '콜록콜록' : kind === 2 ? '(큐대로 바닥을 쿵쿵)' : TALK[line % TALK.length]);
}
function disturb(pow, ms = 0) { setTimeout(() => { sway = 2.4; swayPow = pow; }, ms); }
const lag = kind => [0, 0, 0, 680, 300, 900][kind];
function gensei(kind) {
  $('genList').hidden = true; if (genLeft <= 0) return;
  const line = Math.floor(Math.random() * 60), me = g.mode === 'two' ? 1 - g.turn : seat();
  if (kind === 5 && people[me].sitting) { say('먹던 것부터 내려놓고 오세요'); return; }
  if (g.mode === 'ai' && phase === 'ai') {
    genLeft--; doGen(0, kind, line); const id = token;
    setTimeout(() => {
      if (id !== token) return;
      if (Math.random() < 0.32) { bubble(1, pickOne(SAY.deaf)); mood(1, 'happy'); }
      else { aiShake += (1.3 + Math.random() * 1.5) * POWER[kind]; bubble(1, pickOne(SAY.angry)); mood(1, 'open'); }
      if (genLeft === 0 && Math.random() < 0.5) setTimeout(() => bossSay('quiet'), 1200);
    }, 700 + lag(kind));
  } else if (g.mode === 'two' && phase === 'aim') { genLeft--; doGen(me, kind, line); disturb(0.012 * POWER[kind], lag(kind)); }
  else if (g.mode === 'online' && phase === 'wait') { genLeft--; doGen(me, kind, line); net.send({ gen: { id: Date.now(), kind, line } }); }
  ui();
}

// ---------- 한마디 ----------
let chatAt = 0;
function chat(k) {
  $('chatList').hidden = true; const now = performance.now(); if (now < chatAt || !g) return; chatAt = now + 1200;
  bubble(seat(), CHAT[k]); snd.play('talk');
  if (g.mode === 'online') net.send({ chat: { id: Date.now(), line: k } });
  else { const id = token; setTimeout(() => { if (g?.mode === 'ai' && id === token) bubble(1, pickOne(ANSWER[k])); }, 1300); }
}

// ---------- 말풍선 ----------
const bubbles = [null, null, null, null], cast = [...people, boss, rider];
function bubble(i, text) {
  if (!cast[i].root.visible && i !== seat() && i !== 2) return; bubbles[i]?.el.remove();
  const el = document.createElement('div'); el.className = 'say'; el.textContent = text; el.style.transform = 'translate(-999px,0)'; document.body.append(el);
  bubbles[i] = { el, until: performance.now() + 2000 + text.length * 70 };
}
function placeBubbles(now) {
  bubbles.forEach((b, i) => {
    if (!b) return;
    if (now > b.until) { b.el.remove(); bubbles[i] = null; return; }
    const w = innerWidth, own = view === 'me' && i === seat();
    let s = own ? { x: w / 2, y: innerHeight * 0.5 } : hall.screen(cast[i].headPos.clone().add(new T.Vector3(0, 0.22, 0)));
    if (!own && (!s.seen || s.x < -60 || s.x > w + 60)) s = { x: s.seen === (s.x > w / 2) ? w : 0, y: innerHeight * 0.2 }; // 등 뒤나 옆에 있는 사람
    b.el.classList.toggle('boss', i === 2);
    b.el.style.transform = `translate(${clamp(s.x - b.el.offsetWidth / 2, 8, w - b.el.offsetWidth - 8)}px,${clamp(s.y - b.el.offsetHeight - 8, 110, innerHeight - 260)}px)`;
  });
}

// ---------- 점수판 ----------
function rowsOf() {
  const now = i => g.winner === null && g.turn === i && g.mode !== 'solo';
  if (carom(g)) {
    const row = i => ({ name: names[i], color: i ? '#f2b90f' : '#fbf8ee', left: g.left[i], text: g.left[i] > 0 ? `${g.left[i]}${unit()}` : g.game === 'three' ? '끝' : '쓰리쿠션', now: now(i) });
    return g.mode === 'solo' ? [row(0), { name: '연습', color: '#e9d9b4', left: 0, text: `${g.shots}번 침` }] : [row(0), row(1)];
  }
  const left = g.balls.filter(b => b.on && b.id).map(b => b.id);
  if (g.mode === 'solo') return [{ name: names[0], color: '#fbf8ee', left: left.length, text: `${left.length}개` }, { name: '연습', color: '#e9d9b4', left: 0, text: `${g.shots}번 침` }];
  return [0, 1].map(i => { const k = g.groups[i], n = k ? left.filter(id => groupOf(id) === k).length : 7; return { name: names[i], color: k === 'solid' ? '#1746a8' : k === 'stripe' ? '#cf2a22' : '#e9d9b4', left: n + 1, text: !k ? '미정' : n ? `${k === 'solid' ? '1-7' : '9-15'}번 ${n}개` : '8번', now: now(i) }; });
}
let rows = [];
function scoreboard() { rows = rowsOf(); hall.board.set(rows); drawScore(); }
function drawScore() {
  const cv = $('score'), w = 1120, h = 148, c = cv.getContext('2d'); if (cv.width !== w) { cv.width = w; cv.height = h; }
  c.fillStyle = '#e9d9b4'; c.fillRect(0, 0, w, h); c.textBaseline = 'middle';
  rows.forEach((r, i) => {
    const y = 37 + i * 74, x0 = 236, x1 = 926, half = 2.35 / 2;
    if (r.now) { c.fillStyle = '#f7c79a'; c.fillRect(0, i * 74, w, 74); }
    c.fillStyle = r.color; c.strokeStyle = '#5a3a1c'; c.lineWidth = 2.5; c.beginPath(); c.arc(28, y, 13, 0, 7); c.fill(); c.stroke();
    c.fillStyle = '#2b170b'; c.font = '700 32px "Gothic A1","Malgun Gothic",sans-serif'; c.textAlign = 'left'; c.fillText(r.name, 52, y + 2, 176); c.textAlign = 'right'; c.fillText(r.text, w - 16, y + 2, 172);
    c.strokeStyle = '#8b8b88'; c.lineWidth = 4; c.beginPath(); c.moveTo(x0, y); c.lineTo(x1, y); c.stroke();
    hall.board.rows[i].x.forEach((bx, k) => { c.fillStyle = k % 10 < 5 ? '#fffdf4' : '#f0701c'; c.strokeStyle = '#6b4a2a'; c.lineWidth = 1.5; c.beginPath(); c.roundRect(lerp(x0, x1, (bx + half) / (2 * half)) - 5, y - 15, 10, 30, 4); c.fill(); c.stroke(); });
  });
  if (rows.length) cv.setAttribute('aria-label', '점수판. ' + rows.map(r => `${r.name} ${r.text}`).join(', '));
}

// ---------- 화면 상태 ----------
const gen0 = () => (g.mode === 'ai' && phase === 'ai') || (g.mode === 'two' && phase === 'aim') || (g.mode === 'online' && phase === 'wait' && !!net?.other && g.winner === null);
function ui() {
  if (!g) return;
  const act = canAct(), aim = phase === 'aim';
  if (!gen0()) $('genList').hidden = true; $('stance').hidden = !act || aim || phase === 'goto'; $('stand').hidden = !(act && aim); $('stroke').hidden = !(act && (aim || phase === 'goto'));
  $('chalk').hidden = !act || chalk[g.turn] > 0.95; $('undo').hidden = g.mode !== 'solo' || !history.length || !(act || phase === 'over');
  $('chat').hidden = !(g.mode === 'ai' || (g.mode === 'online' && !!net?.other)); if ($('chat').hidden) $('chatList').hidden = true;
  const gen = gen0();
  $('gen').hidden = !gen; $('gen').disabled = genLeft <= 0; $('gen').textContent = g.mode === 'two' ? `${names[1 - g.turn]} 겐세이` : '겐세이 넣기';
  const me = people[seat()], dish = foods[seat()], free = ['walk', 'ai', 'wait', 'roll', 'sync'].includes(phase) && g.winner === null;
  $('eat').hidden = !free || !(dish?.ready || me.sitting); $('eat').disabled = me.bite > 0 || !!walks[seat()]; $('eat').textContent = !me.sitting ? `${MENU[dish?.kind || 'jajang'].name} 먹으러 가기` : dish ? '한 입 먹기' : '소파에서 일어나기';
  $('rise').hidden = !free || !me.sitting || !dish;
  $('cam').textContent = view === 'me' ? '위에서 보기' : '내 눈으로 보기';
  $('stick').hidden = !(coarse && view === 'me' && ['walk', 'ai', 'wait', 'roll', 'sync'].includes(phase));
  $('replay').hidden = !rec?.done || !!replay || !['walk', 'aim', 'ai', 'wait', 'over'].includes(phase); $('replay').textContent = rec?.star ? `${rec.text} 다시 보기` : '다시 보기'; $('replay').classList.toggle('star', !!rec?.star);
  if (!A.power) setPower(0);
  drawTip(); drawLift();
}
function fit(cv) { const w = cv.clientWidth, h = cv.clientHeight, k = Math.min(2, devicePixelRatio || 1); if (cv.width !== Math.round(w * k)) { cv.width = Math.round(w * k); cv.height = Math.round(h * k); } const c = cv.getContext('2d'); c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, w, h); return [c, w, h]; }
function drawTip() {
  if (!g || $('stroke').hidden) return;
  const [c, w] = fit($('tip')), r = w / 2 - 1, yel = carom(g) && g.turn === 1, s = c.createRadialGradient(w * 0.38, w * 0.32, 2, w / 2, w / 2, r);
  s.addColorStop(0, yel ? '#ffe08a' : '#fffef8'); s.addColorStop(1, yel ? '#d99a08' : '#cbbca2'); c.fillStyle = s; c.beginPath(); c.arc(w / 2, w / 2, r, 0, 7); c.fill();
  c.strokeStyle = '#4a3524'; c.lineWidth = 1.4; c.setLineDash([4, 3]); c.beginPath(); c.arc(w / 2, w / 2, limitNow() * r, 0, 7); c.stroke(); c.setLineDash([]);
  c.globalAlpha = 0.4; c.beginPath(); c.moveTo(w / 2 - 6, w / 2); c.lineTo(w / 2 + 6, w / 2); c.moveTo(w / 2, w / 2 - 6); c.lineTo(w / 2, w / 2 + 6); c.stroke(); c.globalAlpha = 1;
  c.fillStyle = '#c8241c'; c.beginPath(); c.arc(w / 2 + A.a * r, w / 2 - A.b * r, 6, 0, 7); c.fill();
}
function drawLift() {
  if (!g || $('stroke').hidden) return;
  const [c, w, h] = fit($('lift')), th = curTheta(), x = 22, y = h - 17, r = 9, L = w - 30;
  c.fillStyle = '#17764a'; c.fillRect(4, h - 8, w - 8, 4);
  c.strokeStyle = '#dcb173'; c.lineWidth = 5; c.lineCap = 'round'; c.beginPath(); c.moveTo(x + Math.cos(th) * (r + 3), y - Math.sin(th) * (r + 3)); c.lineTo(x + Math.cos(th) * L, y - Math.sin(th) * Math.min(L, h - 24)); c.stroke();
  c.fillStyle = carom(g) && g.turn === 1 ? '#f2b90f' : '#fbf8ee'; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
  c.fillStyle = '#fbf0df'; c.font = '700 14px "Gothic A1","Malgun Gothic",sans-serif'; c.textAlign = 'left'; c.fillText(`${Math.round(th * 57.3)}도`, 4, 14);
  $('lift').setAttribute('aria-valuenow', Math.round(th * 57.3));
}

// 조준선은 실제 물리로 미리 굴려 본 길이다. 그래서 맛세이면 휘어 보인다
let guideKey = '';
function drawGuide() {
  const show = !replay && phase === 'aim' && mine() && prefs.guide !== 'none';
  const key = show ? [A.phi.toFixed(4), swayPhi().toFixed(4), curTheta().toFixed(3), A.a.toFixed(3), A.b.toFixed(3), A.power.toFixed(2), prefs.guide, cueBall(g).x, cueBall(g).y].join() : 'off';
  if (key === guideKey) return; guideKey = key;
  if (!show) { [0, 1, 2].forEach(i => hall.ribbon(i, [])); hall.ghost(null); return; }
  const t = table(g), id = cueId(g), list = g.balls.filter(b => b.on).map(b => ({ ...b })), c = list.find(b => b.id === id), p = curPlan();
  if (!A.power) p.V = 2; p.miss = false;
  const short = prefs.guide === 'short', path = [[c.x, c.y]], after = [], obj = []; let rails = 0, touched = null, dist = 0;
  strike(t, c, p);
  for (let i = 0; i < 2400; i++) {
    const x = c.x, y = c.y;
    const go = step(t, list, 1 / 400, (k, v, a, b) => { if (k === 'rail' && a.id === id) rails++; if (k === 'ball' && !touched && (a.id === id || b.id === id)) touched = { b: a.id === id ? b : a, i, at: [c.x, c.y] }; });
    dist += Math.hypot(c.x - x, c.y - y);
    if (!c.on) break;
    if (!touched) { if (i % 4 === 0) path.push([c.x, c.y]); if (rails > 1 || (short && dist > 0.4)) break; }
    else { if (obj.length === 0) path.push(touched.at); obj.push([touched.b.x, touched.b.y]); after.push([c.x, c.y]); if (i - touched.i > 70) break; }
    if (!go) break;
  }
  hall.ribbon(0, path); hall.ribbon(1, short ? [] : obj); hall.ribbon(2, short ? [] : after); hall.ghost(touched && !short ? touched.at : null, t.R);
  const legalHit = !touched || targets(g).includes(touched.b.id) || (g.game === 'pool' && g.isBreak);
  hall.color(0, legalHit ? '#ffffff' : '#ff9d8a');
}

// ---------- 카메라 ----------
const eye = new T.Vector3(0, 1.7, 3), at = new T.Vector3(0, 0.8, 0); let snap = true, lifted = 0, lowH = 200;
function moveCamera(dt) {
  if (dressing) return dressCamera(dt);
  if (replay) return replayCamera(dt);
  const W = innerWidth, H = innerHeight, tall = W < H; let e, l;
  camera.up.set(0, 1, 0);
  let fov = tall ? 74 : 56;
  if (view === 'top' && g) {
    fov = 40; const v = Math.tan(fov * Math.PI / 360), a = W / H, w = tall ? 1.8 : 3.02, h = tall ? 3.02 : 1.8, up = $('top').offsetHeight, free = Math.max(H * 0.4, H - up - lowH - 12), d = Math.max(w / 2 / (v * a), h / 2 / v / (free / H));
    const shift = -(up + 6 + free / 2 - H / 2) / H * 2 * d * v; // 위아래 단추 사이 빈자리에 당구대를 맞춘다
    camera.up.set(tall ? 1 : 0, 0, tall ? 0 : -1); e = new T.Vector3(tall ? -shift : 0, BED + d, tall ? 0 : shift); l = e.clone().setY(0);
    eye.copy(e); at.copy(l);
  } else if (g) {
    const me = people[seat()];
    if ((phase === 'aim' || phase === 'stroke') && g.turn === seat() && me.aim) {
      const c = phase === 'aim' ? cueBall(g) : hit?.at || cueBall(g), th = curTheta(), k = clamp(A.head + th * 0.75, 0, 1.25), phi = A.phi, bx = Math.cos(phi), by = Math.sin(phi), back = 0.62 + 0.45 * k, side = 0.02 - th * 0.3;
      e = pos(c.x - bx * back - by * side, c.y - by * back + bx * side, 0.2 + 0.78 * k); l = pos(c.x + bx * (0.3 - 0.2 * Math.min(1, th)), c.y + by * (0.3 - 0.2 * Math.min(1, th)), 0.03);
    } else {
      if (!look.hand && (phase === 'roll' || phase === 'ai' || phase === 'wait' || phase === 'sync' || phase === 'goto' || look.goal || me.sitting)) {
        if (me.sitting) { const b = seatAt(seat()).bowl, h = me.headPos; look.goal = { yaw: 0, pitch: me.bowl ? -Math.atan2(h.y + 0.03 - b.y, b.x - h.x - 0.07) - 0.1 : -0.25 }; }
        else if (phase !== 'walk') { const b = phase === 'roll' ? cueBall(g) : { x: 0, y: 0 }; const kx = b.x * 0.6, ky = b.y * 0.6; look.goal = { yaw: Math.atan2(ky - me.y, kx - me.x), pitch: -Math.atan2(1.62 - BED, Math.max(0.9, Math.hypot(kx - me.x, ky - me.y))) }; }
        const s = 1 - Math.exp(-dt * 4.5); look.yaw += turnTo(look.yaw, look.goal.yaw) * s; look.pitch += (look.goal.pitch - look.pitch) * s;
      }
      const h = me.headPos, c = Math.cos(look.pitch); // 눈은 머리에 붙어 있다
      e = new T.Vector3(h.x + Math.cos(look.yaw) * 0.07, h.y + 0.03, h.z - Math.sin(look.yaw) * 0.07);
      l = e.clone().add(new T.Vector3(Math.cos(look.yaw) * c, Math.sin(look.pitch), -Math.sin(look.yaw) * c));
      if (!walks[seat()] && !me.sitting && !me.aim && phase !== 'goto') me.yaw = look.yaw;
    }
    const s = snap ? 1 : 1 - Math.exp(-dt * (phase === 'aim' && people[seat()].lean > 0.95 ? 16 : 6.5)); eye.lerp(e, s); at.lerp(l, s);
  } else { const a = performance.now() / 16000; eye.set(Math.cos(a) * 2.7, 1.55, Math.sin(a) * 1.9 + 0.15); at.set(0, 0.85, 0); }
  snap = false;
  if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
  // 아래 조작판에 수구가 가리지 않게 화면을 조금 올린다
  const raise = view === 'me' && g && !$('stroke').hidden ? $('low').offsetHeight * 0.38 : 0; lifted += (raise - lifted) * (1 - Math.exp(-dt * 8));
  if (lifted > 1) camera.setViewOffset(W, H, 0, lifted, W, H); else if (camera.view?.enabled) camera.clearViewOffset();
  camera.position.copy(eye);
  if (sway > 0 && view === 'me') camera.position.add(new T.Vector3(Math.sin(performance.now() / 60), Math.sin(performance.now() / 47), 0).multiplyScalar(0.006 * Math.min(1, sway)));
  camera.lookAt(at);
}

// ---------- 몸이 공을 가리지 않게 ----------
const segGap = (p, a, b) => { const d = b.clone().sub(a), k = clamp(p.clone().sub(a).dot(d) / Math.max(1e-6, d.lengthSq()), 0, 1); return p.distanceTo(a.clone().addScaledVector(d, k)); };
function blocks(bones, list) {
  const c = camera.position, q = new T.Vector3();
  return list.some(b => { const far = c.distanceTo(b); for (let t = 0.1; t < far - 0.12; t += 0.12) { q.copy(b).sub(c).multiplyScalar(t / far).add(c); if (bones.some(o => segGap(q, o[0], o[1]) < o[2])) return true; } return false; });
}
let seeAt = 0; const seeWant = new Map();
function seeThrough(dt) {
  const now = performance.now(), s = seat();
  if (now > seeAt) { // 매 장면 다 재지 않고 1초에 열 번쯤만 잰다
    seeAt = now + 90; const list = replay ? [at] : g.balls.filter(b => b.on).map(b => pos(b.x, b.y, b.z));
    [...cast, replay?.man].forEach((p, i) => {
      if (!p) return; if (!p.root.visible) { p.near = false; seeWant.set(p, 1); return; }
      const own = !replay && i === s && view === 'me', near = !own && view === 'me' && Math.hypot(p.x - camera.position.x, -p.y - camera.position.z) < 0.75;
      const hides = p.sitting && own ? false : blocks(p.bones(own ? 'arms' : view === 'top'), list);
      p.near = near; seeWant.set(p, near ? 0.12 : hides ? (own ? 0.3 : 0.2) : 1);
    });
  }
  [...cast, replay?.man].forEach(p => p?.fade(seeWant.get(p) ?? 1, dt));
}

// ---------- 매 장면 ----------
const keys = new Set(), stick = { x: 0, y: 0 }; let seenChat = null, rawDt = 0, before = performance.now(), poseAt = 0, charge = false, slowSum = 0, slowN = 0;
function frame(now) {
  requestAnimationFrame(frame);
  rawDt = clamp((now - before) / 1000, 0, 0.6); const dt = Math.min(rawDt, 0.1); before = now;
  // 느린 기기에서는 화질을 낮춘다
  if (g && dt < 0.1) { slowSum += dt; if (++slowN === 90) { if (slowSum / 90 > 0.03) hall.lower(); slowSum = slowN = 0; } }
  if (g) {
    const s = seat(), me = people[s]; sway = Math.max(0, sway - dt);
    // 걷기
    if (!walks[s] && ['walk', 'ai', 'wait', 'roll', 'sync'].includes(phase) && !hit) {
      const go = keys.has('KeyW') || keys.has('KeyS') || keys.has('KeyA') || keys.has('KeyD') || Math.hypot(stick.x, stick.y) > 0.3; if (go && me.sitting) leaveSeat();
      const f = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0) - stick.y, r = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0) + stick.x, n = Math.hypot(f, r);
      if (n > 0.1 && view === 'me' && !me.sitting && !walks[s]) {
        const v = 2.1 * dt / Math.max(1, n), c = Math.cos(look.yaw), d = Math.sin(look.yaw), [x, y] = pushOut(me.x + (c * f + d * r) * v, me.y + (d * f - c * r) * v);
        look.goal = null; look.hand = true; me.yaw = look.yaw; moveBody(me, x, y, dt);
      } else moveBody(me, me.x, me.y, dt);
    }
    runWalks(dt);
    if (phase === 'aim' && mine()) {
      const slow = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 0.25 : 1;
      A.phi += dt * slow * (((keys.has('KeyA') ? 1 : 0) - (keys.has('KeyD') ? 1 : 0)) * 0.7 + ((keys.has('ArrowLeft') ? 1 : 0) - (keys.has('ArrowRight') ? 1 : 0)) * 0.07);
      const lift = (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0); if (lift) { A.lift = clamp(curTheta() + lift * dt * 0.7, 0, 1.45); drawLift(); }
      if (charge) setPower(A.power + dt * 0.62);
      const [x, y] = standAt(A.phi, cueBall(g)), k = Math.min(1, dt * 8); moveBody(me, lerp(me.x, x, k), lerp(me.y, y, k), dt); me.yaw = A.phi;
      me.aim = cuePose(cueBall(g), curPlan(), A.pull);
      if (aiGenAt && now > aiGenAt) { aiGenAt = 0; if (!people[1].sitting && !walks[1]) { const k = pickOne([0, 0, 1, 2, 3, 4, 5]); doGen(1, k, Math.floor(Math.random() * 60)); disturb(0.009 * POWER[k], lag(k)); } }
    }
    if (hit) { hit.t += dt; const k = Math.min(1, hit.t / 0.09); hit.man.aim = cuePose(hit.at, hit.p, -Math.min(0.13, 0.03 + hit.p.V * 0.02) * Math.sin(k * Math.PI / 2) * (hit.p.theta > 0.5 ? 0.15 : 1)); if (hit.t > 0.55) { hit.man.aim = null; hit = null; faceTable(true); } }
    if (phase === 'roll') roll(dt); else hall.placeBalls(g.balls);
    record3d(dt); if (replay) runReplay(dt);
    people.forEach((p, i) => { p.lookAt = p.aim ? pos(cueBall(g).x + Math.cos(p.yaw), cueBall(g).y + Math.sin(p.yaw), 0.02) : i !== s && !walks[i] ? (p.act?.kind === 'peek' ? camera.position : pos(cueBall(g).x, cueBall(g).y, 0.03)) : i === s && view === 'me' && !walks[i] ? at : null; });
    boss.lookAt = phase === 'roll' ? pos(cueBall(g).x, cueBall(g).y, 0.03) : rider.root.visible ? rider.headPos : people[g.turn].headPos; eatTick(dt, now);
    smokeTick(dt, now); runRider(dt); drawGuide(); if (net && now - poseAt > 70) { poseAt = now; sendPose(); }
    hall.mark(canAct() && phase !== 'aim' ? cueBall(g) : null, table(g).R);
  }
  moveCamera(dt);
  if (g) { const s = seat(); people.forEach((p, i) => p.show(replay || g.mode === 'solo' && i === 1 ? 'none' : g.mode === 'online' && i !== s && !net.other ? 'none' : view === 'me' && i === s ? (p.aim ? (p.lean > 0.6 ? 'arms' : 'none') : p.sitting ? 'arms' : !walks[i] && p.move < 0.3 && p.lean < 0.1 && Math.abs(turnTo(look.yaw, p.yaw)) < 0.5 && (p.act?.kind === 'chalk' || (p.smoke && !p.act)) ? 'stand' : 'none') : 'full')); }
  if (g) seeThrough(dt);
  if (hall.board.live) drawScore();
  hall.update(dt); placeBubbles(now); hall.render();
}

// ---------- 짜장면 ----------
const foods = [null, null]; let riding = false, ride = null;
const noodleColor = { jajang: '#3a190c', jjamppong: '#d9a05a', rice: '#e0b050' };
function clearTable() { foods.fill(null); hall.clearFood(0); hall.clearFood(1); riding = false; ride?.end(); ride = null; rider.root.visible = false; hall.door(0); }
function order(kind) {
  if (foods[seat()] || riding) return;
  $('hallBox').close(); const mineOnly = g.mode === 'solo' || g.mode === 'online', who = mineOnly ? [seat()] : [0, 1], n = who.length;
  bill.food += MENU[kind].price * n; riding = true;
  say(`${MENU[kind].name}${n > 1 ? ' 두 그릇' : ''} 시켰습니다. 금방 옵니다`); if (g.mode === 'ai') bubble(1, pickOne(['제 것도 시켰죠?', '곱빼기로 해 주세요', '진 사람이 내는 거 맞죠?'])); else if (Math.random() < 0.5) bossSay('food');
  deliver(kind, who);
}
// 배달원이 철가방을 들고 문으로 들어와 탁자에 놓고 간다
function riderTo(x, y) { return new Promise(done => { ride = { x, y, end: () => done(false), done }; }); }
function runRider(dt) {
  if (!ride) return; const p = rider, w = ride, dx = w.x - p.x, dy = w.y - p.y, d = Math.hypot(dx, dy), v = 2.6 * dt;
  if (d <= v) { moveBody(p, w.x, w.y, dt); p.move = 0; ride = null; w.done(true); return; }
  p.yaw += turnTo(p.yaw, Math.atan2(dy, dx)) * Math.min(1, dt * 9); moveBody(p, p.x + dx / d * v, p.y + dy / d * v, dt);
}
async function door(from, to) { snd.play('door'); for (let i = 1; i <= 12; i++) { hall.door(lerp(from, to, i / 12)); await wait(22); } }
async function deliver(kind, who) {
  const now = g.balls, same = () => riding && g?.balls.length === now.length, p = rider;
  await wait(9000); if (!same()) return;
  p.x = -3; p.y = -6.7; p.yaw = Math.PI / 2; p.lookAt = null; snd.play('bell'); await door(0, 1); p.root.visible = true; bubble(3, pickOne(SAY.arrive));
  for (const [x, y] of [[-3, -5.4], [-2.75, -1.2], [-2.7, 0.3]]) if (!await riderTo(x, y)) return;
  p.yaw = Math.PI; p.do('bow', 1.3); await wait(550); if (!same()) return;
  who.forEach(i => { foods[i] = { kind, left: 5, bites: 0, ready: true, at: performance.now(), swell: 1, next: performance.now() + 2500 }; hall.serve(i, kind); }); snd.play('bead');
  say(`${MENU[kind].name} 왔습니다. 소파에 앉아서 드세요`); ui();
  await wait(850); if (!same()) return; bubble(3, pickOne(SAY.rider)); p.lookAt = pos(0, 0, 0.1);
  for (const [x, y] of [[-2.75, -1.2], [-3, -5.4], [-3, -6.7]]) if (!await riderTo(x, y)) return;
  p.root.visible = false; await door(1, 0); riding = false;
}
async function goSeat(i) {
  const s = seatAt(i), p = people[i]; if (p.sitting || walks[i]) return;
  p.act = null; const go = walkTo(i, -3.72, s.y, 0); ui(); if (!await go) return;
  Object.assign(p, { x: s.x, y: s.y, yaw: 0, sitting: true, move: 0 }); hold2(i); if (i === seat()) { view = 'me'; hall.roof(true); look.hand = false; look.goal = null; say(''); } ui();
}
function hold2(i) { const f = foods[i], p = people[i]; p.bowl = f && f.left > 0 ? seatAt(i).bowl : null; hall.sticks(i, !p.bowl); if (f) p.setNoodle(noodleColor[f.kind], f.kind === 'rice'); }
function leaveSeat() { const i = seat(), p = people[i]; if (!p.sitting) return; walkTo(i, -2.55, seatAt(i).y > 0.3 ? 1.12 : -0.52, 0).then(() => { faceTable(!!g); ui(); }); ui(); }
function eatButton() {
  const i = seat(), f = foods[i]; if (!people[i].sitting) { if (phase === 'aim') return; goSeat(i); return; }
  if (!f) { leaveSeat(); return; } takeBite(i);
}
function takeBite(i) {
  const f = foods[i], p = people[i]; if (!f || !p.sitting || p.bite > 0 || f.left <= 0) return;
  p.bite = 1; f.bites++; ui(); setTimeout(() => { if (foods[i] !== f || !p.sitting) return; snd.play('slurp'); }, 900);
  setTimeout(() => {
    if (foods[i] !== f) return; f.left--; hall.eat(i, f.left / 5, f.swell); if (f.kind !== 'rice' && f.bites >= 2) sauceOn(i, f.kind);
    if (f.left <= 0) { p.bowl = null; setTimeout(() => { if (foods[i] !== f) return; hall.clearFood(i); foods[i] = null; snd.play('burp'); bubble(i, pickOne(SAY.full)); ui(); }, 900); }
    ui();
  }, 1500);
}
function sauceOn(i, kind) {
  const p = people[i]; if (kind !== 'jajang' || p.sauce.visible) return; p.sauce.visible = true;
  setTimeout(() => { if (g && p.sauce.visible && g.mode !== 'solo' && g.mode !== 'online' && (g.mode === 'two' || i === 0)) bubble(1 - i, pickOne(SAY.sauce)); else if (p.sauce.visible && i === 0) bossSay('food'); }, 2600);
  setTimeout(() => { p.sauce.visible = false; }, 70000);
}
let chewing = false;
function eatTick(dt, now) {
  const c = people[seat()].bite > 0; if (c !== chewing) { chewing = c; ui(); }
  foods.forEach((f, i) => {
    if (!f) return; const p = people[i];
    // 놔두면 면이 불어난다
    if (f.kind !== 'rice' && !f.swollen && now - f.at > 100000 && f.left > 0) { f.swollen = true; f.swell = 1.35; f.left += 2; hall.eat(i, Math.min(1.2, f.left / 5), f.swell); if (i === seat() || g.mode === 'ai') say('면이 불어서 두 입 늘었습니다'); }
    const auto = (g.mode === 'ai' && i === 1) || (g.mode === 'two' && i !== g.turn); if (!auto || g.turn === i || now < f.next || g.winner !== null) return;
    f.next = now + 3800 + Math.random() * 2600; if (p.act || p.aim) return; if (!p.sitting) goSeat(i); else takeBite(i);
  });
  if (g.mode === 'ai' && people[1].sitting && !foods[1] && !walks[1]) { const [x, y] = ringPoint(ringAt(-3, 0.9)); walkTo(1, x - 0.2, y, 0); }
}
// 온라인 상대의 밥상
function netFood(o, q) {
  const p = people[o], f = foods[o];
  if (!q.dish) { if (f) { hall.clearFood(o); foods[o] = null; p.bowl = null; } }
  else if (!f) { bill.food += MENU[q.dish.kind].price; foods[o] = { kind: q.dish.kind, left: q.dish.left, bites: q.dish.bites, ready: true, swell: 1, at: 1e15 }; hall.serve(o, q.dish.kind); hall.eat(o, q.dish.left / 5); if (p.sitting) hold2(o); }
  else if (q.dish.bites > f.bites) { f.bites = q.dish.bites; p.bite = 1; setTimeout(() => { if (foods[o] === f) { hall.eat(o, f.left / 5); sauceOn(o, f.kind); snd.play('slurp'); } }, 1100); f.left = Math.max(0, q.dish.left - 1); }
  else f.left = q.dish.left;
  if (q.sit !== p.sitting) { p.sitting = q.sit; if (q.sit) { const s = seatAt(o); Object.assign(p, { x: s.x, y: s.y, yaw: 0, move: 0 }); hold2(o); } else { p.bowl = null; hall.sticks(o, true); } }
}

// ---------- 담배 ----------
let smokeT = 0; const puffAt = [0, 0], drew = [false, false];
function toggleSmoke() {
  const p = people[seat()]; p.smoke = !p.smoke; p.drag = 0; if (p.smoke) { smokeT = 75; snd.play('lighter'); if (Math.random() < 0.6) setTimeout(() => bossSay('smoke'), 1500); }
  $('hallBox').close();
}
function smokeTick(dt, now) {
  const s = seat(); if (people[s].smoke && (smokeT -= dt) < 0) { people[s].smoke = false; say('담배를 다 피웠습니다'); }
  people.forEach((p, i) => {
    if (!p.smoke) return;
    const own = i === s && view === 'me', o = p.aim ? (now % 6000 < 700 ? { at: p.headPos.clone().add(new T.Vector3(Math.cos(p.yaw) * 0.13, -0.05, -Math.sin(p.yaw) * 0.13)), dir: new T.Vector3(Math.cos(p.yaw) * 0.4, 0.25, -Math.sin(p.yaw) * 0.4) } : null) : p.puffAt;
    if (o && !drew[i]) snd.play('puff'); drew[i] = !!o;
    if (o && now > puffAt[i] && !(own && p.aim)) { puffAt[i] = now + 80; hall.puff(o.at.clone().addScaledVector(o.dir, own ? 0.3 : 0.05), o.dir, 1); }
    else if (now > puffAt[i] && p.cig.visible) { puffAt[i] = now + 420; hall.puff(p.ember.getWorldPosition(new T.Vector3()), new T.Vector3(0, 0.25, 0), 1, 0.008); }
  });
}
const feeNow = () => Math.max(1, Math.ceil((Date.now() - bill.start) / 600000)) * 2000 + bill.food;
function fee() { const m = Math.floor((Date.now() - bill.start) / 60000); $('fee').textContent = `${m}분 쳤습니다. 지금까지 요금 ${(Math.max(1, Math.ceil(m / 10)) * 2000 + bill.food).toLocaleString('ko-KR')}원.`; }

// ---------- 온라인 ----------
let actN = 0, actWas = null;
function myAct(p) { if (p.act && p.act !== actWas && ['chalk', 'cheer', 'despair', 'peek', 'wave'].includes(p.act.kind)) { actWas = p.act; actN++; actWas.id = actN; } return actWas ? { id: actWas.id, kind: actWas.kind } : 0; }
function sendPose() {
  if (!g || !net.room) return;
  const p = people[net.seat], c = cueBall(g), aim = phase === 'aim' && mine(), th = aim ? curTheta() : 0, r = v => Math.round(v * 1e4) / 1e4;
  const q = { x: r(p.x), y: r(p.y), yaw: r(p.yaw), aim, phi: r(aim ? A.phi + swayPhi() : 0), theta: r(th), a: r(A.a), b: r(A.b), pull: r(A.pull), smoke: p.smoke, sit: p.sitting, dish: foods[net.seat]?.ready ? { kind: foods[net.seat].kind, left: foods[net.seat].left, bites: foods[net.seat].bites } : 0, act: myAct(p), cx: r(mine() ? c.x : 0), cy: r(mine() ? c.y : 0) }, k = JSON.stringify(q);
  if (k !== sendPose.last) { sendPose.last = k; net.send({ pose: q }); }
}
function takePending() {
  if (!pendingState || (phase !== 'sync' && phase !== 'wait' && phase !== 'over' && phase !== 'idle' && phase !== 'walk')) return;
  const s = pendingState; pendingState = null; if (s.n <= netN || !s.g) return;
  const fresh = !g || (g.winner !== null && s.g.winner === null); if (g && carom(s.g) && g.left && s.g.left[s.g.turn] < g.left[s.g.turn]) snd.play('bead');
  netN = s.n; g = s.g; if (fresh) { bill = { start: Date.now(), food: 0 }; begin(); } else react({ type: /파울/.test(s.note) ? 'foul' : /성공|넣음|돌아서|이제/.test(s.note) ? 'pot' : 'miss' }, 1 - net.seat);
  nextTurn(s.note);
}
const netOn = {
  join(who) {
    names[net.seat] = prefs.nick || '나'; names[1 - net.seat] = who.nick; $('lobby').close(); $('start').close(); $('netMsg').textContent = '';
    theirs = who.look; if (g?.mode === 'online') wearLooks(who.look);
    if (net.host && (!g || g.mode !== 'online')) startOnline(who);
    else if (g && g.mode === 'online') { scoreboard(); nextTurn(`${who.nick} 들어왔습니다`); }
  },
  data(d) {
    if (d.st && d.st.n > netN) { pendingState = d.st; takePending(); }
    if (!g || g.mode !== 'online') return;
    if (d.who.look && d.who.look.join() !== theirs?.join()) wearLooks(d.who.look);
    const o = 1 - net.seat, man = people[o];
    if (d.pose) {
      if (man.smoke !== d.pose.smoke) { man.smoke = d.pose.smoke; if (man.smoke) snd.play('lighter'); }
      if (d.pose.act && d.pose.act.id !== man.actId) { if (man.actId !== undefined) man.do(d.pose.act.kind, { chalk: 1.6, peek: 4.5, despair: 2 }[d.pose.act.kind] || 1.5); man.actId = d.pose.act.id; } else if (man.actId === undefined) man.actId = 0;
      netFood(o, d.pose);
      if (!hit && phase !== 'stroke' && phase !== 'roll') {
        man.goal = d.pose; man.aim = null;
        if (g.turn === o && phase === 'wait') {
          if (g.inHand) Object.assign(cueBall(g), placeNear(table(g), g.balls, 0, d.pose.cx, d.pose.cy));
          if (d.pose.aim) man.aim = cuePose(cueBall(g), d.pose, d.pose.pull);
        }
      }
    }
    if (d.shot?.plan && d.shot.n === netN && seenShot !== netN && g.turn === o && phase === 'wait') {
      seenShot = netN; if (g.inHand && d.shot.x !== null && d.shot.y !== null) Object.assign(cueBall(g), placeNear(table(g), g.balls, 0, d.shot.x, d.shot.y));
      release(d.shot.plan, 0.05 + d.shot.plan.V * 0.035);
    }
    if (d.gen && d.gen.id !== seenGen) { const first = seenGen === -1 && phase !== 'aim'; seenGen = d.gen.id; if (!first) { doGen(o, d.gen.kind, d.gen.line); if (phase === 'aim') disturb(0.012); } }
    if (seenChat === null) seenChat = d.chat?.id || 0; else if (d.chat && d.chat.id !== seenChat) { seenChat = d.chat.id; bubble(o, CHAT[d.chat.line % CHAT.length]); snd.play('talk'); }
    if (net.host && d.again > seenAgain) { seenAgain = d.again; if (g.winner !== null) startOnline(d.who); }
  },
  leave() { seenChat = null; if (!g || g.mode !== 'online') return; if (phase !== 'roll' && phase !== 'stroke') { phase = g.winner === null ? 'wait' : phase; people[net.seat].aim = null; ui(); } say('상대가 나갔습니다. 같은 코드로 다시 들어오면 이어집니다'); },
  full() { closeNet(); $('netMsg').textContent = '이미 두 명이 치고 있는 방입니다'; },
  lost() { if (net) { say('연결이 끊어졌습니다'); $('netMsg').textContent = '연결이 끊어졌습니다'; } },
};
function startOnline(who) {
  starter = g && g.winner !== null ? 1 - g.winner : 0;
  const three = prefs.game === 'three'; g = newGame(prefs.game, 'online', [three ? prefs.t0 : prefs.h0, three ? who.handi3 : who.handi], starter); g.bet = prefs.bet; netN++; bill = { start: Date.now(), food: 0 };
  net.send({ st: { n: netN, g: packGame(g), note: '' }, shot: null }); begin(); nextTurn();
}
function closeNet() { net?.close(); net = null; netN = 0; seenShot = -1; seenGen = -1; pendingState = null; seenAgain = 0; seenChat = null; }
async function openRoom(host) {
  const code = host ? makeCode() : $('codeIn').value.trim();
  if (!host && !/^\d{5}$/.test(code)) { $('netMsg').textContent = '숫자 5자리를 넣어 주세요'; return; }
  readForm(); closeNet(); g = null; $('make').disabled = $('enter').disabled = true; $('netMsg').textContent = '연결하는 중입니다';
  const n = new Online(netOn); net = n;
  try {
    await n.open(code, host, { nick: prefs.nick || (host ? '방장' : '손님'), handi: prefs.h0, handi3: prefs.t0, look: looks[0] });
    $('netMsg').textContent = host ? '' : '방에 들어갔습니다. 방장을 기다리는 중입니다';
    if (host && !n.other) { $('code').textContent = code; $('start').close(); $('lobby').showModal(); }
  } catch (e) {
    closeNet(); $('netMsg').textContent = e.message === 'off' ? '여기서는 온라인에 연결할 수 없습니다. Claude 에 로그인한 상태로 게임 링크를 열어 주세요' : '방에 연결하지 못했습니다. 와이파이나 데이터를 확인하고 다시 해 보세요';
  }
  $('make').disabled = $('enter').disabled = false;
}

// ---------- 시작 화면 ----------
// 4구 수지와 3구 점수는 따로 기억한다
let handiFor = '';
function handiList(game) {
  if (handiFor) keepHandi(); const three = game === 'three'; handiFor = three ? 'three' : 'sagu';
  for (const [id, k] of [['h0', three ? 't0' : 'h0'], ['h1', three ? 't1' : 'h1']]) { $(id).innerHTML = (three ? [3, 5, 7, 10, 12, 15, 20, 25, 30, 40] : [3, 5, 8, 10, 12, 15, 20, 25, 30, 40, 50]).map(n => `<option value="${n}">${three ? `${n}점` : `${n * 10} (${n}개)`}</option>`).join(''); $(id).value = prefs[k]; }
}
function keepHandi() { const [a, b] = handiFor === 'three' ? ['t0', 't1'] : ['h0', 'h1']; prefs[a] = +$('h0').value || prefs[a]; prefs[b] = +$('h1').value || prefs[b]; }
$('chatList').innerHTML = CHAT.map((n, i) => `<button data-chat="${i}">${n}</button>`).join('');
$('chat').addEventListener('click', () => { $('chatList').hidden = !$('chatList').hidden; }); $('chatList').addEventListener('click', e => { const k = e.target.dataset.chat; if (k) chat(+k); });
$('genList').innerHTML = GEN.map((n, i) => `<button data-gen="${i}">${n}</button>`).join('');
$('menuList').innerHTML = Object.entries(MENU).map(([k, m]) => `<button data-food="${k}">${m.name} ${m.price.toLocaleString('ko-KR')}원</button>`).join('');
const radio = n => document.querySelector(`input[name=${n}]:checked`).value;
function readForm() { prefs.game = radio('game'); prefs.mode = radio('mode'); prefs.level = $('level').value; keepHandi(); prefs.bet = BETS.includes($('bet').value) ? $('bet').value : 'fee'; prefs.nick = $('nick').value.trim().slice(0, 10); store('hall-prefs', prefs); }
function form() {
  const m = radio('mode'), s = radio('game') !== 'pool', three = radio('game') === 'three', w = three ? '점수' : '수지'; if (s && handiFor !== radio('game')) handiList(radio('game'));
  $('betBox').hidden = m === 'solo';
  $('lvBox').hidden = m !== 'ai'; $('h0Box').hidden = !s; $('h1Box').hidden = !s || m === 'solo' || m === 'online'; $('nickBox').hidden = m !== 'online'; $('soloGo').hidden = m === 'online'; $('netGo').hidden = m !== 'online';
  $('h0Name').textContent = m === 'two' ? `1번 선수 ${w}` : `내 ${w}`; $('h1Name').textContent = m === 'two' ? `2번 선수 ${w}` : `컴퓨터 ${w}`;
}
const live = () => g && g.winner === null && phase !== 'idle'; // 치던 판이 뒤에 그대로 있다
function showStart() {
  for (const n of ['game', 'mode']) { const el = document.querySelector(`input[name=${n}][value=${prefs[n]}]`); if (el) el.checked = true; }
  $('level').value = prefs.level; handiFor = ''; handiList(prefs.game); $('bet').value = prefs.bet; $('nick').value = prefs.nick;
  $('back').hidden = !live(); $('resume').hidden = live() || !readSave(); form(); if (!$('start').open) $('start').showModal();
}
const spotted = new Set(); // 옷차림 참견은 한 번씩만 한다
function begin() {
  names.splice(0, 2, ...(g.mode === 'ai' ? ['나', '컴퓨터'] : g.mode === 'two' ? ['1번 선수', '2번 선수'] : g.mode === 'solo' ? ['나', ''] : names));
  wearLooks(); stopReplay(); rec = null; history = []; clearTable(); chalk.fill(1); hit = null; phase = 'walk'; snap = true;
  $('start').close(); $('over').close(); $('play').hidden = false; view = 'me';
  hall.setGame(g.game, g.balls); hall.roof(true);
  const a = people[0], b = people[1]; [a.x, a.y] = [-PX - 0.25, -0.45]; [b.x, b.y] = g.mode === 'online' ? [PX + 0.25, 0.45] : [-0.6, PY + 0.45];
  for (const p of [a, b]) { p.yaw = Math.atan2(-p.y, -p.x); p.aim = null; p.lean = 0; p.goal = null; p.sitting = p.smoke = false; p.sit = p.bite = 0; p.bowl = p.act = null; p.sauce.visible = false; p.actId = undefined; p.mood = 'plain'; }
  setTimeout(() => { if (g) { boss.do('wave', 1.8); bubble(2, pickOne(SAY.hello)); } }, 900);
  const seen = PARTS.flatMap((p, i) => SPOT[p.key]?.[looks[0][i]] || []).filter(v => !spotted.has(v)); if (seen.length) setTimeout(() => { if (g?.shots === 0) { const v = pickOne(seen); spotted.add(v); bubble(2, v); } }, 5200);
  look.yaw = people[seat()].yaw; look.goal = null;
}
function save() { if (g && g.mode !== 'online') store('hall-save', g.winner === null ? { v: 1, g, bill, level: prefs.level } : null); }
function readSave() { try { const s = JSON.parse(localStorage.getItem('hall-save')); return s && s.v === 1 && s.g?.balls ? s : null; } catch { return null; } }
function load(s) { g = s.g; bill = s.bill; if (s.level) prefs.level = s.level; for (const b of g.balls) b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0; begin(); nextTurn(); }

$('start').addEventListener('change', form); $('start').addEventListener('cancel', e => { if (!g) e.preventDefault(); });
$('lobby').addEventListener('cancel', e => e.preventDefault());
$('go').addEventListener('click', () => { snd.wake(); readForm(); closeNet(); starter = 0; g = newGame(prefs.game, prefs.mode, prefs.game === 'three' ? [prefs.t0, prefs.t1] : [prefs.h0, prefs.h1], 0); g.bet = prefs.bet; bill = { start: Date.now(), food: 0 }; begin(); nextTurn(); });
$('resume').addEventListener('click', () => { snd.wake(); const s = readSave(); closeNet(); if (s) load(s); });
$('make').addEventListener('click', () => { snd.wake(); openRoom(true); }); $('enter').addEventListener('click', () => { snd.wake(); openRoom(false); });
$('leave').addEventListener('click', () => { closeNet(); $('lobby').close(); showStart(); });
// 웹 주소로 열었을 때는 코드가 들어 있는 링크를 보낸다
const web = !window.claude, link = () => web ? `${location.origin}${location.pathname}?room=${$('code').textContent}` : $('code').textContent;
document.querySelectorAll('claude-share, .inapp').forEach(e => { e.hidden = web; }); document.querySelectorAll('.onweb').forEach(e => { e.hidden = !web; });
$('copy').textContent = web ? '초대 링크 복사' : '코드 복사'; $('send').hidden = !web || !navigator.share;
$('send').addEventListener('click', () => { navigator.share({ title: '우리동네 당구장', text: `당구 한 판 하자. 방 코드 ${$('code').textContent}`, url: link() }).catch(() => {}); });
$('copy').addEventListener('click', () => { navigator.clipboard?.writeText(link()).then(() => { $('copy').textContent = '복사했습니다'; setTimeout(() => { $('copy').textContent = web ? '초대 링크 복사' : '코드 복사'; }, 1500); }, () => {}); });
for (const id of ['help', 'help2']) $(id).addEventListener('click', () => $('rules').showModal());
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));
$('menuBtn').addEventListener('click', showStart); $('back').addEventListener('click', () => { $('start').close(); });
for (const id of ['dress', 'dress2']) $(id).addEventListener('click', openWear); $('wear').addEventListener('close', () => { if (dressing) closeWear(); });
$('wearBack').addEventListener('click', () => { dressing.back = !dressing.back; dressing.t = 0; $('wearBack').textContent = dressing.back ? '앞모습' : '뒷모습'; });
$('wearRandom').addEventListener('click', () => { looks[dressing.who].splice(0, PARTS.length, ...randomLook()); drawWear(); saveLooks(); hall.actor(2).do(pickOne(['cheer', 'wave', 'despair', 'bow']), 1.6); });
document.querySelectorAll('#wearWho button').forEach((b, i) => b.addEventListener('click', () => { dressing.who = i; drawWear(); }));
$('hall').addEventListener('click', () => { fee(); drawBook(); $('guide').value = prefs.guide; $('sound').value = prefs.sound; document.querySelectorAll('[data-food]').forEach(b => { b.disabled = !!foods[seat()] || riding; }); $('smoke').textContent = people[seat()].smoke ? '담배 끄기' : '담배 피우기'; $('hallBox').showModal(); });
$('menuList').addEventListener('click', e => { const k = e.target.dataset.food; if (k) order(k); });
$('smoke').addEventListener('click', toggleSmoke);
$('bookClear').addEventListener('click', () => { if ($('bookClear').textContent === '장부 지우기') { $('bookClear').textContent = '한 번 더 누르면 지웁니다'; return; } store('hall-book', {}); drawBook(); });
$('guide').addEventListener('change', e => { prefs.guide = e.target.value; store('hall-prefs', prefs); });
$('sound').addEventListener('change', e => { prefs.sound = e.target.value; snd.enable(prefs.sound === 'on'); store('hall-prefs', prefs); });
$('home').addEventListener('click', () => { $('over').close(); closeNet(); showStart(); });
$('again').addEventListener('click', () => {
  $('over').close();
  if (g.mode !== 'online') { starter = g.mode === 'solo' ? 0 : 1 - g.winner; const bet = g.bet; g = newGame(g.game, g.mode, g.handi || [prefs.h0, prefs.h1], starter); g.bet = bet; bill = { start: Date.now(), food: 0 }; begin(); nextTurn(); }
  else if (net?.host && net.other) startOnline({ handi: g.handi ? g.handi[1] : 10, handi3: g.handi ? g.handi[1] : 5 });
  else if (net) { net.send({ again: Date.now() }); say('방장이 시작하기를 기다립니다'); }
});
$('stance').addEventListener('click', () => { // 서 있는 자리에서 수구를 바라보는 방향으로
  const p = people[seat()], c = cueBall(g); takeStance(g.isBreak || view === 'top' ? A.phi : Math.atan2(c.y - p.y, c.x - p.x));
});
$('stand').addEventListener('click', standUp); $('gen').addEventListener('click', () => { $('genList').hidden = !$('genList').hidden; }); $('genList').addEventListener('click', e => { const k = e.target.dataset.gen; if (k) gensei(+k); }); $('eat').addEventListener('click', eatButton); $('rise').addEventListener('click', leaveSeat);
$('chalk').addEventListener('click', () => { chalk[g.turn] = 1; snd.play('chalk'); if (!people[seat()].sitting) people[seat()].do('chalk', 1.7); if (phase === 'walk') { look.hand = false; look.goal = { yaw: look.yaw, pitch: -0.45 }; } ui(); });
$('undo').addEventListener('click', () => { const s = history.pop(); if (!s) return; $('over').close(); token++; g = JSON.parse(s).g; hit = null; nextTurn('한 번 되돌렸습니다'); });
$('replay').addEventListener('click', startReplay); $('rep').addEventListener('click', stopReplay); $('overRep').addEventListener('click', () => { $('over').close(); startReplay(); });
$('cam').addEventListener('click', () => { view = view === 'me' ? 'top' : 'me'; if (g) hall.roof(view === 'me'); snap = true; ui(); });

// ---------- 화면을 눌러 조작하기 ----------
const cv = $('view'); let drag = null;
const ballAt = (x, y, r, only) => { let best = null, d = r; for (const b of g.balls) { if (!b.on || (only !== undefined && b.id !== only)) continue; const s = hall.screen(pos(b.x, b.y, b.z)), q = Math.hypot(s.x - x, s.y - y); if (s.seen && q < d) { d = q; best = b; } } return best; };
const aimAt = (x, y) => { const c = cueBall(g); if (Math.hypot(x - c.x, y - c.y) > 0.02) return Math.atan2(y - c.y, x - c.x); return null; };
document.addEventListener('gesturestart', e => e.preventDefault());
cv.addEventListener('pointerdown', e => {
  snd.wake(); $('chatList').hidden = true; if (!g || (drag && !e.isPrimary)) return; if (replay) { stopReplay(); return; } cv.focus({ preventScroll: true }); cv.setPointerCapture(e.pointerId);
  drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: false, kind: 'look' };
  if (canAct() && g.inHand && ballAt(e.clientX, e.clientY, 36, 0)) drag.kind = 'cue'; else if (view === 'top') drag.kind = 'top';
});
cv.addEventListener('pointermove', e => {
  if (!drag || !g || !e.isPrimary) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
  if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 7) drag.moved = true; if (!drag.moved) return;
  if (drag.kind === 'cue') { if (!canAct()) return; const p = hall.pickTable(e.clientX, e.clientY, table(g).R); if (p) { Object.assign(cueBall(g), placeNear(table(g), g.balls, 0, p.x, p.y, g.isBreak ? HEAD_LINE : undefined)); if (g.isBreak) A.phi = nearestPhi(); } }
  else if (drag.kind === 'top') { if (!canAct()) return; const p = hall.pickTable(e.clientX, e.clientY), a = p && aimAt(p.x, p.y); if (a !== null) { if (phase === 'aim') A.phi = a; else if (phase === 'walk') takeStance(a); } }
  else if (phase === 'aim' && canAct()) { A.phi -= dx * 0.0016 * (e.shiftKey ? 0.2 : e.pointerType === 'touch' ? clamp(Math.abs(dx) / 5, 0.25, 1) : 1); // 손가락은 천천히 끌수록 조금씩 돈다
    A.head = clamp(A.head + dy * 0.0035, 0, 1); }
  else { look.goal = null; look.hand = true; look.yaw -= dx * 0.0042; look.pitch = clamp(look.pitch - dy * 0.0036, -1.35, 0.7); }
});
const lift = e => {
  if (!e.isPrimary) return; const d = drag; drag = null; if (!d || !g || d.moved || e.type === 'pointercancel' || !canAct()) return;
  const b = ballAt(e.clientX, e.clientY, 30), p = b && b.id !== cueId(g) ? b : hall.pickTable(e.clientX, e.clientY);
  if (p && Math.abs(p.x) < HALF_L + 0.05 && Math.abs(p.y) < HALF_W + 0.05) { const a = aimAt(p.x, p.y); if (a !== null) takeStance(a); }
};
cv.addEventListener('pointerup', lift); cv.addEventListener('pointercancel', lift);
cv.addEventListener('wheel', e => { e.preventDefault(); if (phase === 'aim') A.head = clamp(A.head + e.deltaY * 0.0008, 0, 1); }, { passive: false });

const hold = (el, down, move, up) => {
  let on = false;
  el.addEventListener('pointerdown', e => { snd.wake(); if (down(e) === false) return; on = true; el.setPointerCapture(e.pointerId); move(e); });
  el.addEventListener('pointermove', e => { if (on) move(e); });
  el.addEventListener('pointerup', () => { if (on) { on = false; up?.(true); } }); el.addEventListener('pointercancel', () => { if (on) { on = false; up?.(false); } });
};
const frac = (el, e) => { const r = el.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, r]; };
// 살짝 건드린 것만으로는 치지 않는다. 막대에서 위아래로 멀리 벗어나 놓으면 취소
let pull = null;
hold($('power'), e => { if (phase !== 'aim' || !mine()) return false; pull = { x: e.clientX, far: false, off: false }; }, e => {
  const [, , r] = frac($('power'), e); if (Math.abs(e.clientX - pull.x) > 8) pull.far = true; pull.off = e.clientY < r.top - 70 || e.clientY > r.bottom + 70;
  setPower((e.clientX - r.left - 14) / (r.width - 28)); if (pull.off) $('plabel').textContent = '놓으면 취소합니다';
}, ok => { if (ok && pull.far && !pull.off) shoot(); else setPower(0); });
hold($('tip'), () => canAct(), e => { const [x, y] = frac($('tip'), e); let a = x * 2 - 1, b = 1 - y * 2; const d = Math.hypot(a, b); if (d < 0.07) a = b = 0; if (d > 0.62) { a *= 0.62 / d; b *= 0.62 / d; } A.a = a; A.b = b; drawTip(); drawLift(); });
hold($('lift'), () => canAct(), e => { const [x, y, r] = frac($('lift'), e); A.lift = clamp(Math.atan2((0.8 - y) * r.height, Math.max(4, (x - 0.22) * r.width)), 0, 1.45); drawLift(); });
hold($('stick'), () => true, e => { const [x, y] = frac($('stick'), e); let a = x * 2 - 1, b = y * 2 - 1; const d = Math.max(1, Math.hypot(a, b)); stick.x = a / d; stick.y = b / d; $('stick').firstElementChild.style.transform = `translate(${stick.x * 34}px,${stick.y * 34}px)`; }, () => { stick.x = stick.y = 0; $('stick').firstElementChild.style.transform = ''; });
for (const [id, d] of [['left', 1], ['right', -1]]) {
  let timer = 0; const nudge = () => { if (canAct()) A.phi += d * 0.0012; }, stop = () => clearInterval(timer);
  $(id).addEventListener('pointerdown', () => { nudge(); stop(); const t0 = Date.now(); timer = setInterval(() => { if (Date.now() - t0 > 280) nudge(); }, 30); });
  for (const v of ['pointerup', 'pointerleave', 'pointercancel']) $(id).addEventListener(v, stop); $(id).addEventListener('click', e => { if (e.detail === 0) nudge(); });
}
addEventListener('keydown', e => {
  if (!g || document.querySelector('dialog[open]') || (e.target.tagName === 'BUTTON' && (e.code === 'Space' || e.code === 'Enter'))) return;
  if (e.target === $('lift') || e.target === $('power') || e.target === cv || e.target === document.body || e.target.tagName === 'BUTTON') {
    if (replay) { e.preventDefault(); if (!e.repeat) stopReplay(); return; }
    keys.add(e.code); if (/^(Arrow|Space)/.test(e.code)) e.preventDefault(); if (e.repeat) return;
    if (e.code === 'Space') { if (phase === 'aim' && mine()) charge = true; else if (phase === 'walk' && mine()) $('stance').click(); }
    else if (e.code === 'Escape') { if (charge || A.power) { charge = false; setPower(0); } else if (phase === 'aim') standUp(); }
    else if (e.code === 'KeyV' || e.code === 'KeyT') $('cam').click(); else if (e.code === 'KeyR' && !$('replay').hidden) startReplay(); else if (e.code === 'KeyG' && !$('gen').hidden) $('gen').click(); else if (e.code === 'KeyC' && canAct()) $('chalk').click();
  }
});
addEventListener('keyup', e => { keys.delete(e.code); if (e.code === 'Space' && charge) { charge = false; shoot(); } });
addEventListener('blur', () => { keys.clear(); if (charge) { charge = false; setPower(0); } });
// 온라인 상대는 받은 자리로 부드럽게 옮긴다
setInterval(() => { if (g?.mode !== 'online' || !net) return; const p = people[1 - net.seat], q = p.goal; if (!q || hit?.man === p) return; if (p.sitting) return; const k = 0.22; moveBody(p, lerp(p.x, q.x, k), lerp(p.y, q.y, k), 0.033); p.yaw += turnTo(p.yaw, q.yaw) * k; }, 33);

new ResizeObserver(() => { lowH = $('low').offsetHeight; }).observe($('low'));
const size = () => { hall.resize(innerWidth, innerHeight); if (g) ui(); };
addEventListener('resize', size); size(); snd.enable(prefs.sound === 'on');
const boot = data => {
  hall.setGame(prefs.game, newGame(prefs.game, 'solo').balls); people[0].x = -PX; people[0].yaw = 0; people[1].x = 0.4; people[1].y = PY + 0.1; people[1].yaw = -Math.PI / 2;
  $('load').remove(); const room = new URLSearchParams(location.search).get('room'); if (/^\d{5}$/.test(room || '')) prefs.mode = 'online';
  wearLooks(); if (data?.g) load(data); else showStart(); if (prefs.mode === 'online' && /^\d{5}$/.test(room || '')) { $('codeIn').value = room; $('netMsg').textContent = '초대받은 방입니다. 이름을 넣고 코드로 들어가기를 누르세요'; $('enter').classList.add('main'); } requestAnimationFrame(frame);
};
const hot = window.claude?.hot;
hot?.snapshot?.(() => g && g.mode !== 'online' && g.winner === null ? readSave() || {} : {});
(document.fonts?.ready ?? Promise.resolve()).then(() => { if (hot?.ready) hot.ready(boot); else boot(hot?.data); });
