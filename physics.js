// 공의 물리. 단위는 미터, 킬로그램, 초. x 는 긴 쪽, y 는 짧은 쪽, z 는 위.
// 공마다 위치 p, 속도 v, 각속도 w 를 3차원으로 계산한다.
export const G = 9.81;
export const HALF_L = 1.27, HALF_W = 0.635; // 중대와 9피트 포켓 테이블은 경기면이 2.54 x 1.27 m 로 같다

const IN = 0.0254;
function pocketCushions() {
  const C = 3.55, S = 2.65;
  const top = [
    [[1.3, -2.1], [C, 0], [50 - S, 0], [50 - S + 0.7, -2.1]],
    [[50 + S - 0.7, -2.1], [50 + S, 0], [100 - C, 0], [98.7, -2.1]],
  ];
  const bottom = top.map(c => c.map(([x, y]) => [x, 50 - y]));
  const left = [[-2.1, 1.3], [0, C], [0, 50 - C], [-2.1, 48.7]];
  return [...top, ...bottom, left, left.map(([x, y]) => [100 - x, y])]
    .map(c => c.map(([x, y]) => [(x - 50) * IN, (25 - y) * IN]));
}
const L = HALF_L, W = HALF_W;

export const TABLES = {
  sagu: {
    R: 0.03275, m: 0.23, nose: 0.040, // 65.5 mm
    cushions: [[[-L, W], [L, W]], [[L, W], [L, -W]], [[L, -W], [-L, -W]], [[-L, -W], [-L, W]]],
    pockets: [], eRail: 0.89, roll: 0.0085, slide: 0.2,
  },
  pool: {
    R: 0.028575, m: 0.17, nose: 0.0363, // 57.15 mm
    cushions: pocketCushions(),
    pockets: [[-0.8, -0.8, 1.95], [50, -1.9, 1.85], [100.8, -0.8, 1.95], [-0.8, 50.8, 1.95], [50, 51.9, 1.85], [100.8, 50.8, 1.95]]
      .map(([x, y, r]) => ({ x: (x - 50) * IN, y: (25 - y) * IN, r: r * IN })),
    eRail: 0.83, roll: 0.010, slide: 0.2,
  },
};
TABLES.three = TABLES.sagu; // 3구도 같은 당구대에서 친다
for (const t of new Set(Object.values(TABLES))) {
  t.sinA = (t.nose - t.R) / t.R;
  t.cosA = Math.sqrt(1 - t.sinA ** 2);
  t.segs = t.cushions.flatMap(c => c.slice(1).map((b, i) => {
    const a = c[i], dx = b[0] - a[0], dy = b[1] - a[1];
    return { ax: a[0], ay: a[1], dx, dy, len2: dx * dx + dy * dy };
  }));
}

export const ball = (id, x, y, R) => ({ id, on: true, x, y, z: R, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 });

export const CUE_MASS = 0.54, TIP_E = 0.75, SPIN_DECAY = 10.9;

// 큐로 친다. phi 방향, theta 큐 뒤를 든 각도, a 오른쪽 당점, b 위쪽 당점(반지름에 대한 비율), V 큐 속도
export function strike(t, c, { phi, theta, a, b, V, miss = false }) {
  const { R, m } = t;
  if (miss) { V *= 0.35; phi += a > 0 ? 0.35 : -0.35; a *= 0.3; b *= 0.3; }
  phi += a * 0.06; // 오른쪽을 치면 공은 조금 왼쪽으로 밀려 나간다(스쿼트)
  const k = Math.cos(theta), s = Math.sin(theta), dx = Math.cos(phi), dy = Math.sin(phi);
  const cx = dx * k, cy = dy * k, cz = -s;
  const rx = dy, ry = -dx;             // 오른쪽
  const ux = dx * s, uy = dy * s, uz = k; // 큐 기준 위쪽
  const v = (1 + TIP_E) * V / (1 + m / CUE_MASS + 2.5 * (a * a + b * b));
  c.vx = v * cx; c.vy = v * cy; c.vz = v * cz;
  const ox = a * rx + b * ux, oy = a * ry + b * uy, oz = b * uz, q = 2.5 * v / R;
  c.wx = q * (oy * cz - oz * cy); c.wy = q * (oz * cx - ox * cz); c.wz = q * (ox * cy - oy * cx);
  // 내려찍으면 공이 바닥 돌판에 눌린다. 많이 들수록 큐가 공을 눌러 덜 튄다
  if (c.vz < 0) bounce(t, c, Math.max(0.03, 0.45 * (1 - theta / 1.1)), 0.3);
}

