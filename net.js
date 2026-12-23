// 방 코드로 만나는 온라인 대전. 상대에게는 "지금 상태"만 보내므로 중간에 메시지를 놓쳐도 다시 맞춰진다.
import { TABLES, HALF_L, HALF_W } from './physics.js';
import * as relay from './relay.js';
import { openLook } from './looks.js';

const num = (v, lo, hi) => typeof v === 'number' && isFinite(v) ? Math.max(lo, Math.min(hi, v)) : null;
const int = (v, lo, hi) => { const n = num(v, lo, hi); return n === null ? null : Math.round(n); };
const text = (v, n) => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e]/g, '').slice(0, n) : '';
const r5 = v => Math.round(v * 1e5) / 1e5;

export const BETS = ['none', 'fee', 'food', 'both'];
export function packGame(g) { return { ...g, balls: g.balls.map(b => [b.id, b.on ? 1 : 0, r5(b.x), r5(b.y)]) }; }
// 받은 값은 믿지 않고 하나씩 확인한다. 이상하면 null
export function openGame(d) {
  try {
    if (!d || !Object.hasOwn(TABLES, d.game)) return null;
    const n = { sagu: 4, three: 3, pool: 16 }[d.game], R = TABLES[d.game].R;
    if (!Array.isArray(d.balls) || d.balls.length !== n) return null;
    const pair = (a, lo, hi) => [0, 1].map(i => { const v = int(a[i], lo, hi); if (v === null) throw 0; return v; });
    const g = {
      game: d.game, mode: 'online', turn: d.turn === 1 ? 1 : 0, shots: int(d.shots, 0, 1e5) || 0, run: int(d.run, 0, 1e4) || 0,
      winner: d.winner === 0 || d.winner === 1 ? d.winner : null, reason: text(d.reason, 60), inHand: !!d.inHand, isBreak: !!d.isBreak,
      best: pair(d.best, 0, 1e4), innings: pair(d.innings, 0, 1e4),
      balls: d.balls.map((b, i) => { const x = num(b[2], -HALF_L - 0.06, HALF_L + 0.06), y = num(b[3], -HALF_W - 0.06, HALF_W + 0.06); if (x === null || y === null) throw 0; return { id: i, on: !!b[1], x, y, z: R, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 }; }),
    };
    g.bet = BETS.includes(d.bet) ? d.bet : 'fee'; g.fee = int(d.fee, 0, 1e6) || 0;
    if (g.game !== 'pool') { g.handi = pair(d.handi, 1, 50); g.left = pair(d.left, 0, 999); } else g.groups = [0, 1].map(i => ['solid', 'stripe'].includes(d.groups[i]) ? d.groups[i] : null);
    return g;
  } catch { return null; }
}
export function openPlan(p) {
  if (!p) return null;
  const q = { phi: num(p.phi, -1e3, 1e3), theta: num(p.theta, 0, 1.45), a: num(p.a, -0.7, 0.7), b: num(p.b, -0.7, 0.7), V: num(p.V, 0, 9), miss: !!p.miss };
  return Object.values(q).includes(null) ? null : q;
}
export function openPose(p) {
  if (!p) return null;
  const q = { x: num(p.x, -5, 5), y: num(p.y, -7, 4), yaw: num(p.yaw, -1e3, 1e3), aim: !!p.aim, phi: num(p.phi, -1e3, 1e3), theta: num(p.theta, 0, 1.45), a: num(p.a, -0.7, 0.7), b: num(p.b, -0.7, 0.7), pull: num(p.pull, 0, 0.5), smoke: !!p.smoke, cx: num(p.cx, -2, 2), cy: num(p.cy, -1, 1), sit: !!p.sit, dish: p.dish ? { kind: ['jajang', 'jjamppong', 'rice'].includes(p.dish.kind) ? p.dish.kind : 'jajang', left: int(p.dish.left, 0, 9) || 0, bites: int(p.dish.bites, 0, 99) || 0 } : false, act: p.act ? { id: int(p.act.id, 0, 1e6) || 0, kind: ['chalk', 'phone', 'cheer', 'despair', 'wave', 'bow', 'sneeze', 'peek'].includes(p.act.kind) ? p.act.kind : 'wave' } : false };
  return Object.values(q).includes(null) ? null : q;
}

export const makeCode = () => String(Math.floor(10000 + Math.random() * 90000));

export class Online {
  constructor(on) { this.on = on; this.room = null; this.seat = 0; this.other = null; }
  static async api() {
    if (!window.claude?.use) return relay;
    try { return await Promise.race([window.claude?.use?.('room') ?? null, new Promise(r => setTimeout(() => r(null), 12000))]); } catch { return null; }
  }
  async open(code, host, info) {
    const api = await Online.api();
    if (!api) throw new Error('off');
    this.room = await api.join('billiards-' + code);
    this.code = code; this.seat = host ? 0 : 1; this.host = host;
    this.send({ role: host ? 'host' : 'guest', nick: info.nick, handi: info.handi, handi3: info.handi3, look: info.look });
    this.stop = this.room.onPeers(c => this.peers(c.peers), () => this.on.lost());
  }
  send(patch) { this.room?.presence(patch).catch(() => {}); }
  peers(all) {
    const rest = all.filter(p => !p.sameTab && p.presence);
    let o = null;
    if (this.host) {
      const guests = rest.filter(p => p.presence.role === 'guest');
      o = guests.find(p => p.peer === this.guest) || guests[0] || null;
      if (o && o.peer !== this.guest) { this.guest = o.peer; this.send({ guest: o.peer }); }
    } else {
      o = rest.find(p => p.presence.role === 'host') || null;
      const mine = all.find(p => p.sameTab);
      // 방장이 다른 손님과 치는 중이면 찬 방이다. 그 손님이 이미 나갔으면 방장이 나를 부를 때까지 기다린다
      if (o && o.presence.guest !== mine?.peer) {
        if (rest.some(p => p.peer === o.presence.guest)) this.on.full();
        return;
      }
    }
    const was = this.other; this.other = o ? o.peer : null;
    if (o) {
      const p = o.presence, who = { nick: text(p.nick, 10) || '상대', handi: int(p.handi, 1, 50) || 10, handi3: int(p.handi3, 1, 50) || 5, look: openLook(p.look) };
      if (was !== this.other) this.on.join(who);
      this.on.data({
        who, pose: openPose(p.pose),
        shot: p.shot && Number.isInteger(p.shot.n) ? { n: p.shot.n, plan: openPlan(p.shot.plan), x: num(p.shot.x, -2, 2), y: num(p.shot.y, -1, 1) } : null,
        st: p.st && Number.isInteger(p.st.n) ? { n: p.st.n, g: openGame(p.st.g), note: text(p.st.note, 90) } : null,
        gen: p.gen && Number.isInteger(p.gen.id) ? { id: p.gen.id, kind: int(p.gen.kind, 0, 5) || 0, line: int(p.gen.line, 0, 99) || 0 } : null,
        chat: p.chat && Number.isInteger(p.chat.id) ? { id: p.chat.id, line: int(p.chat.line, 0, 99) || 0 } : null,
        again: Number.isInteger(p.again) ? p.again : 0,
      });
    } else if (was) this.on.leave();
  }
  close() { this.stop?.(); this.room?.leave().catch(() => {}); this.room = null; this.other = null; }
}
