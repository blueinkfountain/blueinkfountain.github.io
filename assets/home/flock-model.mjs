// Cucker–Smale 무리 모형.
//
//   dx_i/dt = v_i
//   dv_i/dt = λ Σ_j ψ(|x_j − x_i|)(v_j − v_i),   ψ(r) = (1 + r²/R²)^(−β)
//
// 화면에서 멈추거나 뭉치지 않도록 네 가지를 더했습니다.
//   (1) 속력을 v0 근처로 되돌리는 항   (2) 아주 가까울 때의 약한 밀어냄
//   (3) 클릭한 곳으로 끌고, 시간이 지나면 e^(−t/τ)로 사라지는 힘
//   (4) 전체의 절반 이상이 뭉친 덩어리를 클릭하면 그 덩어리만 burst초 동안 저마다 무작위 방향으로 빠르게 흩어짐.
//       처음 apart초 동안은 흩어지는 입자가 누구와도 상호작용하지 않습니다. 나머지 입자는 평소대로 움직입니다.
// 공간은 위아래, 좌우가 이어진 원환면입니다. 길이 단위는 px, 시간 단위는 초입니다.
import { clump, CLUMP } from '../flocking/clump.mjs';

export const DEFAULTS = {
  lambda: 0.22, R: 80, beta: 1.6,      // 정렬
  v0: 34, relax: 0.8,                  // 평소 속력
  gap: 24, push: 25,                   // 밀어냄
  pull: 1100, tau: 0.45, reach: 520,   // 클릭
  ...CLUMP,                            // 뭉쳤다고 보는 밀도(crowd)와 덩어리의 크기(share): clump.mjs
  burst: 2.5, burstSpeed: 900, turn: 3, // 산개 시간(초), 최고 속력, 휘는 정도
  apart: 1.5,                          // 산개를 시작하고 상호작용을 끊는 시간(초)
};

export function createFlock(count, width, height, random = Math.random) {
  const f = { n: count, width, height, x: new Float64Array(count), y: new Float64Array(count),
    vx: new Float64Array(count), vy: new Float64Array(count),
    turn: new Float64Array(count), pulls: [], blast: null, random };
  for (let i = 0; i < count; i++) {
    const angle = random() * 2 * Math.PI;
    f.x[i] = random() * width;
    f.y[i] = random() * height;
    f.vx[i] = DEFAULTS.v0 * Math.cos(angle);
    f.vy[i] = DEFAULTS.v0 * Math.sin(angle);
  }
  return f;
}

export function pullTo(f, x, y) {
  f.pulls.push({ x, y, age: 0 });
  if (f.pulls.length > 4) f.pulls.shift();
}

// who: 흩어질 입자 (1로 표시)
export function scatter(f, x, y, who, options = {}) {
  const p = { ...DEFAULTS, ...options };
  for (let i = 0; i < f.n; i++) {
    if (!who[i]) continue;
    const angle = f.random() * 2 * Math.PI, speed = p.burstSpeed * (0.25 + 0.75 * f.random());
    f.vx[i] = speed * Math.cos(angle);
    f.vy[i] = speed * Math.sin(angle);
    f.turn[i] = p.turn * (2 * f.random() - 1);
  }
  f.pulls = [];
  f.blast = { x, y, age: 0, who };
}

// 클릭한 곳의 덩어리 (위아래, 좌우가 이어진 거리로)
export function clumpAt(f, cx, cy, p = DEFAULTS) {
  const { n, x, y, width: W, height: H } = f;
  const d2 = (dx, dy) => (dx - W * Math.round(dx / W)) ** 2 + (dy - H * Math.round(dy / H)) ** 2;
  return clump(n, W * H, (i, j) => d2(x[i] - x[j], y[i] - y[j]), (i) => d2(x[i] - cx, y[i] - cy), p);
}

// 큰 덩어리를 누르면 그 덩어리만 산개, 아니면 그쪽으로 끌어당김
export function click(f, x, y, options = {}) {
  const p = { ...DEFAULTS, ...options };
  const who = f.blast ? null : clumpAt(f, x, y, p);
  if (who) scatter(f, x, y, who, options);
  else pullTo(f, x, y);
}

export function step(f, dt, options = {}) {
  const p = { ...DEFAULTS, ...options };
  const { n, width: W, height: H, x, y, vx, vy } = f;
  // 산개하는 동안 1, 마지막 0.5초에 걸쳐 0으로
  const free = f.blast ? Math.min(1, (p.burst - f.blast.age) / 0.5) : 0;
  const flying = f.blast?.who, apart = f.blast && f.blast.age < p.apart ? flying : null;
  const ax = new Float64Array(n), ay = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (apart && (apart[i] || apart[j])) continue;
      let dx = x[j] - x[i], dy = y[j] - y[i];
      dx -= W * Math.round(dx / W);
      dy -= H * Math.round(dy / H);
      const r2 = dx * dx + dy * dy;
      const psi = p.lambda * (1 + r2 / (p.R * p.R)) ** -p.beta;
      let fx = psi * (vx[j] - vx[i]), fy = psi * (vy[j] - vy[i]);
      if (r2 < p.gap * p.gap && r2 > 1e-9) {
        const r = Math.sqrt(r2), s = p.push * (1 - r / p.gap) / r;
        fx -= s * dx; fy -= s * dy;
      }
      ax[i] += fx; ay[i] += fy; ax[j] -= fx; ay[j] -= fy;
    }
  }
  for (let i = 0; i < n; i++) {
    // 산개 중에는 천천히 느려지면서 휘어 날아가고, 끝나면 평소 속력으로 돌아옵니다.
    const fly = flying?.[i] ? free : 0;
    const back = (1 - fly) * p.relax * (1 - Math.hypot(vx[i], vy[i]) / p.v0) - fly * 0.9;
    const bend = fly * f.turn[i];
    ax[i] += back * vx[i] - bend * vy[i];
    ay[i] += back * vy[i] + bend * vx[i];
    for (const c of f.pulls) {
      const dx = c.x - x[i], dy = c.y - y[i], d2 = dx * dx + dy * dy;
      const a = p.pull * Math.exp(-c.age / p.tau) / (1 + d2 / (p.reach * p.reach)) / Math.sqrt(d2 + 3600);
      ax[i] += a * dx;
      ay[i] += a * dy;
    }
  }
  for (let i = 0; i < n; i++) {
    vx[i] += ax[i] * dt;
    vy[i] += ay[i] * dt;
    x[i] = (((x[i] + vx[i] * dt) % W) + W) % W;
    y[i] = (((y[i] + vy[i] * dt) % H) + H) % H;
  }
  if (f.blast && (f.blast.age += dt) >= p.burst) f.blast = null;
  for (const c of f.pulls) c.age += dt;
  f.pulls = f.pulls.filter((c) => c.age < 8 * p.tau);
}