function bounce(t, b, e, grip = 1) {
  const { R } = t, jn = -(1 + e) * b.vz;
  const sx = b.vx - R * b.wy, sy = b.vy + R * b.wx, u = Math.hypot(sx, sy);
  if (u > 1e-6) {
    const j = Math.min(grip * t.slide * jn, 2 / 7 * u), ux = sx / u, uy = sy / u, q = 2.5 * j / R;
    b.vx -= j * ux; b.vy -= j * uy;
    b.wx -= q * uy; b.wy += q * ux;
  }
  b.vz *= -e;
  if (b.vz < 0.06) b.vz = 0;
  b.z = R;
}

function advance(t, b, dt) {
  const { R } = t;
  if (b.z > R || b.vz > 0) {
    b.vz -= G * dt;
  } else {
    const sx = b.vx - R * b.wy, sy = b.vy + R * b.wx, u = Math.hypot(sx, sy), dv = t.slide * G * dt;
    if (u > 3.5 * dv) {
      const ux = sx / u, uy = sy / u, q = 2.5 * dv / R;
      b.vx -= dv * ux; b.vy -= dv * uy;
      b.wx -= q * uy; b.wy += q * ux;
    } else {
      if (u > 0) {
        const j = 2 / 7;
        b.vx -= j * sx; b.vy -= j * sy;
      }
      const v = Math.hypot(b.vx, b.vy), n = v - t.roll * G * dt;
      if (n < 0.004) b.vx = b.vy = 0; else { b.vx *= n / v; b.vy *= n / v; }
      b.wx = -b.vy / R; b.wy = b.vx / R;
    }
    const z = Math.abs(b.wz) - SPIN_DECAY * dt;
    b.wz = z > 0 ? Math.sign(b.wz) * z : 0;
  }
  b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
  if (b.z < R) { if (b.vz < 0) bounce(t, b, 0.5); else b.z = R; }
}

// 접점의 미끄러짐에 마찰을 줘서 공끼리 회전이 옮겨가고 방향이 조금 밀린다
function collide(t, p, q) {
  const { R } = t;
  let nx = q.x - p.x, ny = q.y - p.y, nz = q.z - p.z;
  const d2 = nx * nx + ny * ny + nz * nz;
  if (d2 >= 4 * R * R || d2 === 0) return 0;
  const rvx = p.vx - q.vx, rvy = p.vy - q.vy, rvz = p.vz - q.vz;
  if (rvx * nx + rvy * ny + rvz * nz <= 0) {
    const d = Math.sqrt(d2), g = (2 * R - d) / 2 / d;
    p.x -= nx * g; p.y -= ny * g; q.x += nx * g; q.y += ny * g;
    return 0;
  }
  // 겹치기 전, 막 닿은 순간으로 되돌려 정확한 방향을 구한다
  const A = rvx * rvx + rvy * rvy + rvz * rvz, B = nx * rvx + ny * rvy + nz * rvz, C = d2 - 4 * R * R;
  const back = Math.min(0.004, (-B + Math.sqrt(B * B - A * C)) / A);
  const move = s => {
    p.x += p.vx * s; p.y += p.vy * s; p.z += p.vz * s;
    q.x += q.vx * s; q.y += q.vy * s; q.z += q.vz * s;
  };
  move(-back);
  nx = q.x - p.x; ny = q.y - p.y; nz = q.z - p.z;
  const d = Math.hypot(nx, ny, nz); nx /= d; ny /= d; nz /= d;
  const vn = rvx * nx + rvy * ny + rvz * nz, jn = vn * 1.95 / 2;
  const wx = p.wx + q.wx, wy = p.wy + q.wy, wz = p.wz + q.wz;
  let tx = rvx - vn * nx + R * (wy * nz - wz * ny), ty = rvy - vn * ny + R * (wz * nx - wx * nz), tz = rvz - vn * nz + R * (wx * ny - wy * nx);
  const u = Math.hypot(tx, ty, tz);
  p.vx -= jn * nx; p.vy -= jn * ny; p.vz -= jn * nz;
  q.vx += jn * nx; q.vy += jn * ny; q.vz += jn * nz;
  if (u > 1e-6) {
    const mu = 0.01 + 0.108 * Math.exp(-1.088 * u), j = Math.min(mu * jn, u / 7);
    tx /= u; ty /= u; tz /= u;
    p.vx -= j * tx; p.vy -= j * ty; p.vz -= j * tz;
    q.vx += j * tx; q.vy += j * ty; q.vz += j * tz;
    const s = 2.5 * j / R, ax = ny * tz - nz * ty, ay = nz * tx - nx * tz, az = nx * ty - ny * tx;
    p.wx -= s * ax; p.wy -= s * ay; p.wz -= s * az;
    q.wx -= s * ax; q.wy -= s * ay; q.wz -= s * az;
  }
  for (const b of [p, q]) if (b.z <= R + 1e-5 && b.vz < 0.06) b.vz = 0;
  move(back);
  for (const b of [p, q]) if (b.z < R) b.z = R;
  return vn;
}

