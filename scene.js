// 3D 당구장. 물리 좌표 (x, y, z) 를 화면 좌표 (x, 바닥높이+z, -y) 로 옮겨 그린다.
import { T, BED, pos, std, paint, mesh, box, rnd } from './kit.js';
import { Person, makeCue, aimCue, UP } from './person.js';
import { DEFAULT } from './looks.js';
import { TABLES, HALF_L, HALF_W } from './physics.js';

export { BED, pos };
const BACK = 0.0533, RAIL = 0.105; // 쿠션 폭, 나무 레일 폭
export const EDGE = BACK + RAIL;
// 소파 자리 둘. 탁자와 소파의 z 는 같은 기준이다
export const SEAT_Z = [0.26, -0.26];
export const seatAt = i => ({ x: -4.12, y: 0.3 - SEAT_Z[i], bowl: new T.Vector3(-3.43, 0.55, -0.3 + SEAT_Z[i]) });
const ROOM = { x0: -4.7, x1: 4.7, z0: -2.9, z1: 6.2, h: 2.75 };
const FONT = '"Gothic A1","Malgun Gothic",sans-serif';

const woodTex = (base, dark, repeat) => paint(512, 256, (c, w, h) => {
  c.fillStyle = base; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 90; i++) {
    c.strokeStyle = dark; c.globalAlpha = rnd(0.05, 0.3); c.lineWidth = rnd(0.5, 2.2);
    const y = rnd(0, h), k = rnd(1, 7), f = rnd(0.004, 0.015);
    c.beginPath(); for (let x = 0; x <= w; x += 16) c.lineTo(x, y + Math.sin(x * f + i) * k); c.stroke();
  }
}, repeat);
const clothTex = color => paint(256, 256, (c, w, h) => {
  c.fillStyle = color; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 9000; i++) { c.fillStyle = Math.random() < 0.5 ? '#ffffff0b' : '#0000000d'; c.fillRect(rnd(0, w), rnd(0, h), 1, rnd(1, 3)); }
}, [7, 3.5]);

// ---------- 공 ----------
const POOL = ['#f5efdf', '#f3bd14', '#1746a8', '#cf2a22', '#53278a', '#ec7013', '#116b41', '#7e1a2a', '#131216'];
export const poolColor = id => POOL[id > 8 ? id - 8 : id];
const CAROM = ['#f7f2e4', '#f2b90f', '#c51f1c', '#c51f1c'];
function ballTexture(game, id) {
  return paint(512, 256, (c, w, h) => {
    const spot = (u, v, r, fill) => { const y = v * h, k = 1 / Math.max(0.2, Math.sin(v * Math.PI)); c.fillStyle = fill; for (const x of [u * w, u * w - w, u * w + w]) { c.beginPath(); c.ellipse(x, y, r * k, r, 0, 0, 7); c.fill(); } };
    if (game !== 'pool' || id === 0) {
      c.fillStyle = game !== 'pool' ? CAROM[id] : POOL[0]; c.fillRect(0, 0, w, h);
      const dot = game !== 'pool' && id >= 2 ? '#f0a59b' : '#c02420';
      for (const u of [0, 0.25, 0.5, 0.75]) spot(u, 0.5, 9, dot);
      c.fillStyle = dot; c.fillRect(0, 0, w, 8); c.fillRect(0, h - 8, w, 8);
      return;
    }
    c.fillStyle = id > 8 ? POOL[0] : poolColor(id); c.fillRect(0, 0, w, h);
    if (id > 8) { c.fillStyle = poolColor(id); c.fillRect(0, h * 0.27, w, h * 0.46); }
    for (const u of [0.25, 0.75]) {
      spot(u, 0.5, 31, POOL[0]);
      c.fillStyle = '#111'; c.font = '700 40px Arial,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(id, u * w, h / 2 + 3);
      if (id === 6 || id === 9) c.fillRect(u * w - 11, h / 2 + 20, 22, 3);
    }
  });
}

