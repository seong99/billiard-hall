// 로그인 없이 만나는 온라인 방. 누구나 쓰는 공개 MQTT 중계 서버를 통해 서로의 상태를 주고받는다.
// 중계 서버의 내용은 남이 볼 수 있으므로 게임 상태와 별명 말고는 보내지 않는다.
const SERVERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
const enc = new TextEncoder(), dec = new TextDecoder();
const str = s => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
function packet(type, head, body = []) {
  let n = head.length + body.length; const len = [];
  do { const d = n % 128; n = Math.floor(n / 128); len.push(n ? d | 128 : d); } while (n);
  const out = new Uint8Array(1 + len.length + head.length + body.length); out[0] = type; out.set(len, 1); out.set(head, 1 + len.length); out.set(body, 1 + len.length + head.length); return out;
}

// 서버 하나와의 연결. 끊어지면 스스로 다시 붙는다
class Link {
  constructor(url, topic, me, on) { Object.assign(this, { url, topic, me, on, up: false, dead: false, tries: 0 }); this.open(); }
  open() {
    if (this.dead) return;
    let ws; try { ws = this.ws = new WebSocket(this.url, 'mqtt'); } catch { return; }
    ws.binaryType = 'arraybuffer'; let buf = new Uint8Array(0);
    const slow = setTimeout(() => { if (!this.up) ws.close(); }, 9000);
    // 창을 갑자기 닫으면 서버가 cut 을 대신 보내 준다
    ws.onopen = () => ws.send(packet(0x10, [...str('MQTT'), 4, 6, 0, 60, ...str('udhall' + Math.random().toString(36).slice(2, 14)), ...str(this.topic + '/' + this.me), ...str('{"cut":1}')]));
    ws.onmessage = e => {
      const add = new Uint8Array(e.data), all = new Uint8Array(buf.length + add.length); all.set(buf); all.set(add, buf.length); buf = all;
      for (;;) {
        let i = 1, len = 0, mul = 1, b; if (buf.length < 2) return;
        do { if (i >= buf.length) return; b = buf[i++]; len += (b & 127) * mul; mul *= 128; } while (b & 128 && i < 5);
        if (len > 60000) { ws.close(); return; }
        if (buf.length < i + len) return;
        this.read(ws, buf[0] >> 4, buf.subarray(i, i + len)); buf = buf.slice(i + len);
      }
    };
    ws.onclose = () => { clearTimeout(slow); clearInterval(this.ping); this.up = false; if (!this.dead) { this.on.change(); setTimeout(() => this.open(), Math.min(20000, 1500 * 2 ** this.tries++)); } };
  }
  read(ws, type, d) {
    if (type === 2) { if (d[1] !== 0) return ws.close(); ws.send(packet(0x82, [0, 1], [...str(this.topic + '/+'), 0])); this.ping = setInterval(() => { if (ws.readyState === 1) ws.send(packet(0xc0, [])); }, 25000); }
    else if (type === 9) { if (d[2] === 128) return ws.close(); this.up = true; this.tries = 0; this.on.change(); }
    else if (type === 3) { const n = d[0] << 8 | d[1], from = dec.decode(d.subarray(2, 2 + n)).split('/').pop(); if (from !== this.me && d.length < 12000) { try { this.on.message(from, JSON.parse(dec.decode(d.subarray(2 + n)))); } catch { /* 깨진 메시지는 버린다 */ } } }
  }
  send(bytes) { if (this.up && this.ws.readyState === 1 && this.ws.bufferedAmount < 60000) this.ws.send(packet(0x30, str(this.topic + '/' + this.me), bytes)); }
  close() { this.dead = true; clearInterval(this.ping); try { this.ws?.close(); } catch { /* 이미 닫혔다 */ } }
}

// 방. presence 로 내 상태를 알리고 onPeers 로 모두의 상태를 받는다
export function join(name) {
  const me = Math.random().toString(36).slice(2, 12), mine = {}, peers = new Map(), topic = 'udhall/v1/' + name;
  let seq = Date.now(), full = false, pose = false, timer = 0, lastSent = 0, heard = null, lost = null, gone = false, downAt = 0;
  const push = body => { const b = enc.encode(JSON.stringify({ s: ++seq, h: document.hidden ? 1 : 0, ...body })); links.forEach(l => l.send(b)); lastSent = Date.now(); };
  const flush = () => { timer = 0; if (gone) return; if (full) push({ f: mine }); else if (pose) push({ d: mine.pose }); full = pose = false; };
  const soon = () => { if (!timer) timer = setTimeout(flush, Math.max(0, 90 - (Date.now() - lastSent))); };
  const tell = () => heard?.({ peers: [{ peer: me, presence: mine, sameTab: true }, ...[...peers].filter(([, p]) => p.data).map(([peer, p]) => ({ peer, presence: p.data, sameTab: false }))] });
  let ready, fail; const opened = new Promise((r, f) => { ready = r; fail = f; });
  const on = {
    change() {
      if (gone) return; const up = links.some(l => l.up);
      if (up) { downAt = 0; full = true; soon(); ready(room); } else if (!downAt) downAt = Date.now();
    },
    message(from, m) {
      if (gone || !m || typeof m !== 'object') return;
      let p = peers.get(from);
      if (m.cut) { if (p) { p.hidden = false; p.at = Math.min(p.at, Date.now() - 14000); } return; } // 다른 서버로는 살아 있을 수 있으니 6초만 더 기다린다
      if (!Number.isFinite(m.s)) return;
      if (m.bye) { if (p) { peers.delete(from); tell(); } return; }
      if (!p) { if (peers.size > 7) return; p = { seq: 0, data: null }; peers.set(from, p); full = true; soon(); }
      if (m.s <= p.seq) return; p.seq = m.s; p.at = Date.now(); p.hidden = !!m.h;
      if (m.f && typeof m.f === 'object') p.data = m.f; else if (p.data && m.d) p.data = { ...p.data, pose: m.d }; else return;
      tell();
    },
  };
  const links = SERVERS.map(u => new Link(u, topic, me, on));
  const beat = setInterval(() => {
    const now = Date.now(); if (now - lastSent > 2500) { full = true; soon(); }
    let out = false; for (const [k, p] of peers) if (now - p.at > (p.hidden ? 300000 : 20000)) { peers.delete(k); out = true; } if (out) tell();
    if (downAt && now - downAt > 12000) { downAt = now + 1e9; lost?.(); }
  }, 1000);
  const bye = () => { if (!gone) push({ bye: 1 }); }, hide = () => { full = true; flush(); };
  addEventListener('pagehide', bye); document.addEventListener('visibilitychange', hide);
  const room = {
    async presence(patch) { for (const k in patch) { if (patch[k] === null) delete mine[k]; else mine[k] = patch[k]; if (k === 'pose') pose = true; else full = true; } soon(); },
    onPeers(cb, off) { heard = cb; lost = off; setTimeout(tell); return () => { heard = lost = null; }; },
    async leave() { bye(); gone = true; clearInterval(beat); clearTimeout(timer); removeEventListener('pagehide', bye); document.removeEventListener('visibilitychange', hide); setTimeout(() => links.forEach(l => l.close()), 300); },
  };
  setTimeout(() => { if (!links.some(l => l.up)) { room.leave(); fail(new Error('relay')); } }, 14000);
  return opened;
}