function cushion(t, b) {
  const { R, sinA, cosA } = t, reach = R * cosA;
  if (Math.abs(b.x) < HALF_L - R && Math.abs(b.y) < HALF_W - R) return 0;
  if (b.z > R * 1.75) return 0; // 쿠션 위로 넘어가는 공
  let hit = 0;
  for (const g of t.segs) {
    const s = Math.max(0, Math.min(1, ((b.x - g.ax) * g.dx + (b.y - g.ay) * g.dy) / g.len2));
    let nx = g.ax + g.dx * s - b.x, ny = g.ay + g.dy * s - b.y;
    const d = Math.hypot(nx, ny);
    if (d >= reach || d === 0) continue;
    nx /= d; ny /= d;
    b.x -= nx * (reach - d); b.y -= ny * (reach - d);
    const vin = b.vx * nx + b.vy * ny;
    if (vin <= 0) continue;
    // 쿠션 날은 공 중심보다 조금 높아서 공을 아래로 누르며 밀어낸다
    const Nx = nx * cosA, Ny = ny * cosA, Nz = sinA;
    const vn = b.vx * Nx + b.vy * Ny + b.vz * Nz;
    if (vn <= 0) continue;
    const e = Math.max(0.55, t.eRail - 0.022 * vin);
    const jn = (1 + e) * vn;
    let tx = b.vx - vn * Nx + R * (b.wy * Nz - b.wz * Ny), ty = b.vy - vn * Ny + R * (b.wz * Nx - b.wx * Nz), tz = b.vz - vn * Nz + R * (b.wx * Ny - b.wy * Nx);
    const u = Math.hypot(tx, ty, tz);
    b.vx -= jn * Nx; b.vy -= jn * Ny; b.vz -= jn * Nz;
    if (u > 1e-6) {
      const j = Math.min(0.2 * jn, 2 / 7 * u), q = 2.5 * j / R;
      tx /= u; ty /= u; tz /= u;
      b.vx -= j * tx; b.vy -= j * ty; b.vz -= j * tz;
      b.wx -= q * (Ny * tz - Nz * ty); b.wy -= q * (Nz * tx - Nx * tz); b.wz -= q * (Nx * ty - Ny * tx);
    }
    if (b.z <= R + 1e-5) b.vz = 0;
    hit = Math.max(hit, vin);
  }
  return hit;
}

const still = b => !(b.vx || b.vy || b.vz || b.wx || b.wy || b.wz) && b.z !== undefined;