// ---------- 당구대 ----------
function outline(t, inward) {
  // 포켓 자리를 원호로 파낸 테두리. inward 면 천, 아니면 나무 레일의 안쪽
  const X = HALF_L + BACK, Y = HALF_W + BACK, pts = [];
  if (!t.pockets.length) return [[-X, -Y], [X, -Y], [X, Y], [-X, Y]];
  const arc = (p, r, a0, a1) => { for (let i = 0; i <= 14; i++) { const a = a0 + (a1 - a0) * i / 14; pts.push([p.x + Math.cos(a) * r, p.y + Math.sin(a) * r]); } };
  const find = (sx, sy) => t.pockets.find(p => Math.sign(Math.round(p.x * 10)) === sx && Math.sign(p.y) === sy);
  const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a <= -Math.PI) a += 2 * Math.PI; return a; };
  const corner = (sx, sy, first) => {
    const p = find(sx, sy), r = 0.055, dx = Math.sqrt(r * r - (Y - Math.abs(p.y)) ** 2), dy = Math.sqrt(r * r - (X - Math.abs(p.x)) ** 2);
    const A = Math.atan2(sy * (Y - Math.abs(p.y)), -sx * dx), B = Math.atan2(-sy * dy, sx * (X - Math.abs(p.x)));
    const [s, e] = first === 'y' ? [A, B] : [B, A];
    const mid = inward ? Math.atan2(-sy, -sx) : Math.atan2(sy, sx);
    arc(p, r, mid + wrap(s - mid), mid + wrap(e - mid));
  };
  const side = sy => {
    const p = find(0, sy), r = 0.053, h = Y - Math.abs(p.y), dx = Math.sqrt(r * r - h * h), mid = (inward ? -sy : sy) * Math.PI / 2;
    const l = Math.atan2(sy * h, -dx), q = Math.atan2(sy * h, dx), [s, e] = sy < 0 ? [l, q] : [q, l];
    arc(p, r, mid + wrap(s - mid), mid + wrap(e - mid));
  };
  corner(-1, -1, 'x'); side(-1); corner(1, -1, 'y'); corner(1, 1, 'x'); side(1); corner(-1, 1, 'y');
  return pts;
}
const shape = pts => new T.Shape(pts.map(p => new T.Vector2(...p)));
function rounded(X, Y, r) {
  const s = new T.Shape();
  s.moveTo(-X + r, -Y); s.lineTo(X - r, -Y); s.absarc(X - r, -Y + r, r, -Math.PI / 2, 0); s.lineTo(X, Y - r); s.absarc(X - r, Y - r, r, 0, Math.PI / 2);
  s.lineTo(-X + r, Y); s.absarc(-X + r, Y - r, r, Math.PI / 2, Math.PI); s.lineTo(-X, -Y + r); s.absarc(-X + r, -Y + r, r, Math.PI, Math.PI * 1.5);
  return s;
}
function makeTable(game) {
  const t = TABLES[game], g = new T.Group(), color = game !== 'pool' ? '#17764a' : '#1b6fa3';
  const cloth = std('#ffffff', 0.95, 0, { map: clothTex(color) }), edge = std(game !== 'pool' ? '#0f5a37' : '#14557f', 0.9);
  const wood = std('#ffffff', 0.35, 0, { map: woodTex(game !== 'pool' ? '#7a3f1f' : '#4a2616', '#2a120a', [1.5, 1.5]) });
  const dark = std('#3a1d10', 0.45);
  const flat = new T.Group(); flat.rotation.x = -Math.PI / 2; flat.position.y = BED; g.add(flat); // 이 안에서는 물리 좌표 그대로
  const bed = mesh(new T.ShapeGeometry(shape(outline(t, true)), 24), cloth, 0, 0, 0, false);
  flat.add(bed);
  const ring = rounded(HALF_L + EDGE, HALF_W + EDGE, 0.05);
  ring.holes.push(new T.Path(outline(t, false).reverse().map(p => new T.Vector2(...p))));
  flat.add(mesh(new T.ExtrudeGeometry(ring, { depth: 0.2, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2, curveSegments: 24 }), wood, 0, 0, -0.159));
  // 쿠션
  const v = [], quad = (a, b, c, d) => v.push(...a, ...b, ...c, ...a, ...c, ...d);
  const cx = HALF_L + BACK, cy = HALF_W + BACK, hi = t.nose + 0.004, lo = t.nose - 0.004, top = 0.043;
  for (const c of t.cushions) {
    const pool = c.length === 4, a = pool ? c[1] : c[0], b = pool ? c[2] : c[1];
    const horiz = Math.abs(a[1] - b[1]) < 1e-6, s = horiz ? Math.sign(a[1]) : Math.sign(a[0]);
    const A = pool ? c[0] : [Math.sign(a[0]) * cx, Math.sign(a[1]) * cy], B = pool ? c[3] : [Math.sign(b[0]) * cx, Math.sign(b[1]) * cy];
    const under = p => horiz ? [p[0], p[1] + s * 0.018] : [p[0] + s * 0.018, p[1]];
    quad([...a, hi], [...b, hi], [...B, top], [...A, top]);
    quad([...a, lo], [...b, lo], [...b, hi], [...a, hi]);
    quad([...under(a), 0], [...under(b), 0], [...b, lo], [...a, lo]);
    if (pool) { quad([...A, 0], [...under(a), 0], [...a, hi], [...A, top]); quad([...B, 0], [...under(b), 0], [...b, hi], [...B, top]); }
  }
  const cg = new T.BufferGeometry(); cg.setAttribute('position', new T.Float32BufferAttribute(v, 3)); cg.computeVertexNormals();
  edge.side = T.DoubleSide; edge.shadowSide = T.DoubleSide;
  flat.add(mesh(cg, edge));
  // 포켓
  const hole = std('#0b0807', 1, 0, { side: T.DoubleSide }), rim = std('#1c1512', 0.5);
  for (const p of t.pockets) {
    const r = Math.abs(p.x) < 0.1 ? 0.053 : 0.055;
    const c = mesh(new T.CylinderGeometry(r, r * 0.9, 0.19, 28, 1, true), hole, p.x, p.y, -0.055, false); c.rotation.x = Math.PI / 2; flat.add(c);
    flat.add(mesh(new T.CircleGeometry(r, 24), hole, p.x, p.y, -0.145, false));
    const out = Math.abs(p.x) < 0.1 ? Math.sign(p.y) * Math.PI / 2 : Math.atan2(p.y, p.x), span = Math.abs(p.x) < 0.1 ? 2.6 : 3.3;
    const tr = mesh(new T.TorusGeometry(r + 0.004, 0.007, 8, 24, span), rim, p.x, p.y, 0.046); tr.rotation.z = (Math.abs(p.x) < 0.1 ? out : Math.atan2(Math.sign(p.y), Math.sign(p.x))) - span / 2; flat.add(tr);
  }
  // 레일의 점과 경기면의 점
  const pearl = std('#f3ead4', 0.3), dg = new T.CircleGeometry(0.006, 12), off = BACK + RAIL * 0.55;
  for (let i = 1; i < 8; i++) if (game !== 'pool' || i !== 4) for (const s of [-1, 1]) flat.add(mesh(dg, pearl, -HALF_L + i * HALF_L / 4, s * (HALF_W + off), 0.0475, false));
  for (let i = 1; i < 4; i++) for (const s of [-1, 1]) flat.add(mesh(dg, pearl, s * (HALF_L + off), -HALF_W + i * HALF_W / 2, 0.0475, false));
  const spot = new T.MeshBasicMaterial({ color: '#dfeee6', transparent: true, opacity: 0.55 });
  for (const x of game !== 'pool' ? [-HALF_L / 2, 0, HALF_L / 2] : [HALF_L / 2]) flat.add(mesh(new T.CircleGeometry(0.006, 14), spot, x, 0, 0.0006, false));
  if (game === 'pool') flat.add(mesh(new T.PlaneGeometry(0.004, HALF_W * 2), spot, -HALF_L / 2, 0, 0.0005, false));
  // 몸통과 다리
  g.add(box(2 * HALF_L + 0.12, 0.2, 2 * HALF_W + 0.12, dark, 0, BED - 0.26, 0));
  g.add(box(2 * HALF_L - 0.1, 0.1, 2 * HALF_W - 0.1, dark, 0, BED - 0.38, 0));
  for (const x of [-0.95, 0.95]) for (const z of [-0.42, 0.42]) {
    g.add(mesh(new T.CylinderGeometry(0.085, 0.06, 0.44, 16), wood, x, 0.24, z));
    g.add(mesh(new T.CylinderGeometry(0.08, 0.09, 0.035, 16), std('#b08d4a', 0.3, 0.7), x, 0.018, z));
  }
  return g;
}

