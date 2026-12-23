// 사람. 엉덩이, 가슴, 머리, 손, 발의 자리를 정하면 팔꿈치와 무릎은 길이에 맞춰 계산한다.
import { T, BED, std, mesh, box, paint } from './kit.js';
import { readLook } from './looks.js';

export const UP = new T.Vector3(0, 1, 0);
export const CUE_LEN = 1.42;
const V3 = (x, y, z) => new T.Vector3(x, y, z);
const lerp = (a, b, k) => a + (b - a) * k, sat = v => Math.max(0, Math.min(1, v)), ease = k => k * k * (3 - 2 * k);

export function makeCue(butt = '#241310') {
  const g = new T.Group(), paintM = g.userData.butt = std(butt, 0.25);
  const part = (y0, y1, r0, r1, mat) => g.add(mesh(new T.CylinderGeometry(r1, r0, y1 - y0, 14), mat, 0, (y0 + y1) / 2, 0));
  part(0, 0.006, 0.0058, 0.006, std('#3b78b8', 0.9)); part(0.006, 0.026, 0.006, 0.0062, std('#f6efdc', 0.4));
  part(0.026, 0.72, 0.0062, 0.0105, std('#dcb173', 0.35)); part(0.72, 0.735, 0.0106, 0.0107, std('#d8c48a', 0.25, 0.6));
  part(0.735, 1.0, 0.0107, 0.0128, paintM); part(1.0, 1.28, 0.0129, 0.0142, std('#2b2b30', 0.95)); part(1.28, 1.4, 0.0142, 0.0148, paintM); part(1.4, 1.42, 0.0148, 0.0135, std('#151515', 0.9));
  return g;
}
// 큐의 앞끝 자리와 앞쪽 방향
export function aimCue(cue, tip, dir) { cue.position.copy(tip); cue.quaternion.setFromUnitVectors(UP, dir.clone().negate()); }

function basis(o, x, y, z) { o.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z)); }

// 손. +z 가 손가락 쪽, +y 가 손등
class Hand {
  constructor(skin, left) {
    const g = this.g = new T.Group(), side = left ? -1 : 1;
    const palm = mesh(new T.SphereGeometry(0.042, 18, 14), skin); palm.scale.set(0.98, 0.42, 1.05); g.add(palm);
    const seg = (r, len) => { const m = mesh(new T.CapsuleGeometry(r, len, 5, 10), skin); m.rotation.x = Math.PI / 2; m.position.z = len / 2; return m; };
    this.fingers = [0, 1, 2, 3].map(i => {
      const a = new T.Group(), b = new T.Group(), c = new T.Group(), L = [0.026, 0.03, 0.028, 0.021][i];
      a.position.set(side * (0.027 - i * 0.018), 0.001, 0.034 + [0, 0.004, 0.002, -0.004][i]); a.add(seg(0.0088, L), b); b.position.z = L; b.add(seg(0.0082, L * 0.75), c); c.position.z = L * 0.75; c.add(seg(0.0075, L * 0.5));
      g.add(a); return { a, b, c, spread: side * (1.5 - i) * 0.1 };
    });
    const t = this.thumb = new T.Group(), t2 = this.thumb2 = new T.Group(); t.position.set(side * 0.03, -0.002, 0.002); t.add(seg(0.0105, 0.028), t2); t2.position.z = 0.028; t2.add(seg(0.0092, 0.022)); g.add(t);
    this.side = side; this.pose('rest');
  }
  pose(kind) {
    if (this.kind === kind) return; this.kind = kind;
    const [curl, bend, spread, ty, tx] = { rest: [0.35, 0.4, 0.4, 0.6, 0.3], grip: [1.05, 1.15, 0, 0.35, 1.0], bridge: [0.12, 0.32, 2.2, 0.75, -0.35], tripod: [0.95, 0.35, 1.6, 0.6, 0.6], pinch: [0.75, 0.75, 0, 0.1, 0.75], fist: [1.4, 1.5, 0, 0.2, 1.1], cig: [0.2, 0.25, 0.1, 0.4, 0.5] }[kind];
    this.fingers.forEach((f, i) => { const k = kind === 'pinch' && i > 1 ? 1.5 : kind === 'cig' && i > 1 ? 3.4 : 1; f.a.rotation.set(curl * k, f.spread * spread, 0, 'YXZ'); f.b.rotation.x = bend * (k > 2 ? 2.6 : k); f.c.rotation.x = bend * 0.6 * (k > 2 ? 2 : k); });
    this.thumb.rotation.set(tx, this.side * ty, 0, 'YXZ'); this.thumb2.rotation.x = kind === 'grip' || kind === 'fist' ? 0.7 : 0.15;
  }
  // 손가락 방향과 손등 방향으로 놓는다
  place(p, fwd, up) {
    const z = fwd.clone().normalize(), x = up.clone().cross(z).normalize(), y = z.clone().cross(x); this.g.position.copy(p); basis(this.g, x, y, z);
  }
  // 막대를 쥔다. p 는 막대 위의 점, axis 는 엄지 쪽 방향, along 은 팔이 뻗은 방향. 손목 자리를 돌려준다
  hold(p, axis, along) {
    const x = axis.clone().normalize().multiplyScalar(this.side), z = along.clone().addScaledVector(x, -along.dot(x)); if (z.lengthSq() < 1e-4) z.set(0, -1, 0); z.normalize();
    const y = z.clone().cross(x), c = p.clone().addScaledVector(y, 0.021).addScaledVector(z, -0.043); this.g.position.copy(c); basis(this.g, x, y, z); this.pose('grip');
    return c;
  }
  wrist() { return this.g.localToWorld(V3(0, 0, -0.035)); }
}

