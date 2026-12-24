// Cucker–Smale 무리 모형.
//
//   dx_i/dt = v_i
//   dv_i/dt = λ Σ_j ψ(|x_j − x_i|)(v_j − v_i),   ψ(r) = (1 + r²/R²)^(−β)
//
// 화면에서 멈추거나 뭉치지 않도록 네 가지를 더했습니다.
//   (1) 속력을 v0 근처로 되돌리는 항   (2) 아주 가까울 때의 약한 밀어냄
//   (3) 클릭한 곳으로 끌고, 시간이 지나면 e^(−t/τ)로 사라지는 힘
//   (4) period초마다 입자별로 무작위 방향의 힘을 잠깐 주어 흩어지게 함. 그동안 정렬은 약해졌다가 돌아옵니다.
// 공간은 위아래, 좌우가 이어진 원환면입니다. 길이 단위는 px, 시간 단위는 초입니다.
export const DEFAULTS = {
  lambda: 0.22, R: 80, beta: 1.6,      // 정렬
  v0: 34, relax: 0.8,                  // 평소 속력
  gap: 24, push: 90,                   // 밀어냄
  pull: 1100, tau: 0.45, reach: 520,   // 클릭
  period: 12, kick: 420, spread: 0.6,  // 주기적인 산개
};

export function createFlock(count, width, height, random = Math.random) {
  const f = { n: count, width, height, x: new Float64Array(count), y: new Float64Array(count),
    vx: new Float64Array(count), vy: new Float64Array(count),
    ux: new Float64Array(count), uy: new Float64Array(count), pulls: [], clock: 0, scatterAge: Infinity, random };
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

export function scatter(f) {
  for (let i = 0; i < f.n; i++) {
    const angle = f.random() * 2 * Math.PI;
    f.ux[i] = Math.cos(angle);
    f.uy[i] = Math.sin(angle);
  }
  f.scatterAge = 0;
  f.clock = 0;
}

export function step(f, dt, options = {}) {
  const p = { ...DEFAULTS, ...options };
  const { n, width: W, height: H, x, y, vx, vy } = f;
  if (f.clock >= p.period) scatter(f);
  const burst = Math.exp(-f.scatterAge / p.spread); // 산개 직후 1, 곧 0
  const lambda = p.lambda * (1 - burst);
  const ax = new Float64Array(n), ay = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      let dx = x[j] - x[i], dy = y[j] - y[i];
      dx -= W * Math.round(dx / W);
      dy -= H * Math.round(dy / H);
      const r2 = dx * dx + dy * dy;
      const psi = lambda * (1 + r2 / (p.R * p.R)) ** -p.beta;
      let fx = psi * (vx[j] - vx[i]), fy = psi * (vy[j] - vy[i]);
      if (r2 < p.gap * p.gap && r2 > 1e-9) {
        const r = Math.sqrt(r2), s = p.push * (1 - r / p.gap) / r;
        fx -= s * dx; fy -= s * dy;
      }
      ax[i] += fx; ay[i] += fy; ax[j] -= fx; ay[j] -= fy;
    }
  }
  for (let i = 0; i < n; i++) {
    const back = p.relax * (1 - Math.hypot(vx[i], vy[i]) / p.v0);
    ax[i] += back * vx[i] + p.kick * burst * f.ux[i];
    ay[i] += back * vy[i] + p.kick * burst * f.uy[i];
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
  f.clock += dt;
  f.scatterAge += dt;
  for (const c of f.pulls) c.age += dt;
  f.pulls = f.pulls.filter((c) => c.age < 8 * p.tau);
}