// ---------- 주판 점수판 ----------
const BEADS = 50, BR = 0.0165, BOARD_W = 2.35;
class Board {
  constructor() {
    this.group = new T.Group(); this.group.position.set(0, 1.72, ROOM.z0 + 0.06);
    const wood = std('#ffffff', 0.5, 0, { map: woodTex('#8a5128', '#3c1d0c', [2, 0.5]) }), face = std('#e9d9b4', 0.8);
    this.group.add(box(BOARD_W + 0.1, 0.56, 0.03, wood, 0, 0, -0.03), box(BOARD_W, 0.46, 0.01, face, 0, 0, -0.012));
    for (const y of [-0.255, 0.255]) this.group.add(box(BOARD_W + 0.12, 0.05, 0.075, wood, 0, y, 0));
    for (const x of [-1, 1]) this.group.add(box(0.05, 0.56, 0.075, wood, x * (BOARD_W / 2 + 0.035), 0, 0));
    this.canvas = document.createElement('canvas'); this.canvas.width = 2048; this.canvas.height = 400;
    this.tex = new T.CanvasTexture(this.canvas); this.tex.colorSpace = T.SRGBColorSpace; this.tex.anisotropy = 8;
    this.group.add(mesh(new T.PlaneGeometry(BOARD_W, 0.46), new T.MeshStandardMaterial({ map: this.tex, roughness: 0.8 }), 0, 0, -0.005, false));
    const geo = new T.CylinderGeometry(BR, BR, BR * 1.75, 16); geo.rotateZ(Math.PI / 2);
    this.rows = [0, 1].map(i => {
      const y = i ? -0.13 : 0.075;
      this.group.add(mesh(new T.CylinderGeometry(0.004, 0.004, BOARD_W, 8).rotateZ(Math.PI / 2), std('#b9b9b9', 0.3, 0.9), 0, y, 0.022));
      const im = new T.InstancedMesh(geo, std('#ffffff', 0.35), BEADS); im.castShadow = true;
      for (let k = 0; k < BEADS; k++) im.setColorAt(k, new T.Color(k % 10 < 5 ? '#f6f1e3' : '#f0701c'));
      this.group.add(im);
      return { im, y, x: new Array(BEADS).fill(null), left: 0 };
    });
    this.place(1);
  }
  // left 개는 왼쪽에 남고 나머지는 오른쪽으로 밀려 있다
  target(row, k) { const w = BR * 1.8; return k < row.left ? -BOARD_W / 2 + 0.02 + (k + 0.5) * w : BOARD_W / 2 - 0.02 - (BEADS - k - 0.5) * w; }
  place(k) {
    const m = new T.Matrix4();
    let moving = false;
    for (const r of this.rows) {
      for (let i = 0; i < BEADS; i++) {
        const t = this.target(r, i);
        if (r.x[i] === null) r.x[i] = t;
        r.x[i] += (t - r.x[i]) * k;
        if (Math.abs(t - r.x[i]) > 0.0005) moving = true;
        r.im.setMatrixAt(i, m.makeTranslation(r.x[i], r.y, 0.022));
      }
      r.im.instanceMatrix.needsUpdate = true;
    }
    return moving;
  }
  set(players) {
    const key = JSON.stringify(players); if (key === this.key) return; this.key = key;
    const c = this.canvas.getContext('2d'), w = 2048, h = 400;
    c.fillStyle = '#e9d9b4'; c.fillRect(0, 0, w, h); c.textBaseline = 'middle';
    players.forEach((p, i) => {
      this.rows[i].left = Math.max(0, Math.min(BEADS, p.left));
      const y = i ? 235 : 48;
      c.fillStyle = p.color; c.strokeStyle = '#5a3a1c'; c.lineWidth = 3; c.beginPath(); c.arc(40, y, 18, 0, 7); c.fill(); c.stroke();
      c.fillStyle = '#2b170b'; c.textAlign = 'left'; c.font = `700 40px ${FONT}`; c.fillText(p.name, 74, y + 2);
      c.textAlign = 'right'; c.fillText(p.text, w - 30, y + 2);
      if (p.now) { c.fillStyle = '#c8301c'; c.textAlign = 'center'; c.fillText('치는 중', w / 2, y + 2); }
    });
    this.tex.needsUpdate = true; this.live = true;
  }
  update(dt) { if (this.live) this.live = this.place(Math.min(1, dt * 7)); }
}