// 한 단계. 일어난 일은 log(종류, 세기, 공, 상대)로 알린다. 움직이는 공이 있으면 true
export function step(t, balls, dt, log) {
  let moving = false;
  for (const b of balls) {
    if (!b.on || still(b)) continue;
    advance(t, b, dt);
    if (b.vx || b.vy || b.vz || b.z > t.R) moving = true;
  }
  const D = 2 * t.R;
  for (let i = 0; i < balls.length; i++) {
    const p = balls[i];
    if (!p.on) continue;
    for (let k = i + 1; k < balls.length; k++) {
      const q = balls[k], dx = q.x - p.x;
      if (!q.on || dx > D || dx < -D) continue;
      const dy = q.y - p.y;
      if (dy > D || dy < -D) continue;
      const v = collide(t, p, q);
      if (v > 0) { moving = true; log('ball', v, p, q); }
    }
  }
  for (const b of balls) {
    if (!b.on || !(b.vx || b.vy)) continue;
    const v = cushion(t, b);
    if (v > 0) log('rail', v, b);
    const ox = Math.abs(b.x) - HALF_L, oy = Math.abs(b.y) - HALF_W;
    if (t.pockets.length && (ox > -0.05 || oy > -0.05) && b.z < t.R * 1.6) {
      for (const p of t.pockets) {
        if (Math.hypot(b.x - p.x, b.y - p.y) < p.r) { log('pocket', Math.hypot(b.vx, b.vy), b, p); stop(b); b.on = false; break; }
      }
    }
    if (b.on && (ox > 0.05 || oy > 0.05)) { log('out', 1, b); stop(b); b.on = false; }
  }
  return moving;
}
function stop(b) { b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0; }

export const newShot = () => ({ seq: [], rail: false, potted: [], out: [] });
// 규칙 판정에 쓸 기록. seq 에는 친 공이 닿은 순서가 들어간다(공 번호 또는 'r')
export function record(shot, cueId, extra) {
  return (kind, v, p, q) => {
    if (kind === 'ball') {
      if (p.id === cueId) shot.seq.push(q.id); else if (q.id === cueId) shot.seq.push(p.id);
    } else if (kind === 'rail') {
      if (p.id === cueId && v > 0.015) shot.seq.push('r');
      if (shot.seq.some(x => x !== 'r')) shot.rail = true;
    } else if (kind === 'pocket') shot.potted.push(p.id);
    else if (kind === 'out') shot.out.push(p.id);
    if (extra) extra(kind, v, p, q);
  };
}

export function simulate(t, balls, cueId, plan, dt = 1 / 400, limit = 9) {
  const list = balls.map(b => ({ ...b })), shot = newShot(), log = record(shot, cueId);
  strike(t, list.find(b => b.id === cueId), plan);
  for (let i = 0, n = limit / dt; i < n && step(t, list, dt, log); i++);
  return { balls: list, shot };
}

// 큐가 레일과 다른 공에 걸리지 않으려면 뒤를 얼마나 들어야 하는지
export function minElevation(t, balls, cue, phi, b = 0) {
  const dx = -Math.cos(phi), dy = -Math.sin(phi), h0 = t.R * (1 + b);
  const ex = dx > 0 ? (HALF_L - cue.x) / dx : dx < 0 ? (-HALF_L - cue.x) / dx : Infinity;
  const ey = dy > 0 ? (HALF_W - cue.y) / dy : dy < 0 ? (-HALF_W - cue.y) / dy : Infinity;
  const need = (h, d) => Math.atan2(h + 0.009 - h0, Math.max(0.012, d));
  let th = need(0.047, Math.min(ex, ey));
  for (const o of balls) {
    if (!o.on || o.id === cue.id) continue;
    const rx = o.x - cue.x, ry = o.y - cue.y, along = rx * dx + ry * dy, off = Math.abs(rx * dy - ry * dx);
    if (along > 0 && along < 1.3 && off < t.R + 0.007) th = Math.max(th, need(2 * t.R, along - Math.sqrt(t.R ** 2 - Math.min(off, t.R) ** 2)));
  }
  return Math.max(0.035, Math.min(1.2, th));
}

export function isFree(t, balls, x, y, ignore) {
  return Math.abs(x) <= HALF_L - t.R && Math.abs(y) <= HALF_W - t.R &&
    balls.every(b => !b.on || b.id === ignore || Math.hypot(b.x - x, b.y - y) >= 2 * t.R + 0.0006);
}
export function placeNear(t, balls, id, x, y, maxX = HALF_L - t.R) {
  x = Math.max(t.R - HALF_L, Math.min(maxX, x));
  y = Math.max(t.R - HALF_W, Math.min(HALF_W - t.R, y));
  for (let d = 0; d < 1.5; d += 0.006) for (let a = 0; a < (d ? 24 : 1); a++) {
    const px = x + Math.cos(a * Math.PI / 12) * d, py = y + Math.sin(a * Math.PI / 12) * d;
    if (px <= maxX && isFree(t, balls, px, py, id)) return { x: px, y: py, z: t.R };
  }
  return { x, y, z: t.R };
}
