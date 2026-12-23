// 4구, 3구, 8볼 규칙. 화면과 상관없이 상태만 바꾼다.
import { TABLES, ball, placeNear, HALF_L } from './physics.js';

export const WHITE = 0, YELLOW = 1;
export const carom = g => g.game !== 'pool';
export const cueId = g => carom(g) ? g.turn : 0;
// 맞혀야 하는 두 공. 3구는 상대 수구와 빨간 공이다
export const objects = g => g.game === 'three' ? [1 - g.turn, 2] : [2, 3];
export const cueBall = g => g.balls.find(b => b.id === cueId(g));
export const table = g => TABLES[g.game];
export const groupOf = id => id === 0 || id === 8 ? null : id < 8 ? 'solid' : 'stripe';

const HEAD = -HALF_L / 2, FOOT = HALF_L / 2;
export const HEAD_LINE = HEAD;

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function rack(R) {
  const rest = shuffle([3, 4, 5, 6, 7, 10, 11, 12, 13, 14, 15]), corners = shuffle([2, 9]);
  const balls = [ball(0, HEAD, 0, R)], d = 2 * R + 0.0003, wob = () => (Math.random() - 0.5) * 0.0002;
  for (let row = 0, k = 0; row < 5; row++) for (let i = 0; i <= row; i++, k++) {
    const id = k === 0 ? 1 : k === 4 ? 8 : k === 10 ? corners[0] : k === 14 ? corners[1] : rest.pop();
    balls.push(ball(id, FOOT + row * d * Math.sqrt(3) / 2 + wob(), (i - row / 2) * d + wob(), R));
  }
  return balls.sort((a, b) => a.id - b.id);
}

// handi 는 넣어야 할 개수. 수지 100이면 10개
export function newGame(game, mode, handi = [10, 10], first = 0) {
  const g = { game, mode, turn: first, shots: 0, winner: null, reason: '', inHand: game === 'pool', isBreak: true, run: 0, best: [0, 0], innings: [0, 0] };
  if (game === 'three') {
    // 빨간 공은 앞 점, 상대 공은 뒤 점, 내 공은 그 옆
    const R = TABLES.three.R;
    g.balls = [ball(WHITE, HEAD, first === 0 ? -0.18 : 0, R), ball(YELLOW, HEAD, first === 0 ? 0 : -0.18, R), ball(2, FOOT, 0, R)];
    g.handi = [...handi]; g.left = [...handi];
  } else if (game === 'sagu') {
    const R = TABLES.sagu.R;
    // 빨간 공 둘은 앞뒤 점에, 수구는 빨간 공 옆에 놓는다
    g.balls = [ball(WHITE, HEAD, first === 0 ? -0.18 : 0.18, R), ball(YELLOW, first === 0 ? FOOT : HEAD, first === 0 ? 0.18 : -0.18, R), ball(2, HEAD, 0, R), ball(3, FOOT, 0, R)];
    if (first === 1) { g.balls[0].x = FOOT; }
    g.handi = [...handi]; g.left = [...handi];
  } else {
    g.balls = rack(TABLES.pool.R); g.groups = [null, null];
  }
  return g;
}

export function targets(g) {
  if (g.game === 'three') return g.isBreak ? [2] : objects(g);
  if (g.game === 'sagu') return [2, 3];
  const left = g.balls.filter(b => b.on && b.id !== 0).map(b => b.id);
  if (g.mode === 'solo') return left;
  const mine = g.groups[g.turn];
  if (!mine) return left.filter(id => id !== 8);
  const own = left.filter(id => groupOf(id) === mine);
  return own.length ? own : [8];
}
export const finishing = g => g.game === 'sagu' && g.left[g.turn] <= 0;

// 수구가 두 번째 빨간 공에 닿기 전까지 쿠션에 몇 번 닿았는지
export function readSagu(seq, cue) {
  const enemy = 1 - cue, hit = new Set();
  let rails = 0, railsAtScore = -1;
  for (const s of seq) {
    if (s === 'r') { rails++; continue; }
    if (s === 2 || s === 3) { hit.add(s); if (hit.size === 2 && railsAtScore < 0) railsAtScore = rails; }
  }
  return { reds: hit.size, enemy: seq.includes(enemy), rails: railsAtScore, none: !seq.some(s => s !== 'r') };
}

export function judge(g, shot, legal) {
  const wasBreak = g.isBreak, me = g.turn, solo = g.mode === 'solo';
  g.isBreak = false; g.inHand = false; g.shots++;
  if (g.game === 'three') return judgeThree(g, shot, wasBreak, me, solo);
  return g.game === 'sagu' ? judgeSagu(g, shot, me, solo) : judgePool(g, shot, legal, wasBreak, me, solo);
}

function pass(g, solo) {
  g.innings[g.turn]++;
  g.run = 0;
  if (!solo) g.turn = 1 - g.turn;
}