// ---------- 방 ----------
const sign = (w, h, W, H, draw) => new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({ map: paint(W, H, draw), roughness: 0.85 }));
function lines(c, list, x, y, step, font, color) { c.font = font; c.fillStyle = color; list.forEach((s, i) => c.fillText(s, x, y + i * step)); }

function makeRoom(game) {
  const g = new T.Group(), { x0, x1, z0, z1, h } = ROOM, W = x1 - x0, D = z1 - z0, cz = (z0 + z1) / 2;
  const floor = paint(512, 512, (c, w) => {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { c.fillStyle = (i + j) % 2 ? '#8d8376' : '#7b7166'; c.fillRect(i * 128, j * 128, 128, 128); }
    for (let i = 0; i < 6000; i++) { c.fillStyle = Math.random() < 0.5 ? '#ffffff12' : '#00000018'; c.fillRect(rnd(0, w), rnd(0, w), 2, 2); }
    c.strokeStyle = '#4f473f'; c.lineWidth = 2; for (let i = 0; i <= 4; i++) { c.strokeRect(i * 128, -5, 128, 600); c.strokeRect(-5, i * 128, 600, 128); }
  }, [W / 1.8, D / 1.8]);
  const fl = mesh(new T.PlaneGeometry(W, D), std('#ffffff', 0.55, 0, { map: floor }), 0, 0, cz, false); fl.rotation.x = -Math.PI / 2; g.add(fl);
  const up = std('#d9cfb4', 0.95), pan = std('#ffffff', 0.6, 0, { map: woodTex('#6d4426', '#2c1609', [6, 1]) }), trim = std('#3a2113', 0.5);
  const wall = (w, x, z, ry) => {
    const o = new T.Group(); o.position.set(x, 0, z); o.rotation.y = ry;
    o.add(mesh(new T.PlaneGeometry(w, h - 1), up, 0, 1 + (h - 1) / 2, 0, false), mesh(new T.PlaneGeometry(w, 1), pan, 0, 0.5, 0.004, false), box(w, 0.05, 0.03, trim, 0, 1, 0.012, false), box(w, 0.09, 0.025, trim, 0, 0.045, 0.012, false));
    g.add(o); return o;
  };
  const back = wall(W, 0, z0, 0), front = wall(W, 0, z1, Math.PI), left = wall(D, x0, cz, Math.PI / 2);
  wall(D, x1, cz, -Math.PI / 2);
  const roof = new T.Group(); g.add(roof); g.userData.roof = roof;
  const ce = mesh(new T.PlaneGeometry(W, D), std('#b9b2a2', 1), 0, h, cz, false); ce.rotation.x = Math.PI / 2; roof.add(ce);
  // 당구대 위 형광등
  const glow = new T.MeshBasicMaterial({ color: '#fff9ea' }), shade = std('#2d5a45', 0.5);
  for (const z of [0, 3.6]) {
    for (const s of [-0.75, 0.75]) {
      roof.add(box(1.25, 0.09, 0.42, shade, s, 2.16, z, false)); const p = mesh(new T.PlaneGeometry(1.2, 0.37), glow, s, 2.112, z, false); p.rotation.x = Math.PI / 2; roof.add(p);
      for (const q of [-0.5, 0.5]) roof.add(mesh(new T.CylinderGeometry(0.004, 0.004, h - 2.2, 6), trim, s + q, (h + 2.2) / 2, z, false));
    }
  }
  // 옆 당구대
  const other = makeTable(game !== 'pool' ? 'pool' : 'sagu'); other.position.set(0, 0, 3.6); g.add(other);
  // 벽에 붙은 것들
  const put = (wallG, m, x, y, z = 0.03) => { m.position.set(x, y, z); wallG.add(m); };
  put(back, sign(0.62, 0.86, 512, 720, (c, w, H) => {
    c.fillStyle = '#fbf7ea'; c.fillRect(0, 0, w, H); c.strokeStyle = '#1b4a8a'; c.lineWidth = 10; c.strokeRect(14, 14, w - 28, H - 28); c.textAlign = 'center';
    lines(c, ['이용 요금'], w / 2, 100, 0, `700 62px ${FONT}`, '#1b4a8a');
    lines(c, ['10분에 2,000원', '진 사람이 냅니다'], w / 2, 220, 74, `700 46px ${FONT}`, '#222');
    lines(c, ['300 이하 맛세이 금지', '당구대에 앉지 마세요', '초크는 제자리에'], w / 2, 440, 76, `700 40px ${FONT}`, '#b3261b');
  }), -2.2, 1.75);
  put(back, sign(0.6, 0.86, 512, 720, (c, w, H) => {
    c.fillStyle = '#d3231b'; c.fillRect(0, 0, w, H); c.fillStyle = '#ffdf4a'; c.fillRect(24, 24, w - 48, 170); c.textAlign = 'center';
    lines(c, ['북경반점'], w / 2, 140, 0, `700 96px ${FONT}`, '#b3150f');
    lines(c, ['짜장면   7,000', '짬뽕   8,000', '볶음밥   8,500'], w / 2, 310, 92, `700 52px ${FONT}`, '#fff');
    lines(c, ['당구장 배달 됩니다'], w / 2, 640, 0, `700 42px ${FONT}`, '#ffdf4a');
  }), 2.2, 1.75);
  put(left, sign(1.5, 1.1, 768, 560, (c, w, H) => { // 창밖
    const s = c.createLinearGradient(0, 0, 0, H); s.addColorStop(0, '#0d1730'); s.addColorStop(1, '#3a3350'); c.fillStyle = s; c.fillRect(0, 0, w, H);
    for (let i = 0; i < 9; i++) { const x = i * 90 - 20, y = rnd(150, 330); c.fillStyle = '#141726'; c.fillRect(x, y, 80, H); for (let k = 0; k < 26; k++) if (Math.random() < 0.45) { c.fillStyle = Math.random() < 0.8 ? '#f4cf7d' : '#a9d3ff'; c.fillRect(x + 10 + (k % 4) * 17, y + 14 + Math.floor(k / 4) * 32, 10, 15); } }
    c.save(); c.translate(w, 0); c.scale(-1, 1); c.textAlign = 'center'; c.font = `700 150px ${FONT}`; c.lineWidth = 8; c.strokeStyle = '#ffffff'; c.fillStyle = '#e03a2a'; c.strokeText('당구장', w / 2, 330); c.fillText('당구장', w / 2, 330); c.restore();
    c.strokeStyle = '#d8d4c8'; c.lineWidth = 22; c.strokeRect(0, 0, w, H); c.beginPath(); c.moveTo(w / 2, 0); c.lineTo(w / 2, H); c.stroke();
  }), 1.55, 1.7);
  // 시계
  const clock = new T.Group(); clock.position.set(1.75, 2.35, z0 + 0.03); g.add(clock);
  clock.add(mesh(new T.CylinderGeometry(0.17, 0.17, 0.03, 32).rotateX(Math.PI / 2), std('#f7f4ea', 0.6), 0, 0, 0, false), mesh(new T.TorusGeometry(0.17, 0.014, 8, 32), std('#22201d', 0.4), 0, 0, 0.012, false));
  for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, k = box(0.007, i % 3 ? 0.018 : 0.032, 0.003, trim, Math.sin(a) * 0.14, Math.cos(a) * 0.14, 0.017, false); k.rotation.z = -a; clock.add(k); }
  const hand = (l, w, col) => { const o = new T.Group(); o.add(box(w, l, 0.003, std(col), 0, l / 2, 0.021, false)); clock.add(o); return o; };
  g.userData.clock = [hand(0.085, 0.011, '#111'), hand(0.125, 0.007, '#111'), hand(0.13, 0.003, '#c22')];
  // 큐걸이
  const rackG = new T.Group(); rackG.position.set(x1 - 0.07, 0, -0.9); rackG.rotation.y = -Math.PI / 2; g.add(rackG);
  rackG.add(box(1.1, 0.07, 0.09, trim, 0, 0.3, 0), box(1.1, 0.06, 0.07, trim, 0, 1.45, 0));
  for (let i = 0; i < 8; i++) { const c = makeCue(['#241310', '#5a1c18', '#16324d'][i % 3]); c.position.set(-0.47 + i * 0.134, 1.76, 0.02); c.rotation.x = Math.PI; c.rotation.y = 0; aimCue(c, c.position.clone(), UP); rackG.add(c); }
  // 계산대와 사장님 자리
  const cnt = new T.Group(); cnt.position.set(3.75, 0, 4.6); g.add(cnt);
  cnt.add(box(0.55, 1.05, 2, pan, 0, 0.525, 0), box(0.65, 0.04, 2.1, trim, 0, 1.07, 0), box(0.34, 0.26, 0.4, std('#22252a', 0.4), 0, 1.22, 0.55), box(0.2, 0.08, 0.26, std('#b32a22', 0.5), 0.02, 1.13, -0.5));
  // 냉장고
  g.add(box(0.7, 1.85, 0.65, std('#c9322a', 0.4), 4.3, 0.925, 2.9)); const gl = mesh(new T.PlaneGeometry(0.54, 1.35), new T.MeshBasicMaterial({ map: paint(256, 640, (c, w, H) => { c.fillStyle = '#dfeffa'; c.fillRect(0, 0, w, H); for (let r = 0; r < 5; r++) { c.fillStyle = '#8fa3b0'; c.fillRect(0, r * 128 + 118, w, 8); for (let k = 0; k < 7; k++) { c.fillStyle = ['#c8201c', '#1f8a3b', '#f0a51b', '#24509e', '#eeeeee'][(r + k) % 5]; c.beginPath(); c.roundRect(8 + k * 35, r * 128 + 34, 26, 84, 7); c.fill(); } } }) }), 3.94, 1.0, 2.9, false); gl.rotation.y = -Math.PI / 2; g.add(gl);
  // 소파와 탁자
  const so = std('#6b2a22', 0.55), sofa = new T.Group(); sofa.position.set(-4.2, 0, -0.3); g.add(sofa);
  sofa.add(box(0.75, 0.3, 2.1, so, 0, 0.27, 0), box(0.2, 0.55, 2.1, so, -0.32, 0.6, 0)); for (const z of [-1, 1]) sofa.add(box(0.75, 0.2, 0.14, so, 0, 0.5, z)); for (const z of [-0.5, 0.5]) sofa.add(box(0.58, 0.09, 0.93, std('#7d342a', 0.6), 0.06, 0.45, z));
  const tb = new T.Group(); tb.position.set(-3.35, 0, -0.3); g.add(tb); g.userData.side = tb;
  tb.add(box(0.55, 0.035, 1.05, std('#ffffff', 0.35, 0, { map: woodTex('#a56d3c', '#4b2810') }), 0, 0.5, 0)); for (const x of [-0.22, 0.22]) for (const z of [-0.46, 0.46]) tb.add(mesh(new T.CylinderGeometry(0.014, 0.014, 0.49, 8), std('#30302f', 0.4, 0.7), x, 0.245, z));
  tb.add(mesh(new T.CylinderGeometry(0.065, 0.055, 0.028, 20), std('#8fa9b5', 0.15, 0.1), 0.12, 0.533, 0)); tb.add(mesh(new T.CylinderGeometry(0.052, 0.05, 0.01, 20), std('#4b4742', 1), 0.12, 0.545, 0));
  // 문. 경첩은 한쪽 끝에 있고 열면 어두운 복도가 보인다
  const hallway = mesh(new T.PlaneGeometry(1, 2.1), new T.MeshBasicMaterial({ color: '#0d0b0a' }), -3, 1.05, z1 - 0.012, false); hallway.rotation.y = Math.PI; g.add(hallway);
  const door = new T.Group(); door.position.set(-2.5, 0, z1 - 0.03); door.rotation.y = Math.PI; g.add(door); g.userData.door = door;
  door.add(box(1, 2.1, 0.05, std('#4d6d63', 0.5), 0.5, 1.05, 0), box(0.62, 0.8, 0.06, std('#c9dfe2', 0.1), 0.5, 1.45, 0), mesh(new T.SphereGeometry(0.03, 12, 10), std('#c0a050', 0.3, 0.8), 0.9, 1, 0.05));
  put(front, sign(1.5, 0.42, 1024, 290, (c, w, H) => { c.fillStyle = '#123c78'; c.fillRect(0, 0, w, H); c.textAlign = 'center'; lines(c, ['국제식 대대 완비'], w / 2, 185, 0, `700 116px ${FONT}`, '#fff'); }), 0, 2.1);
  return g;
}

