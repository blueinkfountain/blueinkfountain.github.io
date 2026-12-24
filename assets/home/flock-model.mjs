// Cucker–Smale 무리 모형.
//
//   dx_i/dt = v_i
//   dv_i/dt = λ Σ_j ψ(|x_j − x_i|)(v_j − v_i),   ψ(r) = (1 + r²/R²)^(−β)
//
// 화면에서 멈추거나 뭉치지 않도록 네 가지를 더했습니다.
//   (1) 속력을 v0 근처로 되돌리는 항   (2) 아주 가까울 때의 약한 밀어냄
//   (3) 클릭한 곳으로 끌고, 시간이 지나면 e^(−t/τ)로 사라지는 힘
//   (4) 뭉친 한가운데를 클릭하면 burst초 동안 저마다 무작위 방향으로 빠르게 흩어짐. 그동안은 정렬을 끕니다.
// 공간은 위아래, 좌우가 이어진 원환면입니다. 길이 단위는 px, 시간 단위는 초입니다.
export const DEFAULTS = {
  lambda: 0.22, R: 80, beta: 1.6,      // 정렬
  v0: 34, relax: 0.8,                  // 평소 속력
  gap: 24, push: 25,                   // 밀어냄
  pull: 1100, tau: 0.45, reach: 520,   // 클릭
  crowd: 25,                           // 클릭한 곳의 밀도비 D가 이보다 크면 뭉친 것으로 보고 산개
  burst: 2.5, burstSpeed: 900, turn: 3, // 산개 시간(초), 최고 속력, 휘는 정도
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

// 점 c를 중심으로 무리가 얼마나 뭉쳐 있는가: 평균 밀도의 몇 배인지로 잽니다.
//
//   D(c) = (0.8 N / π r²) / (N / WH) = 0.8 WH / (π r²)
//
// r은 c에서 가까운 순서로 입자의 80%를 담는 원의 반지름(원환면 거리)입니다.
// 균일하게 퍼져 있으면 D ≈ 1이고, 화면 크기와 입자 수에 상관없이 비교할 수 있습니다.
// 멀리 남은 20%는 세지 않으므로 낙오자 몇 개에 흔들리지 않고,
// 가장자리를 클릭하면 r이 커지므로 한가운데를 클릭했을 때만 D가 큽니다.
export function density(f, cx, cy, share = 0.8) {
  const { n, width: W, height: H } = f;
  const d2 = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let dx = f.x[i] - cx, dy = f.y[i] - cy;
    dx -= W * Math.round(dx / W);
    dy -= H * Math.round(dy / H);
    d2[i] = dx * dx + dy * dy;
  }
  d2.sort();
  return (share * W * H) / (Math.PI * d2[Math.ceil(share * n) - 1]);
}

export function scatter(f, x, y, options = {}) {
  const p = { ...DEFAULTS, ...options };
  for (let i = 0; i < f.n; i++) {
    const angle = f.random() * 2 * Math.PI, speed = p.burstSpeed * (0.25 + 0.75 * f.random());
    f.vx[i] = speed * Math.cos(angle);
    f.vy[i] = speed * Math.sin(angle);
    f.turn[i] = p.turn * (2 * f.random() - 1);
  }
  f.pulls = [];
  f.blast = { x, y, age: 0 };
}

// 뭉친 한가운데면 산개, 아니면 그쪽으로 끌어당김
export function click(f, x, y, options = {}) {
  const p = { ...DEFAULTS, ...options };
  if (!f.blast && density(f, x, y) > p.crowd) scatter(f, x, y, options);
  else pullTo(f, x, y);
}

export function step(f, dt, options = {}) {
  const p = { ...DEFAULTS, ...options };
  const { n, width: W, height: H, x, y, vx, vy } = f;
  // 산개하는 동안 1, 마지막 0.5초에 걸쳐 0으로
  const free = f.blast ? Math.min(1, (p.burst - f.blast.age) / 0.5) : 0;
  const lambda = p.lambda * (1 - free);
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
    // 산개 중에는 천천히 느려지면서 휘어 날아가고, 끝나면 평소 속력으로 돌아옵니다.
    const back = (1 - free) * p.relax * (1 - Math.hypot(vx[i], vy[i]) / p.v0) - free * 0.9;
    const bend = free * f.turn[i];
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