function judgeSagu(g, shot, me, solo) {
  const r = readSagu(shot.seq, me), t = TABLES.sagu;
  for (const id of shot.out) {
    const b = g.balls.find(x => x.id === id), [x, y] = [[HEAD, -0.18], [FOOT, 0.18], [HEAD, 0], [FOOT, 0]][id];
    Object.assign(b, placeNear(t, g.balls, id, x, y), { on: true });
  }
  let foul = '';
  if (shot.out.length) foul = '공이 당구대 밖으로 나갔습니다';
  else if (r.enemy) foul = '상대 공을 맞혔습니다';
  else if (r.none) foul = '아무 공도 못 맞혔습니다';
  if (foul) {
    g.left[me]++;
    pass(g, solo);
    return { type: 'foul', foul };
  }
  const last = g.left[me] <= 0;
  if (r.reds === 2 && (!last || r.rails >= 3)) {
    g.run++; g.best[me] = Math.max(g.best[me], g.run);
    if (last) { g.winner = me; g.reason = '쓰리쿠션으로 마무리했습니다'; g.innings[me]++; return { type: 'end' }; }
    g.left[me]--;
    return { type: 'pot', rails: r.rails, finish: g.left[me] === 0 };
  }
  const near = r.reds === 2 ? 'cushion' : r.reds === 1 ? 'one' : '';
  pass(g, solo);
  return { type: 'miss', near };
}

// 두 번째 공을 맞히기 전까지 쿠션에 몇 번 닿았는지
export function readThree(seq, me) {
  const hit = new Set(); let rails = 0, at = -1;
  for (const s of seq) { if (s === 'r') rails++; else if (s !== me) { hit.add(s); if (hit.size === 2 && at < 0) at = rails; } }
  return { hits: hit.size, rails: at, first: seq.find(s => s !== 'r') };
}
function judgeThree(g, shot, wasBreak, me, solo) {
  const t = TABLES.three, r = readThree(shot.seq, me);
  for (const id of shot.out) Object.assign(g.balls[id], placeNear(t, g.balls, id, id === 2 ? FOOT : id === me ? HEAD : 0, 0), { on: true });
  if (shot.out.length) { pass(g, solo); return { type: 'foul', foul: '공이 당구대 밖으로 나갔습니다' }; }
  if (wasBreak && r.first !== undefined && r.first !== 2) { pass(g, solo); return { type: 'miss', near: 'red' }; }
  if (r.hits === 2 && r.rails >= 3) {
    g.run++; g.best[me] = Math.max(g.best[me], g.run); g.left[me]--;
    if (g.left[me] <= 0) { g.winner = me; g.reason = `${g.handi[me]}점을 다 쳤습니다`; g.innings[me]++; return { type: 'end', rails: r.rails }; }
    return { type: 'pot', rails: r.rails };
  }
  pass(g, solo);
  return { type: 'miss', near: r.hits === 2 ? 'cushion' : r.hits === 1 ? 'one' : 'none', rails: r.rails };
}

function judgePool(g, shot, legal, wasBreak, me, solo) {
  const t = TABLES.pool, gone = [...shot.potted, ...shot.out], scratch = gone.includes(0);
  for (const id of shot.out) if (id !== 0) {
    const b = g.balls.find(x => x.id === id);
    Object.assign(b, placeNear(t, g.balls, id, FOOT, 0), { on: true });
  }
  const potted = shot.potted.filter(id => id !== 0), first = shot.seq.find(s => s !== 'r');
  if (scratch) { Object.assign(g.balls[0], placeNear(t, g.balls, 0, HEAD, 0), { on: true }); g.inHand = true; }
  if (solo) {
    if (g.balls.every(b => b.id === 0 || !b.on)) { g.winner = 0; g.reason = `${g.shots}번 만에 모두 넣었습니다`; return { type: 'end', potted }; }
    return { type: scratch ? 'foul' : potted.length ? 'pot' : 'miss', foul: scratch ? '흰 공이 빠졌습니다' : '', potted };
  }
  let foul = '';
  if (scratch) foul = shot.out.includes(0) ? '흰 공이 밖으로 나갔습니다' : '흰 공이 빠졌습니다';
  else if (shot.out.length) foul = '공이 당구대 밖으로 나갔습니다';
  else if (first === undefined) foul = '아무 공도 못 맞혔습니다';
  else if (!wasBreak && !legal.includes(first)) foul = '다른 공을 먼저 맞혔습니다';
  else if (!potted.length && !shot.rail) foul = '맞힌 뒤 쿠션에 닿은 공이 없습니다';
  const other = 1 - me;
  if (potted.includes(8)) {
    if (wasBreak) Object.assign(g.balls[8], placeNear(t, g.balls, 8, FOOT, 0), { on: true });
    else {
      const good = legal.includes(8) && !foul;
      g.winner = good ? me : other;
      g.reason = good ? '8번 공을 넣었습니다' : foul ? '8번 공을 넣으면서 파울을 했습니다' : '8번 공을 너무 일찍 넣었습니다';
      return { type: 'end', potted };
    }
  }
  if (foul) { pass(g); g.inHand = true; return { type: 'foul', foul, potted }; }
  const scored = potted.filter(id => id !== 8);
  let assigned = false;
  if (!wasBreak && !g.groups[me] && scored.length) {
    g.groups[me] = groupOf(scored[0]); g.groups[other] = g.groups[me] === 'solid' ? 'stripe' : 'solid';
    assigned = true;
  }
  const keep = wasBreak ? potted.length > 0 : scored.some(id => groupOf(id) === g.groups[me]);
  if (keep) { g.run++; g.best[me] = Math.max(g.best[me], g.run); } else pass(g);
  return { type: keep ? 'pot' : 'miss', assigned, potted };
}