// ---------- 짜장면 ----------
export const MENU = { jajang: { name: '짜장면', color: '#2a120a', price: 7000 }, jjamppong: { name: '짬뽕', color: '#c23612', price: 8000 }, rice: { name: '볶음밥', color: '#d9a94a', price: 8500 } };
function makeBowl(kind) {
  const g = new T.Group(), rice = kind === 'rice', col = MENU[kind].color;
  const prof = [[0.045, 0], [0.05, 0.008], [0.085, 0.035], [0.1, 0.07], [0.097, 0.07], [0.08, 0.037], [0, 0.014]].map(p => new T.Vector2(...p));
  g.add(mesh(new T.LatheGeometry(prof, 36), std('#f1f3ee', 0.25, 0, { side: T.DoubleSide })));
  const food = new T.Group(); food.position.y = 0.045; g.add(food);
  if (kind !== 'rice') for (let i = 0; i < 16; i++) { const t = mesh(new T.TorusGeometry(rnd(0.018, 0.058), 0.0035, 6, 26, rnd(3, 6.2)), std(kind === 'jajang' && i % 3 ? '#4a2412' : '#e6c17a', 0.35), rnd(-0.02, 0.02), rnd(-0.004, 0.012), rnd(-0.02, 0.02)); t.rotation.set(Math.PI / 2 + rnd(-0.25, 0.25), rnd(-0.2, 0.2), rnd(0, 6)); food.add(t); }
  food.add(mesh(new T.CylinderGeometry(0.086, 0.07, 0.016, 28), std(col, 0.3), 0, -0.004, 0));
  for (let i = 0; i < (rice ? 70 : 20); i++) food.add(mesh(new T.BoxGeometry(0.009, 0.007, 0.009), std(rice ? ['#f5e3b0', '#e8b13c', '#5a9a3c', '#e2703a'][i % 4] : ['#3f7a2c', '#5a2c14', '#c98a5a'][i % 3], 0.5), Math.cos(i * 2.4) * Math.sqrt(i / (rice ? 70 : 20)) * 0.066, rnd(0.008, rice ? 0.025 : 0.016), Math.sin(i * 2.4) * Math.sqrt(i / (rice ? 70 : 20)) * 0.066));
  const st = std('#c9a26a', 0.7), sticks = new T.Group(); g.userData.sticks = sticks; g.add(sticks);
  for (const s of [-0.006, 0.006]) { const c = mesh(new T.CylinderGeometry(0.0022, 0.0032, 0.21, 6), st, -0.125 + s, 0.004, 0); c.rotation.set(Math.PI / 2, 0, 0.05); sticks.add(c); }
  const dish = new T.Group(); dish.position.set(0.17, 0, 0.02); g.add(dish); g.userData.dish = dish;
  dish.add(mesh(new T.CylinderGeometry(0.045, 0.03, 0.014, 20), std('#f1f3ee', 0.3), 0, 0.007, 0)); for (let i = 0; i < 4; i++) dish.add(mesh(new T.CylinderGeometry(0.017, 0.017, 0.004, 14, 1, false, 0, Math.PI), std('#f5d21f', 0.4), -0.016 + i * 0.011, 0.018 + i * 0.002, 0));
  g.userData.food = food;
  return g;
}