// 옷감 무늬. 원통의 u 는 0.5 가 앞, 0.25 와 0.75 가 옆이다
const weaves = new Map();
function weave(kind, color = '') {
  const key = kind + color; if (weaves.has(key)) return weaves.get(key);
  const t = paint(512, 256, (c, w, h) => {
    const X = u => u * w; c.fillStyle = color || '#fff'; c.fillRect(0, 0, w, h);
    if (kind === 'vest') { // 목 앞은 셔츠와 넥타이가 보인다
      c.fillStyle = '#e9e4d8'; c.beginPath(); c.moveTo(X(0.4), 0); c.lineTo(X(0.6), 0); c.lineTo(X(0.5), h * 0.5); c.fill();
      c.strokeStyle = '#00000055'; c.lineWidth = 3; c.beginPath(); c.moveTo(X(0.5), h * 0.5); c.lineTo(X(0.5), h); c.stroke(); c.fillStyle = '#d8c48a'; for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(X(0.51), h * (0.57 + i * 0.1), 4, 0, 7); c.fill(); }
    } else if (kind === 'track' || kind === 'zip') {
      c.fillStyle = color === '#e9e4d8' ? '#23364f' : '#f4f1e8';
      if (kind === 'zip') { c.fillRect(X(0.5) - 2, 0, 4, h); for (const u of [0.25, 0.75]) for (const d of [-9, 0, 9]) c.fillRect(X(u) + d - 2, 0, 5, h); } else for (const u of [0.25, 0.75]) for (const d of [-26, 0, 26]) c.fillRect(X(u) + d - 6, 0, 13, h);
    } else if (kind === 'tank') { // color 는 피부색. 어깨끈과 목둘레를 남긴다
      c.fillStyle = '#f4f1e6'; c.fillRect(0, h * 0.42, w, h); for (const u of [0.38, 0.62, 0.12, 0.88]) c.fillRect(X(u) - 17, 0, 34, h * 0.5);
      c.fillStyle = color; for (const u of [0.5, 0, 1]) { c.beginPath(); c.ellipse(X(u), h * 0.4, X(0.085), h * 0.16, 0, 0, 7); c.fill(); }
      c.fillStyle = '#0000000d'; for (let x = 0; x < w; x += 8) c.fillRect(x, h * 0.42, 3, h);
    } else if (kind === 'aloha') {
      for (let i = 0; i < 26; i++) { const x = (i * 137) % w, y = (i * 89) % h, s = 13 + i % 3 * 4; c.fillStyle = '#2f7d4a'; c.beginPath(); c.ellipse(x + s, y + s * 0.7, s * 1.1, s * 0.35, 0.6, 0, 7); c.fill(); c.fillStyle = ['#fff3d6', '#ffcf4a', '#ff8f6b'][i % 3]; for (let k = 0; k < 5; k++) { c.beginPath(); c.arc(x + Math.cos(k * 1.257) * s * 0.55, y + Math.sin(k * 1.257) * s * 0.55, s * 0.42, 0, 7); c.fill(); } c.fillStyle = '#b3261b'; c.beginPath(); c.arc(x, y, s * 0.25, 0, 7); c.fill(); }
    } else if (kind === 'camo') for (let i = 0; i < 90; i++) { c.fillStyle = ['#3d4a2c', '#7a6a45', '#23291c', '#8d8a60'][i % 4]; c.beginPath(); c.ellipse((i * 97) % w, (i * 61) % h, 14 + i % 5 * 6, 7 + i % 3 * 5, i, 0, 7); c.fill(); }
  });
  weaves.set(key, t); return t;
}
const wear = (m, color, map = null) => { m.color.set(map ? '#ffffff' : color); if (m.map !== map) { m.map = map; m.needsUpdate = true; } };

const TORSO = [[0.128, 0], [0.142, 0.08], [0.14, 0.25], [0.15, 0.45], [0.176, 0.68], [0.18, 0.82], [0.15, 0.93], [0.075, 1], [0, 1.005]];