// ---------- 전체 ----------
export function createHall(canvas) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  const scene = new T.Scene(); scene.background = new T.Color('#17110d');
  const camera = new T.PerspectiveCamera(60, 1, 0.03, 40); scene.add(camera);
  { // 공에 비치는 형광등
    const e = new T.Scene(); e.background = new T.Color('#3a2f25');
    for (const [x, z] of [[-0.8, 0], [0.8, 0], [0, 5]]) { const p = mesh(new T.BoxGeometry(1.3, 0.05, 0.45), new T.MeshBasicMaterial({ color: new T.Color(14, 13.4, 12) }), x, 1.6, z); e.add(p); }
    const f = mesh(new T.PlaneGeometry(6, 6), new T.MeshBasicMaterial({ color: '#2c5a45' }), 0, -1, 0); f.rotation.x = -Math.PI / 2; e.add(f);
    const pm = new T.PMREMGenerator(renderer); scene.environment = pm.fromScene(e, 0.01).texture; scene.environmentIntensity = 0.55; pm.dispose();
  }
  scene.add(new T.HemisphereLight('#fff3dc', '#5b4632', 0.8));
  const key = new T.SpotLight('#fff4dc', 10.5, 7, 1.12, 0.7, 1.6); key.position.set(0, 2.55, 0.12); key.target.position.set(0, 0, 0);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.camera.near = 0.6; key.shadow.camera.far = 4; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.006; key.shadow.radius = 5; scene.add(key, key.target);
  const second = new T.PointLight('#fff0d2', 7, 8, 1.7); second.position.set(0, 2, 3.6); scene.add(second);
  const wallL = new T.PointLight('#ffe9c4', 3.2, 5, 1.5); wallL.position.set(0, 2.2, -1.5); scene.add(wallL);

  const plain = { shirt: '#e9e4d8', pants: '#2b2a2e', hair: '#17110e' }, looks = DEFAULT.map(v => [...v]), actors = [];
  const people = looks.map(v => { const p = new Person(plain); p.dress(v); return p; });
  const boss = new Person({ shirt: '#7c8a5c', vest: '#5d4630', pants: '#444', hair: '#6d6964', noCue: true }); boss.x = 4.35; boss.y = -4.6; boss.yaw = Math.PI;
  const rider = new Person({ shirt: '#f4f2ea', pants: '#26374f', hair: '#c9291f', noCue: true, helmet: true, box: true }); rider.x = -3; rider.y = -6; rider.yaw = Math.PI / 2; rider.root.visible = false;
  // 리플레이에서 친 사람 대신 움직이는 배우. 처음 볼 때 만든다
  function actor(i) { if (!actors[i]) { actors[i] = new Person(plain); scene.add(actors[i].root); } if (looks[i]) actors[i].dress(looks[i]); return actors[i]; }
  function setLook(i, v) { looks[i] = v; people[i].dress(v); }
  // 꾸미기 화면에 서 있는 사람. 2번 배우 자리를 쓴다
  const spot = new T.SpotLight('#fff1da', 0, 6, 0.6, 0.8, 1.2); spot.position.set(1.7, 2.35, 0.9); spot.target.position.set(3.1, 0.9, -0.2); scene.add(spot, spot.target);
  function model(v) { const p = actor(2); p.root.visible = !!v; spot.intensity = v ? 9 : 0; if (v) { p.x = 3.1; p.y = 0.2; p.dress(v); } return p; }
  people.forEach(p => scene.add(p.root)); scene.add(boss.root, rider.root);
  const board = new Board(); scene.add(board.group);

  // 조준선
  const ribbonMat = new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8, depthWrite: false });
  const ribbons = [0, 1, 2].map(i => { const m = new T.Mesh(new T.BufferGeometry(), ribbonMat.clone()); m.material.opacity = [0.85, 0.8, 0.4][i]; m.frustumCulled = false; scene.add(m); return m; });
  const ghost = new T.Mesh(new T.RingGeometry(0.93, 1, 40), ribbonMat.clone()); ghost.rotation.x = -Math.PI / 2; ghost.visible = false; scene.add(ghost);
  const mark = new T.Mesh(new T.RingGeometry(1.25, 1.45, 40), new T.MeshBasicMaterial({ color: '#ffd12e', transparent: true, opacity: 0.9, depthWrite: false })); mark.rotation.x = -Math.PI / 2; mark.visible = false; scene.add(mark);
  function ribbon(m, pts, w = 0.0045) {
    m.visible = pts.length > 1; if (!m.visible) return;
    const v = [], idx = [];
    pts.forEach((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l * w / 2, ny = dx / l * w / 2;
      v.push(p[0] + nx, BED + 0.0014, -p[1] - ny, p[0] - nx, BED + 0.0014, -p[1] + ny);
      if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
    });
    m.geometry.dispose(); m.geometry = new T.BufferGeometry(); m.geometry.setAttribute('position', new T.Float32BufferAttribute(v, 3)); m.geometry.setIndex(idx); m.material.side = T.DoubleSide;
  }

  let table = null, room = null, balls = new Map(), game = '';
  const ballGeo = new T.SphereGeometry(1, 40, 28), sinks = [];
  function setGame(name, list) {
    if (name !== game) {
      game = name;
      for (const o of [table, room]) if (o) scene.remove(o);
      scene.add(table = makeTable(name)); scene.add(room = makeRoom(name));
      for (const m of balls.values()) scene.remove(m); balls = new Map();
      for (const b of list) {
        const m = mesh(ballGeo, new T.MeshPhysicalMaterial({ map: ballTexture(name, b.id), roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.04 })); m.scale.setScalar(TABLES[name].R); m.quaternion.random(); scene.add(m); balls.set(b.id, m);
      }
    }
    sinks.length = 0; placeBalls(list);
  }
  const q = new T.Quaternion(), ax = new T.Vector3();
  function placeBalls(list, dt = 0) {
    for (const b of list) {
      const m = balls.get(b.id);
      if (b.on) {
        m.visible = true; m.position.set(b.x, BED + b.z, -b.y);
        if (dt) { ax.set(b.wx, b.wz, -b.wy); const w = ax.length(); if (w > 0.01) m.quaternion.premultiply(q.setFromAxisAngle(ax.divideScalar(w), w * dt)); }
      } else if (!sinks.some(s => s.m === m)) m.visible = false;
    }
  }
  // 리플레이용으로 공들의 자리와 방향을 적어 두고 다시 놓는다
  function snap() { return [...balls].map(([id, m]) => ({ id, on: m.visible, p: m.position.clone(), q: m.quaternion.clone() })); }
  function unsnap(a, b, k) { a.forEach((o, i) => { const m = balls.get(o.id), n = b[i]; if (!m) return; m.visible = o.on; m.position.lerpVectors(o.p, n.p, k); m.quaternion.slerpQuaternions(o.q, n.q, k); }); }
  function sink(b, p) { sinks.push({ m: balls.get(b.id), vx: b.vx * 0.4, vz: -b.vy * 0.4, vy: 0, t: 0, p }); }

  // 연기
  const puffTex = paint(64, 64, c => { const r = c.createRadialGradient(32, 32, 2, 32, 32, 31); r.addColorStop(0, '#ffffffaa'); r.addColorStop(1, '#ffffff00'); c.fillStyle = r; c.fillRect(0, 0, 64, 64); });
  const puffs = [];
  function puff(at, dir, n = 1, size = 0.03) {
    for (let i = 0; i < n && puffs.length < 90; i++) {
      const s = new T.Sprite(new T.SpriteMaterial({ map: puffTex, color: '#d8d6d0', transparent: true, opacity: 0.3, depthWrite: false })); s.position.copy(at); scene.add(s);
      puffs.push({ s, v: dir.clone().multiplyScalar(rnd(0.3, 0.8)).add(new T.Vector3(rnd(-0.05, 0.05), rnd(0.04, 0.12), rnd(-0.05, 0.05))), t: 0, life: rnd(2, 4), size });
    }
  }
  // 음식은 소파 앞 탁자에 놓인다. 자리마다 한 그릇씩
  const bowls = [null, null], swell = [1, 1];
  function serve(i, kind) { clearFood(i); const o = bowls[i] = makeBowl(kind); swell[i] = 1; o.position.set(-0.08, 0.518, SEAT_Z[i]); room.userData.side.add(o); }
  function eat(i, left, puffed = 1) { const o = bowls[i]; if (!o) return; const f = o.userData.food; swell[i] = puffed; f.scale.set((0.5 + left * 0.5) * puffed, Math.max(0.05, left) * puffed ** 3, (0.5 + left * 0.5) * puffed); f.position.y = 0.02 + left * 0.025; f.visible = left > 0; }
  function sticks(i, v) { if (bowls[i]) bowls[i].userData.sticks.visible = v; }
  function clearFood(i) { bowls[i]?.removeFromParent(); bowls[i] = null; }

  let W = 1, H = 1;
  function resize(w, h) {
    W = w; H = h; renderer.setPixelRatio(Math.min(w < 700 ? 2 : 1.75, devicePixelRatio || 1)); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  const ray = new T.Raycaster(), ndc = new T.Vector2();
  function pickTable(px, py, z = 0) { // 화면의 점이 당구대 어디인지
    ndc.set(px / W * 2 - 1, 1 - py / H * 2); ray.setFromCamera(ndc, camera);
    const o = ray.ray.origin, d = ray.ray.direction, k = (BED + z - o.y) / d.y;
    return k > 0 ? { x: o.x + d.x * k, y: -(o.z + d.z * k) } : null;
  }
  function screen(v) { const p = v.clone().project(camera); return { x: (p.x + 1) / 2 * W, y: (1 - p.y) / 2 * H, seen: p.z < 1 }; }

  function update(dt) {
    for (let i = sinks.length - 1; i >= 0; i--) {
      const s = sinks[i], p = s.m.position; s.t += dt; s.vy -= 9.8 * dt;
      p.x += s.vx * dt; p.z += s.vz * dt; p.y += s.vy * dt;
      const dx = p.x - s.p.x, dz = p.z + s.p.y, d = Math.hypot(dx, dz), lim = 0.024; if (d > lim) { p.x = s.p.x + dx / d * lim; p.z = -s.p.y + dz / d * lim; }
      if (s.t > 0.35) { s.m.visible = false; sinks.splice(i, 1); }
    }
    for (let i = puffs.length - 1; i >= 0; i--) {
      const o = puffs[i]; o.t += dt; const k = o.t / o.life; o.s.position.addScaledVector(o.v, dt); o.v.multiplyScalar(1 - dt * 0.9); o.v.y += dt * 0.03; o.s.scale.setScalar(o.size + k * 0.3); o.s.material.opacity = 0.28 * (1 - k);
      if (k >= 1) { scene.remove(o.s); o.s.material.dispose(); puffs.splice(i, 1); }
    }
    for (const p of [...people, boss, rider, ...actors.filter(a => a?.root.visible)]) if (p !== rider || p.root.visible) p.update(dt); // 안 보일 때도 자세는 이어 간다
    board.update(dt);
    if (room) { const d = new Date(), s = d.getSeconds(), m = d.getMinutes() + s / 60, [a, b, c] = room.userData.clock; a.rotation.z = -(d.getHours() % 12 + m / 60) * Math.PI / 6; b.rotation.z = -m * Math.PI / 30; c.rotation.z = -s * Math.PI / 30; }
  }
  return {
    T, scene, camera, renderer, people, boss, rider, board, setGame, placeBalls, snap, unsnap, actor, setLook, model, sink, sinking: () => sinks.length > 0, puff, serve, eat, sticks, clearFood, resize, pickTable, screen, update,
    ribbon: (i, pts, w) => ribbon(ribbons[i], pts, w), color: (i, c) => ribbons[i].material.color.set(c),
    ghost(p, r) { ghost.visible = !!p; if (p) { ghost.position.set(p[0], BED + 0.0016, -p[1]); ghost.scale.setScalar(r); } },
    mark(b, r) { mark.visible = !!b; if (b) { mark.position.set(b.x, BED + 0.0018, -b.y); mark.scale.setScalar(r); } },
    lower() { const k = renderer.getPixelRatio(); if (k > 1) { renderer.setPixelRatio(Math.max(1, k * 0.75)); renderer.setSize(W, H, false); } else if (key.shadow.mapSize.x > 1024) { key.shadow.mapSize.set(1024, 1024); key.shadow.map?.dispose(); key.shadow.map = null; } },
    door(k) { room.userData.door.rotation.y = Math.PI - k * 1.5; },
    roof(v) { room.userData.roof.visible = v; }, render() { renderer.render(scene, camera); },
  };
}