export class Person {
  constructor({ shirt, vest, pants, hair, skin = '#dba583', butt, noCue, helmet, box: carries }) {
    this.root = new T.Group();
    const S = std(shirt, 0.85), V = std(vest || shirt, 0.8), P = std(pants, 0.9), K = std(skin, 0.6), H = std(hair, helmet ? 0.25 : 0.8), B = std('#16130f', 0.5), dark = std('#5b1f1c', 0.8), U = std(shirt, 0.85);
    this.cloth = { S, V, P, K, H, B, U };
    const add = o => { this.root.add(o); return o; };
    const cyl = (r0, r1, m) => add(mesh(new T.CylinderGeometry(r1, r0, 1, 18), m)), sph = (r, m) => add(mesh(new T.SphereGeometry(r, 20, 16), m));
    this.torso = add(mesh(new T.LatheGeometry(TORSO.map(p => new T.Vector2(...p)), 30), V));
    this.collar = add(mesh(new T.TorusGeometry(0.058, 0.014, 8, 20), S)); this.belt = add(mesh(new T.CylinderGeometry(0.137, 0.137, 0.035, 26), B));
    this.hipM = sph(0.142, P); this.neck = cyl(0.052, 0.048, K);
    this.legs = [0, 1].map(() => { const shoe = new T.Group(); add(shoe); const s = mesh(new T.CapsuleGeometry(0.045, 0.15, 6, 14), B); s.rotation.x = Math.PI / 2; s.scale.set(1, 1, 0.75); shoe.add(s, box(0.092, 0.016, 0.24, B, 0, -0.03, 0)); return { up: cyl(0.058, 0.088, P), low: cyl(0.046, 0.06, P), knee: sph(0.0605, P), seat: sph(0.0875, P), shoe }; });
    // 소매는 팔꿈치 위까지만 온다
    this.arms = [0, 1].map(i => { const h = new Hand(K, i === 0); add(h.g); return { sh: sph(0.064, S), up: cyl(0.045, 0.06, U), cuff: cyl(0.038, 0.042, K), el: sph(0.04, K), low: cyl(0.026, 0.0385, K), wr: sph(0.0265, K), hand: h }; });
    this.makeHead(K, H, dark, helmet); if (!helmet) this.setHair(0);
    this.cue = noCue ? new T.Group() : makeCue(butt); add(this.cue);
    // 손에 드는 것들
    const cig = this.cig = new T.Group(); cig.add(mesh(new T.CylinderGeometry(0.0039, 0.0039, 0.05, 10), std('#f7f4ec', 0.8), 0, 0.045, 0), mesh(new T.CylinderGeometry(0.0039, 0.0039, 0.022, 10), std('#d08a3e', 0.8), 0, 0.01, 0));
    this.ember = mesh(new T.SphereGeometry(0.0043, 10, 8), new T.MeshBasicMaterial({ color: '#ff5a14' }), 0, 0.071, 0, false); cig.add(this.ember); add(cig); cig.visible = false;
    this.chalk = add(box(0.022, 0.022, 0.022, std('#2f78bd', 0.95), 0, 0, 0)); this.chalk.visible = false;
    this.phone = add(box(0.07, 0.145, 0.009, std('#15161a', 0.2), 0, 0, 0)); this.phone.visible = false;
    const ck = this.sticks = new T.Group(), wood = std('#c9a26a', 0.7); for (const s of [-1, 1]) { const m = mesh(new T.CylinderGeometry(0.0032, 0.002, 0.21, 8), wood, s * 0.0055, 0, 0); m.rotation.z = s * -0.035; ck.add(m); } add(ck); ck.visible = false;
    this.noodle = new T.Group(); ck.add(this.noodle);
    if (carries) { const b = this.box = new T.Group(), st = std('#c4c8cc', 0.28, 0.8); b.add(box(0.26, 0.3, 0.36, st, 0, -0.22, 0), box(0.27, 0.012, 0.37, std('#8f9498', 0.3, 0.8), 0, -0.12, 0)); const h = mesh(new T.TorusGeometry(0.075, 0.008, 8, 20, Math.PI), st, 0, -0.07, 0); h.rotation.y = Math.PI / 2; b.add(h); add(b); }
    Object.assign(this, { x: 0, y: -1.4, yaw: Math.PI / 2, lean: 0, phase: 0, move: 0, aim: null, sit: 0, sitting: false, act: null, smoke: false, bowl: null, bite: 0, twist: 0, mood: 'plain', blink: 2, handsUp: 0, headPos: V3(0, 1.6, 0), prev: [null, null] });
  }
  makeHead(K, H, dark, helmet) {
    const h = this.head = new T.Group(); this.root.add(h); const put = (o, p = h) => { p.add(o); return o; };
    const skull = put(mesh(new T.SphereGeometry(0.105, 28, 22), K)); skull.scale.set(0.88, 1.16, 1); const jaw = put(mesh(new T.SphereGeometry(0.075, 20, 16), K, 0, -0.062, 0.008)); jaw.scale.set(0.95, 0.85, 0.97);
    const cap = put(mesh(new T.SphereGeometry(helmet ? 0.128 : 0.113, 28, 18, 0, 7, 0, 1.75), H)); cap.scale.set(0.94, 1.14, 1.05); cap.position.set(0, 0.016, -0.012); cap.rotation.x = -0.42;
    this.cap = cap; put(this.hairG = new T.Group()); put(this.faceG = new T.Group()); put(this.hatG = new T.Group());
    const nose = put(mesh(new T.ConeGeometry(0.0135, 0.036, 10), K, 0, -0.014, 0.106)); nose.rotation.x = -0.35;
    this.eyes = []; this.brows = [];
    for (const s of [-1, 1]) {
      const e = put(new T.Group()); e.position.set(s * 0.036, 0.016, 0.086); put(mesh(new T.SphereGeometry(0.0145, 14, 12), std('#f8f5ee', 0.3), 0, 0, 0, false), e); put(mesh(new T.SphereGeometry(0.0082, 12, 10), std('#1a120e', 0.2), 0, 0, 0.0088, false), e); this.eyes.push(e);
      const b = put(box(0.036, 0.0075, 0.01, H, s * 0.037, 0.046, 0.094, false)); this.brows.push(b); put(mesh(new T.SphereGeometry(0.02, 12, 10), K, s * 0.094, 0, 0)).scale.set(0.5, 1.1, 0.8);
    }
    const arc = (r, up) => { const m = put(mesh(new T.TorusGeometry(r, 0.0032, 6, 16, Math.PI * 0.8), dark, 0, up ? -0.074 : -0.045, 0.092, false)); m.rotation.z = up ? Math.PI * 0.1 : Math.PI * 1.1; return m; };
    this.mouths = { plain: put(box(0.036, 0.005, 0.006, dark, 0, -0.057, 0.0935, false)), happy: arc(0.024, false), sad: arc(0.02, true), open: put(mesh(new T.SphereGeometry(0.015, 14, 12), dark, 0, -0.06, 0.087, false)) };
    this.mouths.open.scale.set(1, 1.3, 0.5);
    this.sauce = new T.Group(); h.add(this.sauce); const bl = std('#25100a', 0.3); for (let i = 0; i < 11; i++) { const a = i * 0.57 + 0.3; this.sauce.add(mesh(new T.SphereGeometry(0.0045 + (i % 3) * 0.0018, 8, 6), bl, Math.cos(a) * 0.029, -0.057 + Math.sin(a) * 0.017, 0.0915 - Math.abs(Math.cos(a)) * 0.007, false)); } this.sauce.visible = false;
  }
  // 차림새를 갈아입힌다. look 은 looks.js 의 번호 목록
  dress(look) {
    const key = look.join(); if (this.lookKey === key) return; this.lookKey = key; if (this.mats) { for (const m of this.mats) { m.transparent = false; m.depthWrite = true; m.opacity = 1; m.needsUpdate = true; } this.mats = null; }
    const o = readLook(look), { S, V, P, K, H, B, U } = this.cloth, c = o.topColor, long = o.top === 2 || o.top === 5;
    K.color.set(o.skin); H.color.set(o.hairColor); this.cue.userData.butt?.color.set(o.cue); wear(P, o.pants);
    if (o.top === 0) { wear(V, c, weave('vest', c)); wear(S, '#e9e4d8'); wear(U, '#e9e4d8'); }
    if (o.top === 1) { wear(V, c); wear(S, c); wear(U, c); }
    if (o.top === 2) { wear(V, c, weave('zip', c)); wear(S, c); wear(U, c, weave('track', c)); wear(P, c, weave('track', c)); }
    if (o.top === 3) { wear(V, c, weave('tank', o.skin)); wear(S, o.skin); wear(U, o.skin); }
    if (o.top === 4) for (const m of [V, S, U]) wear(m, c, weave('aloha', c));
    if (o.top === 5) for (const m of [V, S, U, P]) wear(m, c, weave('camo', '#56603a'));
    this.collar.material = o.top === 3 ? K : S; this.hipM.material = this.legs[0].knee.material = this.legs[1].knee.material = this.legs[0].seat.material = this.legs[1].seat.material = o.top === 2 ? S : P;
    for (const a of this.arms) { a.cuff.material = a.low.material = long ? U : K; a.el.material = long ? S : K; const w = long ? 1.18 : 1; for (const m of [a.cuff, a.low]) m.scale.x = m.scale.z = w; a.el.scale.setScalar(long ? 1.14 : 1); }
    this.setShoes(o.shoes, K, B); this.setHair(o.hair, o.hat); this.setFace(o.face, H); this.setHat(o.hat, o.top === 5 ? '#4d5636' : c);
  }
  static empty(g) { g.traverse(m => m.geometry?.dispose()); g.clear(); }
  setShoes(kind, K, B) {
    for (const { shoe } of this.legs) {
      Person.empty(shoe); const foot = (m, r = 0.045) => { const s = mesh(new T.CapsuleGeometry(r, 0.15, 6, 14), m); s.rotation.x = Math.PI / 2; s.scale.z = 0.75; shoe.add(s); return s; };
      if (kind === 0) { foot(B); shoe.add(box(0.092, 0.016, 0.24, B, 0, -0.03, 0)); }
      if (kind === 1) { const w = std('#eceae2', 0.7), r = std('#c23b2e', 0.6); foot(w, 0.047); shoe.add(box(0.1, 0.022, 0.25, std('#c9c6bb', 0.8), 0, -0.028, 0)); for (const z of [0, 0.03, 0.06]) shoe.add(box(0.05, 0.006, 0.01, r, 0, 0.034, z)); }
      if (kind === 2) {
        foot(K, 0.041).position.y = 0.004; shoe.add(box(0.1, 0.022, 0.27, std('#1c2a4a', 0.7), 0, -0.028, 0));
        const navy = std('#1c2a4a', 0.6), white = std('#f4f2ea', 0.6), band = (r, len, m, z) => { const b = mesh(new T.CylinderGeometry(r, r, len, 18, 1, true, -Math.PI / 2, Math.PI), m, 0, 0, z); m.side = T.DoubleSide; b.rotation.x = -Math.PI / 2; b.scale.z = 0.86; shoe.add(b); };
        band(0.0505, 0.085, navy, 0.035); for (const z of [0.01, 0.035, 0.06]) band(0.052, 0.011, white, z);
      }
    }
  }
  setHair(kind, hat = 0) {
    const g = this.hairG, H = this.cloth.H, put = (m, sx = 1, sy = 1, sz = 1) => { m.scale.set(sx, sy, sz); g.add(m); return m; }; Person.empty(g); this.cap.visible = kind !== 5;
    if ((kind === 0 || kind === 3 || kind === 4) && hat !== 1) for (let i = 0; i < 6; i++) put(mesh(new T.ConeGeometry(0.021, 0.05, 7), H, -0.05 + i * 0.02, 0.082 - Math.abs(i - 2.5) * 0.004, 0.083)).rotation.x = 2.7;
    if (kind === 1) { put(mesh(new T.SphereGeometry(0.117, 30, 16, 0, 7, 0, 1.38), H, 0, 0.022, -0.002), 0.98, 1.1, 1.02); put(mesh(new T.CylinderGeometry(0.1155, 0.114, 0.03, 30, 1, true, 0, 7), H, 0, 0.032, -0.002), 0.98, 1, 1.02).material.side = T.DoubleSide; }
    if (kind === 2) for (let i = 0; i < 90; i++) { // 머리통 위에 고르게 뿌린다. 얼굴은 비운다
      const y = 1 - (i + 0.5) / 90 * 1.45, a = i * 2.39996, r = Math.sqrt(Math.max(0, 1 - y * y)), x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (z > 0.3 && y < 0.62 || hat === 1 && y > 0.3) continue; put(mesh(new T.SphereGeometry(0.03 + (i % 3) * 0.004, 9, 7), H, x * 0.112, 0.022 + y * 0.128, -0.008 + z * 0.115));
    }
    if (kind === 3) { put(mesh(new T.CapsuleGeometry(0.075, 0.17, 6, 16), H, 0, -0.085, -0.065), 1.15, 1, 0.52); for (const s of [-1, 1]) put(mesh(new T.CapsuleGeometry(0.02, 0.16, 5, 10), H, s * 0.093, -0.045, 0.012), 0.8, 1, 1.5); }
    if (kind === 4) { put(mesh(new T.TorusGeometry(0.018, 0.008, 8, 14), std('#d8443a', 0.5), 0, 0.055, -0.128)); const t = put(mesh(new T.CapsuleGeometry(0.026, 0.13, 6, 12), H, 0, -0.02, -0.158), 1, 1, 0.9); t.rotation.x = 0.22; put(mesh(new T.SphereGeometry(0.034, 12, 10), H, 0, 0.056, -0.142)); }
    if (kind === 5) { for (const s of [-1, 1]) for (let i = 0; i < 4; i++) put(mesh(new T.SphereGeometry(0.03, 10, 8), H, s * (0.084 - i * 0.017), -0.004 - i * 0.004, -0.028 - i * 0.022), 0.62, 1.15, 0.9); if (hat !== 1) for (const s of [-1, 0, 1]) { const m = put(mesh(new T.TorusGeometry(0.03, 0.0014, 5, 12, 2), H, s * 0.012, 0.115, 0)); m.rotation.y = Math.PI / 2 + s * 0.3; } }
  }
  setFace(kind, H) {
    const g = this.faceG, add = m => { g.add(m); return m; }; Person.empty(g);
    if (kind === 1 || kind === 2) {
      const f = std('#1b1a1d', 0.25); for (const s of [-1, 1]) { add(mesh(new T.TorusGeometry(0.0245, 0.0026, 8, 24), f, s * 0.037, 0.014, 0.108, false)); if (kind === 2) add(mesh(new T.CylinderGeometry(0.0245, 0.0245, 0.003, 24).rotateX(Math.PI / 2), std('#08080a', 0.08, 0.3), s * 0.037, 0.014, 0.108, false)); const leg = add(box(0.003, 0.004, 0.115, f, s * 0.079, 0.018, 0.054, false)); leg.rotation.y = s * -0.33; }
      add(box(0.026, 0.004, 0.004, f, 0, 0.018, 0.109, false));
    }
    if (kind === 3) for (const s of [-1, 1]) { const m = add(mesh(new T.CapsuleGeometry(0.0075, 0.02, 5, 10), H, s * 0.0145, -0.0405, 0.0985, false)); m.rotation.z = s * 1.25; }
  }
  setHat(kind, color) {
    const g = this.hatG; Person.empty(g);
    if (kind === 1) { const m = std(color, 0.85); m.side = T.DoubleSide; const c = mesh(new T.SphereGeometry(0.122, 28, 14, 0, 7, 0, 1.5), m, 0, 0.034, -0.006); c.scale.set(0.96, 1.02, 1.04); const b = mesh(new T.CylinderGeometry(0.1, 0.1, 0.006, 26, 1, false, -Math.PI / 2, Math.PI), m, 0, 0.046, 0.092); b.scale.set(0.92, 1, 0.95); b.rotation.x = 0.16; g.add(c, b, mesh(new T.SphereGeometry(0.009, 10, 8), m, 0, 0.158, -0.006)); }
    if (kind === 2) { const m = std('#f1eee4', 0.95), b = mesh(new T.CylinderGeometry(0.119, 0.121, 0.034, 28, 1, true), m, 0, 0.066, -0.008); m.side = T.DoubleSide; b.scale.set(0.95, 1, 1.02); b.rotation.x = -0.12; g.add(b); for (const s of [-1, 1]) { const k = mesh(new T.CapsuleGeometry(0.013, 0.05, 5, 10), m, s * 0.016, 0.03, -0.136); k.rotation.z = s * 0.45; k.scale.z = 0.5; g.add(k); } }
  }
  static limb(m, a, b, right) {
    const d = b.clone().sub(a), len = d.length() || 1e-4; d.divideScalar(len);
    const x = right.clone().addScaledVector(d, -right.dot(d)); if (x.lengthSq() < 1e-5) x.set(d.z, d.x, d.y); x.normalize();
    m.position.copy(a).addScaledVector(d, len / 2); basis(m, x, d, x.clone().cross(d)); m.scale.y = len;
  }
  static bend(a, c, l1, l2, hint) {
    const d = c.clone().sub(a), len = Math.min(d.length(), l1 + l2 - 1e-4), n = d.clone().normalize(), k = (l1 * l1 - l2 * l2 + len * len) / (2 * len), h = Math.sqrt(Math.max(0, l1 * l1 - k * k));
    const p = hint.clone().addScaledVector(n, -hint.dot(n)); if (p.lengthSq() < 1e-5) p.set(0, -1, 0); p.normalize();
    return a.clone().addScaledVector(n, k).addScaledVector(p, h);
  }
  // 잠깐 하는 동작. talk cough sneeze phone peek knock chalk bow cheer despair wave
  do(kind, len = 1.6) { this.act = { kind, t: 0, len }; }
  setNoodle(color, rice) {
    this.noodle.clear();
    if (rice) this.noodle.add(mesh(new T.SphereGeometry(0.014, 12, 10), std(color, 0.6), 0, -0.106, 0));
    else for (let i = 0; i < 9; i++) { const c = new T.QuadraticBezierCurve3(V3(-0.012 + i * 0.003, -0.095, 0), V3(-0.014 + i * 0.0035, -0.13, (i % 3 - 1) * 0.006), V3(-0.011 + i * 0.0028, -0.15 - (i * 7 % 5) * 0.007, (i % 2) * 0.004)); this.noodle.add(mesh(new T.TubeGeometry(c, 8, 0.0022, 6), std(i % 3 ? color : '#e6c17a', 0.35))); }
  }
  update(dt) {
    this.lean += ((this.aim ? 1 : 0) - this.lean) * Math.min(1, dt * 6); this.sit += ((this.sitting ? 1 : 0) - this.sit) * Math.min(1, dt * 5);
    const act = this.act; let k = 0, on = 0;
    if (act) { act.t += dt; k = act.t; on = ease(sat(Math.min(act.t / 0.25, (act.len - act.t) / 0.3))); if (act.t >= act.len) this.act = null; }
    const is = n => act?.kind === n ? on : 0, L = this.lean, S = ease(sat(this.sit)), t = performance.now() / 1000;
    const f = V3(Math.cos(this.yaw), 0, -Math.sin(this.yaw)), r = f.clone().cross(UP), base = V3(this.x, 0, -this.y), at = (F, U, R) => base.clone().addScaledVector(f, F).addScaledVector(UP, U).addScaledVector(r, R);
    const up = this.aim ? sat(this.aim.theta / 0.9) : 0, low = L * (1 - up * 0.75);
    const sw = Math.sin(this.phase) * 0.27 * this.move, bob = Math.abs(Math.cos(this.phase)) * 0.025 * this.move + is('cheer') * Math.abs(Math.sin(k * 9)) * 0.09;
    // 한 입 먹기: 0 에서 1 까지. 그릇에서 집어 입으로 가져온다
    if (this.bite > 0) this.bite = Math.max(0, this.bite - dt / 1.9);
    const b = 1 - this.bite, eating = this.bite > 0 && this.bowl, near = eating ? ease(sat(Math.min(b / 0.3, (1 - b) / 0.25))) : 0;
    const crouch = is('peek'), bow = is('bow'), jerk = act?.kind === 'cough' ? on * Math.max(0, Math.sin(k * 11)) * 0.06 : act?.kind === 'sneeze' ? on * (k < 0.7 ? -0.1 * sat(k / 0.7) : 0.2 * Math.exp(-(k - 0.7) * 3)) : 0;
    // 멀리 있는 공을 칠 때는 엉덩이와 가슴을 더 내민다
    let far = 0; if (this.aim) { const tip = this.aim.tip, d = (tip.x - this.x) * f.x + (tip.z + this.y) * f.z - 0.2; far = sat((d - 0.85) / 0.75) * L; }
    const hy = lerp(0.93 - 0.05 * low - crouch * 0.42, 0.57, S) + bob, hf = -0.05 * low + far * 0.2 - bow * 0.08, tw = this.twist * (1 - L) * (1 - S);
    const hip = at(hf, hy, -tw * 0.1);
    const lean = 0.02 + (0.44 + far * 0.16) * low + near * 0.16 * S + S * 0.05 + bow * 0.4 + jerk + is('despair') * 0.12, rise = Math.sqrt(Math.max(0.04, 0.44 ** 2 - Math.min(0.42, Math.abs(lean - hf * 0.5)) ** 2));
    const chest = at(hf * 0.5 + lean, Math.max(hy + 0.12, hy + rise) + (low > 0.5 ? 0.04 : 0), -0.03 * L + tw * 0.13), tv = chest.clone().sub(hip).normalize();
    const neck0 = chest.clone().addScaledVector(tv, 0.1), headP = chest.clone().add(at(0, 0, 0).sub(base)).addScaledVector(f, lerp(0.03, 0.2, low) + near * 0.05 + bow * 0.12).addScaledVector(UP, lerp(0.26, 0.17, low) - bow * 0.14 - near * 0.02).addScaledVector(r, 0.05 * L + tw * 0.07);
    Person.limb(this.torso, hip.clone().addScaledVector(tv, 0.02), neck0, r); this.torso.position.copy(hip).addScaledVector(tv, 0.02); this.torso.scale.z = 0.64;
    this.hipM.position.copy(hip); basis(this.hipM, r, UP, r.clone().cross(UP)); this.hipM.scale.set(1.06, 0.86, 0.78);
    Person.limb(this.belt, hip.clone().addScaledVector(tv, 0.005), hip.clone().addScaledVector(tv, 0.04), r); this.belt.scale.set(1, 1, 0.66);
    this.collar.position.copy(neck0).addScaledVector(tv, -0.012); this.collar.quaternion.setFromUnitVectors(V3(0, 0, 1), tv); Person.limb(this.neck, neck0.clone().addScaledVector(tv, -0.03), headP, r);
    this.head.position.copy(headP);
    // 고개
    const look = eating ? this.bowl.clone() : bow > 0.1 ? headP.clone().add(f).addScaledVector(UP, -1.4 * bow) : is('despair') ? headP.clone().add(f).addScaledVector(UP, -0.9) : (this.lookAt || headP.clone().add(f)).clone();
    const dir = look.sub(headP).normalize(), ang = Math.acos(Math.max(-1, Math.min(1, dir.clone().setY(0).normalize().dot(f)))); if (ang > 1.25) dir.lerp(f, sat((ang - 1.25) / 0.6)).normalize(); // 목이 뒤로 돌아가지 않게
    this.gaze = (this.gaze || dir.clone()).lerp(dir, Math.min(1, dt * 9)).normalize();
    this.head.up.copy(UP).addScaledVector(r, tw * 0.5); this.head.lookAt(headP.clone().add(this.gaze));
    this.face(dt, act, on, eating && b > 0.4 && b < 0.75);
    [-1, 1].forEach((s, i) => {
      const l = this.legs[i], st = (s > 0 ? sw : -sw) * (1 - L) * (1 - S), lift = Math.max(0, s > 0 ? Math.cos(this.phase) : -Math.cos(this.phase)) * 0.07 * this.move + (s > 0 ? Math.max(0, far - 0.5) * 0.9 : 0); // 아주 멀면 한 발이 들린다
      const foot = at(lerp(st + L * (s > 0 ? -0.26 : 0.16) - Math.max(0, s > 0 ? far - 0.5 : 0) * 0.5, 0.45, S), 0.05 + lift, s * (0.1 + 0.05 * L + crouch * 0.09 + S * 0.02)), top = hip.clone().addScaledVector(r, s * 0.082);
      const knee = Person.bend(top, foot.clone().add(V3(0, 0.03, 0)), 0.46, 0.46, f.clone().addScaledVector(r, s * crouch * 0.6).addScaledVector(UP, S * 0.7));
      Person.limb(l.up, knee, top, r); Person.limb(l.low, foot, knee, r); l.knee.position.copy(knee); l.seat.position.copy(top); l.shoe.position.copy(foot).addScaledVector(f, 0.05).y -= 0.012; l.shoe.rotation.set(lift * 2.2, Math.atan2(f.x, f.z), 0, 'YXZ');
    });
    this.reach({ dt, L, S, at, f, r, chest, headP, act, k, on, is, sw, bob, near, eating, b, t, tv });
    this.headPos = headP;
  }
  face(dt, act, on, chewing) {
    this.blink -= dt; if (this.blink < 0) this.blink = 2 + Math.random() * 3; const shut = this.blink < 0.11 || (act?.kind === 'sneeze' && act.t > 0.35 && act.t < 1);
    const big = act?.kind === 'peek' ? 1.55 : this.mood === 'open' ? 1.25 : 1; this.eyes.forEach(e => e.scale.set(big, shut ? 0.12 : big, big));
    const m = act && ['talk', 'phone'].includes(act.kind) ? (Math.sin(act.t * 17) > 0 ? 'open' : 'plain') : act && ['cough', 'sneeze'].includes(act.kind) || chewing ? 'open' : act?.kind === 'cheer' || act?.kind === 'peek' ? 'happy' : act?.kind === 'despair' ? 'sad' : this.mood;
    for (const n in this.mouths) this.mouths[n].visible = n === m;
    const tilt = m === 'sad' ? 0.35 : act?.kind === 'cough' || act?.kind === 'sneeze' ? -0.35 : 0.08; this.brows.forEach((b, i) => { const s = i ? 1 : -1; b.rotation.z = -s * tilt; b.position.y = 0.046 + (big > 1 ? 0.013 : 0); });
  }
  // 두 손의 자리. 손은 언제나 무언가를 쥐거나 몸 옆에 있다
  reach({ dt, L, S, at, f, r, chest, headP, act, k, on, is, sw, bob, near, eating, b, t, tv }) {
    const gaze = this.gaze, mouth = this.head.localToWorld(V3(0, -0.058, 0.1)); if (this.first) mouth.addScaledVector(gaze, 0.05).addScaledVector(UP, 0.02); // 내 시점에서는 입 앞이 보이게 조금 당긴다
    const want = [null, null], sh = [-1, 1].map(s => chest.clone().addScaledVector(r, s * 0.175).addScaledVector(tv, 0.035));
    const hint = [-1, 1].map(s => UP.clone().multiplyScalar(-1).addScaledVector(r, s * 0.6).addScaledVector(f, -0.35));
    const set = (i, p, fwd, up, pose) => { want[i] = { p, fwd, up, pose }; };
    const down = V3(0, -1, 0), out = s => r.clone().multiplyScalar(s);
    set(0, at(0.03 - sw * 0.7, 0.8 + bob, -0.25), down.clone().addScaledVector(f, 0.25), out(-1), 'rest');
    this.cue.visible = true; let cueSet = false;
    const holdsCue = !this.box && this.cue.children.length > 0;
    for (const o of [this.chalk, this.phone, this.sticks]) o.visible = false;
    if (this.aim) {
      const { tip, dir, pull = 0 } = this.aim, back = dir.clone().negate(), steep = sat((this.aim.theta - 0.25) / 0.5), br = tip.clone().addScaledVector(back, lerp(0.2, 0.17, steep) - pull);
      // 브리지. 엄지와 검지 사이로 큐가 지나간다
      const flat = br.clone().addScaledVector(r, -0.017); flat.y = Math.max(BED + 0.02, br.y - 0.02);
      const fw = f.clone().addScaledVector(r, 0.35).addScaledVector(down, steep * 1.6 + sat((flat.y - BED - 0.03) * 12) * 0.8); set(0, flat.addScaledVector(UP, steep * 0.035).addScaledVector(r, -steep * 0.02), fw, UP.clone().addScaledVector(f, steep), steep > 0.4 ? 'tripod' : 'bridge'); hint[0] = r.clone().multiplyScalar(-1).addScaledVector(UP, -0.2);
      const d = Math.hypot(this.x - tip.x, -this.y - tip.z), grip = Math.min(1.25, Math.max(0.86, d + 0.06)); this.cue.visible = true; aimCue(this.cue, tip, dir); cueSet = true;
      want[1] = { bar: tip.clone().addScaledVector(back, grip), axis: dir, along: down.clone().addScaledVector(f, 0.12) }; hint[1] = UP.clone().addScaledVector(r, 0.3).addScaledVector(f, -0.6);
      if (this.smoke) this.putCig(mouth, gaze.clone().addScaledVector(down, 0.35));
    } else if (S > 0.5) { // 소파에 앉아 있다
      if (holdsCue) { aimCue(this.cue, at(-0.32, 1.33, 0.52), V3(0, 1, 0).addScaledVector(f, -0.42).normalize()); cueSet = true; }
      set(0, at(0.33, 0.6, -0.13), f, UP, 'rest'); set(1, at(0.33, 0.6, 0.13), f, UP, 'rest');
      if (this.bowl) {
        const rim = this.bowl.clone().addScaledVector(r, -0.115).addScaledVector(f, -0.03); set(0, rim, f.clone().addScaledVector(r, 0.55), UP.clone().addScaledVector(r, -0.9), 'rest');
        const inBowl = this.bowl.clone().add(V3(0, 0.03, 0)).addScaledVector(r, 0.012), away = this.bowl.clone().add(V3(0, 0.17, 0)).addScaledVector(r, 0.13).addScaledVector(f, -0.1);
        let tipP = away.clone(); if (eating) tipP = b < 0.16 ? away.lerp(inBowl, ease(b / 0.16)) : b < 0.3 ? inBowl.add(V3(0, Math.sin((b - 0.16) * 60) * 0.006, 0)) : b < 0.5 ? inBowl.lerp(mouth, ease((b - 0.3) / 0.2)) : b < 0.74 ? mouth.clone() : mouth.clone().lerp(away, ease((b - 0.74) / 0.26));
        const stick = V3(0, -0.85, 0).addScaledVector(f, 0.15).addScaledVector(r, -0.5).normalize(); if (eating && b > 0.3 && b < 0.9) stick.lerp(gaze.clone().negate().addScaledVector(r, -1.5).addScaledVector(UP, -0.1).normalize(), ease(sat(Math.min((b - 0.3) / 0.2, (0.9 - b) / 0.15)))).normalize();
        const root = tipP.clone().addScaledVector(stick, -0.165); set(1, root.clone().addScaledVector(UP, 0.012), stick.clone().addScaledVector(f, 0.35), r.clone().addScaledVector(UP, 0.7), 'pinch');
        this.sticks.visible = true; this.sticks.position.copy(tipP).addScaledVector(stick, -0.105); this.sticks.quaternion.setFromUnitVectors(V3(0, -1, 0), stick);
        this.noodle.visible = !!eating && b > 0.18 && b < 0.74; if (this.noodle.visible) { const suck = b < 0.5 ? 1 : 1 - ease((b - 0.5) / 0.24); this.noodle.scale.set(1, 1, 1); this.noodle.position.y = 0; this.noodle.quaternion.copy(this.sticks.quaternion).invert(); this.noodle.position.copy(V3(0, -0.105, 0)); const o = V3(0, 0.1 * Math.max(0.1, suck), 0).applyQuaternion(this.noodle.quaternion); this.noodle.position.add(o); this.noodle.scale.y = Math.max(0.1, suck); }
      }
    } else if (act?.kind === 'chalk' && holdsCue) {
      const tip = at(0.34, 1.27, 0.02), dir = V3(0, 1, 0).addScaledVector(f, 0.28).addScaledVector(r, -0.12).normalize(); aimCue(this.cue, tip, dir); cueSet = true;
      const rub = tip.clone().addScaledVector(dir, 0.012).addScaledVector(r, Math.sin(k * 16) * 0.007).addScaledVector(f, Math.cos(k * 16) * 0.007); this.chalk.visible = on > 0.4; this.chalk.position.copy(rub); this.chalk.quaternion.setFromUnitVectors(UP, dir);
      set(0, rub.clone().addScaledVector(r, -0.075).addScaledVector(UP, 0.02), r.clone().addScaledVector(UP, -0.12), UP.clone().addScaledVector(f, 0.6), 'pinch'); want[1] = { bar: tip.clone().addScaledVector(dir, -0.42), axis: dir, along: f };
    } else if (this.box) { const p = at(0.05 + sw * 0.4, 0.8 + bob, 0.3); this.box.position.copy(p); this.box.rotation.y = this.yaw + Math.PI / 2; want[1] = { bar: p, axis: f, along: down }; } else if (holdsCue) {
      // 큐를 세워 들고 있다. 뒤끝이 바닥에 닿는다
      const kn = act?.kind === 'knock' ? on * Math.max(0, Math.sin(k * 13)) * 0.09 : 0, foot = at(0.26 + sw * 0.3, kn + this.move * 0.06, 0.27), dir = V3(0, 1, 0).addScaledVector(f, -0.05).normalize(); aimCue(this.cue, foot.clone().addScaledVector(dir, CUE_LEN), dir); cueSet = true;
      want[1] = { bar: foot.clone().addScaledVector(dir, 1.08), axis: dir, along: f };
    } else set(1, at(0.03 + sw * 0.7, 0.8 + bob, 0.25), down.clone().addScaledVector(f, 0.25), out(1), 'rest');
    if (!cueSet || this.cueOff || this.near) this.cue.visible = false;
    // 몸짓
    if (!this.aim && act) {
      if (act.kind === 'cough' || act.kind === 'sneeze') set(0, mouth.clone().addScaledVector(gaze, 0.045).addScaledVector(UP, -0.02), UP.clone().addScaledVector(r, 0.5), gaze.clone(), 'fist');
      if (act.kind === 'talk' && S < 0.5) set(0, at(0.33, 1.2 + Math.sin(k * 7) * 0.05, -0.2), f.clone().addScaledVector(UP, 0.7), down, 'rest');
      if (act.kind === 'wave') set(0, at(0.12, 1.72, -0.27 + Math.sin(k * 11) * 0.09), UP.clone().addScaledVector(r, Math.sin(k * 11) * 0.4), f.clone().negate(), 'rest');
      if (act.kind === 'phone') { const e = this.head.localToWorld(V3(0.105, -0.035, 0.035)); set(0, e.clone().addScaledVector(r, -0.022).addScaledVector(UP, -0.04), UP.clone().addScaledVector(gaze, 0.2), r.clone().negate(), 'pinch'); this.phone.visible = on > 0.6; this.phone.position.copy(e); this.phone.quaternion.copy(this.head.quaternion).multiply(new T.Quaternion().setFromEuler(new T.Euler(0.3, Math.PI / 2, 0))); }
      if (act.kind === 'cheer') { set(0, at(0.05, 1.9 + bob, -0.3), UP, f.clone().negate(), 'fist'); if (!holdsCue) set(1, at(0.05, 1.9 + bob, 0.3), UP, f.clone().negate(), 'fist'); else { const p = at(0.05, 1.78 + bob, 0.3), d = UP.clone().addScaledVector(r, Math.sin(k * 9) * 0.25).normalize(); aimCue(this.cue, p.clone().addScaledVector(d, 0.7), d); want[1] = { bar: p, axis: d, along: UP.clone().addScaledVector(f, 0.6) }; } }
      if (act.kind === 'despair') { const h = this.head.localToWorld(V3(0.085, 0.085, 0.02)); set(0, h, r.clone().addScaledVector(UP, 0.3), UP.clone().addScaledVector(r, -0.6), 'rest'); }
      if (act.kind === 'peek' && holdsCue) set(0, at(0.12, 0.6, -0.24), down.clone().addScaledVector(f, 0.4), out(-1), 'rest');
    }
    // 담배는 왼손 검지와 중지 사이. 한 번씩 입으로 가져간다
    this.puffAt = null;
    if (this.smoke && !this.aim && !(act && !['talk', 'wave', 'knock'].includes(act.kind)) && !eating) {
      this.drag = ((this.drag ?? 3.2) + dt) % 6.5; const d = this.drag, m = ease(sat(Math.min(d / 0.55, (2.1 - d) / 0.6)));
      const rest = this.first ? at(0.44, 1.3, -0.2) : at(0.27, 1.02, -0.2), lip = mouth.clone().addScaledVector(gaze, 0.035).addScaledVector(r, -0.012), cigDir = rest && f.clone().multiplyScalar(0.8).addScaledVector(r, -0.35).addScaledVector(UP, 0.25).normalize().lerp(gaze.clone().addScaledVector(UP, -0.1), m).normalize();
      const pinch = S > 0.5 && this.bowl ? at(0.42, 0.72, -0.24) : rest, hold = pinch.clone().lerp(lip, m); // 필터 바로 앞을 잡는다
      const fw = r.clone().addScaledVector(UP, lerp(0.25, 0.75, m)).addScaledVector(f, lerp(0.6, 0.05, m)).normalize(), back = cigDir.clone().addScaledVector(fw, -cigDir.dot(fw)).normalize();
      set(0, hold.clone().addScaledVector(fw, -0.066).addScaledVector(back, 0.004), fw, back, 'cig'); this.putCig(hold.clone().addScaledVector(cigDir, -0.024), cigDir);
      this.ember.scale.setScalar(m > 0.95 ? 1.7 : 1); if (d > 2.5 && d < 3.6) this.puffAt = { at: mouth, dir: gaze.clone().addScaledVector(UP, 0.12) };
    } else if (this.smoke && !this.aim) this.putCig(mouth, gaze.clone().addScaledVector(down, 0.35));
    this.cig.visible = this.smoke && !(this.first && this.aim); // 조준할 때 내 담배는 화면에 띄우지 않는다
    // 내 시점에서는 받친 팔이 화면 아래로 빠지게 해서 공을 가리지 않는다
    if (this.first && this.aim) { const st = sat((this.aim.theta - 0.25) / 0.5); sh[0] = want[0].p.clone().addScaledVector(f, -0.47).addScaledVector(r, -0.2 - st * 0.12).addScaledVector(UP, 0.12 + st * 0.12); hint[0] = r.clone().multiplyScalar(-1).addScaledVector(UP, -0.4); }
    this.arms.forEach((a, i) => {
      const w = want[i], h = a.hand; let c;
      if (w.bar) { h.hold(w.bar, w.axis, w.along); c = h.g.position.clone(); } else { h.pose(w.pose); h.place(w.p, w.fwd, w.up); c = w.p.clone(); }
      // 동작이 바뀔 때 손이 순간이동하지 않게 이어 준다. 큐를 쥔 손은 큐를 그대로 따라간다
      const loc = c.clone().sub(at(0, 0, 0)), key = `${!!w.bar}${w.pose}${act?.kind}${S > 0.5}${!!this.aim}`; if (this.prev[i]?.key !== key) this.prev[i] = { key, from: this.prev[i]?.now || loc, t: 0 }; const q = this.prev[i]; q.t += dt; const m = ease(sat(q.t / 0.28)); if (m < 1) { const p = at(0, 0, 0).add(q.from.clone().lerp(loc, m)); h.g.position.copy(p); } q.now = h.g.position.clone().sub(at(0, 0, 0));
      h.g.updateMatrixWorld(true); const wr = h.g.position.clone().add(V3(0, 0, -0.034).applyQuaternion(h.g.quaternion)), s0 = sh[i], dist = s0.distanceTo(wr); if (dist > 0.575) s0.addScaledVector(wr.clone().sub(s0).normalize(), Math.min(0.09, dist - 0.575)); // 어깨를 조금 내민다
      const len = Math.max(0.58, s0.distanceTo(wr) * 1.004), el = Person.bend(s0, wr, len * 0.52, len * 0.48, hint[i]); a.sh.position.copy(s0);
      const mid = s0.clone().lerp(el, 0.72); Person.limb(a.up, mid, this.first ? s0.clone().addScaledVector(s0.clone().sub(el).normalize(), 0.4) : s0, r); // 내 시점에서는 소매가 화면 밖까지 이어진다
      Person.limb(a.cuff, el, s0.clone().lerp(el, 0.66), r); a.el.position.copy(el); Person.limb(a.low, wr, el, r); a.wr.position.copy(wr);
    });
  }
  putCig(p, dir) { this.cig.position.copy(p); this.cig.quaternion.setFromUnitVectors(UP, dir.clone().normalize()); }
  // 몸이 공을 가릴 때 비쳐 보이게 한다. 큐는 그대로 둔다
  fade(want, dt) {
    if (!this.mats) { this.mats = new Set(); const cue = new Set(); this.cue.traverse(o => cue.add(o)); this.root.traverse(o => { if (o.material && !cue.has(o)) this.mats.add(o.material); }); this.alpha = 1; }
    if (this.alpha === want) return;
    this.alpha += (want - this.alpha) * Math.min(1, dt * 12); if (Math.abs(this.alpha - want) < 0.02) this.alpha = want;
    for (const m of this.mats) { const t = this.alpha < 1; if (m.transparent !== t) { m.transparent = t; m.depthWrite = !t; m.needsUpdate = true; } m.opacity = this.alpha; }
  }
  // 몸이 차지하는 자리를 굵은 선 몇 개로 나타낸다
  bones(limbs) {
    const out = limbs === 'arms' ? [] : [[V3(this.x, 0.1, -this.y), this.hipM.position, 0.17], [this.hipM.position, this.headPos, 0.2]];
    if (limbs) for (const a of this.arms) if (a.low.visible) out.push([a.wr.position, a.el.position, 0.05], [a.el.position, a.sh.position, 0.075]);
    return out;
  }
  // 내 시점일 때는 팔과 손에 든 것만 보이게 한다. stand 는 서서 담배나 초크를 들 때
  show(kind) {
    this.first = kind === 'arms' || kind === 'stand'; const stand = kind === 'stand'; if (stand) kind = 'arms';
    this.root.visible = kind !== 'none'; const full = kind === 'full', arms = full || kind === 'arms';
    for (const m of [this.torso, this.collar, this.neck, this.head]) m.visible = full; for (const m of [this.hipM, this.belt]) m.visible = full;
    const sit = this.sit > 0.5; this.legs.forEach(l => { l.up.visible = l.low.visible = l.knee.visible = l.seat.visible = l.shoe.visible = full || (sit && arms); });
    this.arms.forEach((a, i) => { a.sh.visible = full; const hide = kind === 'arms' && i === 1 && (this.aim?.theta > 0.45 || (stand && this.act?.kind !== 'chalk')); a.up.visible = a.cuff.visible = full || (arms && !stand && !(this.aim && i === 1)); a.hand.g.visible = arms && !(stand && hide); a.el.visible = a.low.visible = a.wr.visible = arms && !hide; });
    if (!arms || (stand && this.act?.kind !== 'chalk')) this.cueOff = true; else this.cueOff = false;
  }
}
