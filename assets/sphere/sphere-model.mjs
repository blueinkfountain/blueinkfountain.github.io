// 단위구면 위의 Cucker–Smale 무리.
//
// 바탕: S.-H. Choi, D. Kwon, H. Seo, "Cucker-Smale type flocking models on a sphere" (arXiv:2010.10693), 식 (1.2)
//
//   dx_i/dt = v_i
//   dv_i/dt = −|v_i|² x_i + (1/N) Σ_j ψ_ij (R_{x_j x_i} v_j − v_i) + (σ/N) Σ_k (x_k − <x_i,x_k> x_i)
//
// R_{x_j x_i}는 x_j에서 x_i로 대원을 따라 옮기는 회전(평행이동)입니다.
// 논문의 조건 ψ(2) = 0, ψ'(2) < 0을 만족하도록 ψ(r) = K (1 − r²/4) (1 + r²/ρ²)^(−β)로 두었습니다.
// c = <x_i,x_j>이면 1 − r²/4 = (1 + c)/2이고, v_j ⊥ x_j일 때
//   R_{x_j x_i} v_j = v_j − <x_i,v_j>/(1 + c) (x_i + x_j)
// 이므로 ψR에서 대척점의 특이점 1/(1 + c)이 약분됩니다.
//
// 논문에 없는 항 (화면용): (1) 속력을 v0 근처로 유지  (2) 아주 가까울 때의 밀어냄
// (3) 클릭한 곳으로 끄는 힘과 그동안의 저항, 전체의 절반 이상이 뭉친 덩어리를
// 클릭했을 때의 산개. 그 덩어리만 흩어지고, 처음 apart초 동안은 누구와도 상호작용하지 않습니다.
// 결합력 σ는 0이 기본값입니다. 크게 하면 한곳에 모여 화면이 비어 버립니다.
import { clump, CLUMP } from '../flocking/clump.mjs';

export const DEFAULTS = {
  K: 48, rho: 0.3, beta: 1.6, sigma: 0,
  v0: 0.045, relax: 0.6,
  gap: 0.07, push: 0.25,
  pull: 8, tau: 0.55, reach: 4, drag: 4,
  ...CLUMP, apart: 1.5, burst: 2.5, burstSpeed: 1.7, turn: 2,
};

const dot = (a, i, b, j) => a[i] * b[j] + a[i + 1] * b[j + 1] + a[i + 2] * b[j + 2];

export function createFlock(n, random = Math.random) {
  const f = { n, x: new Float64Array(3 * n), v: new Float64Array(3 * n), turn: new Float64Array(n), pulls: [], blast: null, random };
  for (let i = 0; i < 3 * n; i += 3) {
    const z = 2 * random() - 1, a = 2 * Math.PI * random(), s = Math.sqrt(1 - z * z);
    f.x.set([s * Math.cos(a), s * Math.sin(a), z], i);
  }
  for (let i = 0; i < n; i++) head(f, i, DEFAULTS.v0);
  return f;
}

// i번째 입자의 속도를 무작위 접선 방향, 주어진 속력으로
function head(f, i, speed) {
  const k = 3 * i, { x, v } = f;
  const axis = Math.abs(x[k]) < 0.8 ? [1, 0, 0] : [0, 1, 0];
  const e = cross([x[k], x[k + 1], x[k + 2]], axis), m = Math.hypot(...e);
  const u = e.map((c) => c / m), w = cross([x[k], x[k + 1], x[k + 2]], u);
  const a = 2 * Math.PI * f.random();
  for (let c = 0; c < 3; c++) v[k + c] = speed * (Math.cos(a) * u[c] + Math.sin(a) * w[c]);
}

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// who: 흩어질 입자 (1로 표시)
export function scatter(f, c, who, options = {}) {
  const p = { ...DEFAULTS, ...options };
  for (let i = 0; i < f.n; i++) {
    if (!who[i]) continue;
    head(f, i, p.burstSpeed * (0.25 + 0.75 * f.random()));
    f.turn[i] = p.turn * (2 * f.random() - 1);
  }
  f.pulls = [];
  f.blast = { c, age: 0, who };
}

// 클릭한 곳의 덩어리
export function clumpAt(f, c, p = DEFAULTS) {
  return clump(f.n, 4 * Math.PI, (i, j) => 2 - 2 * dot(f.x, 3 * i, f.x, 3 * j), (i) => 2 - 2 * dot(f.x, 3 * i, c, 0), p);
}

export function click(f, c, options = {}) {
  const p = { ...DEFAULTS, ...options };
  const who = f.blast ? null : clumpAt(f, c, p);
  if (who) scatter(f, c, who, options);
  else {
    f.pulls.push({ c, age: 0 });
    if (f.pulls.length > 4) f.pulls.shift();
  }
}

export function step(f, dt, options = {}) {
  const p = { ...DEFAULTS, ...options };
  const { n, x, v } = f, a = new Float64Array(3 * n);
  const free = f.blast ? Math.min(1, (p.burst - f.blast.age) / 0.5) : 0; // 산개 중 1
  const flying = f.blast?.who, apart = f.blast && f.blast.age < p.apart ? flying : null;
  const K = p.K / n, gap2 = p.gap * p.gap;
  const grip = f.pulls.reduce((m, c) => Math.max(m, Math.exp(-c.age / p.tau)), 0); // 끌리는 동안의 저항: 지나쳐 돌지 않게
  const mean = [0, 0, 0];
  for (let i = 0; i < 3 * n; i++) mean[i % 3] += x[i] / n;

  for (let i = 0; i < 3 * n; i += 3) {
    for (let j = i + 3; j < 3 * n; j += 3) {
      if (apart && (apart[i / 3] || apart[j / 3])) continue;
      const c = dot(x, i, x, j), r2 = Math.max(0, 2 - 2 * c);
      const w = (K / 2) * (1 + r2 / (p.rho * p.rho)) ** -p.beta;
      const bi = dot(x, i, v, j), bj = dot(x, j, v, i), q = 1 + c;
      let near = 0;
      if (r2 < gap2 && r2 > 1e-12) { const r = Math.sqrt(r2); near = (p.push * (1 - r / p.gap)) / r; }
      for (let k = 0; k < 3; k++) {
        const s = x[i + k] + x[j + k], d = q * (v[j + k] - v[i + k]);
        a[i + k] += w * (d - bi * s) + near * (x[i + k] - x[j + k]);
        a[j + k] += w * (-d - bj * s) + near * (x[j + k] - x[i + k]);
      }
    }
  }

  for (let i = 0; i < 3 * n; i += 3) {
    const speed = Math.sqrt(dot(v, i, v, i));
    const fly = flying?.[i / 3] ? free : 0;
    const back = (1 - fly) * p.relax * (1 - speed / p.v0) - fly * 0.9, bend = fly * f.turn[i / 3];
    const X = [x[i], x[i + 1], x[i + 2]], side = cross(X, [v[i], v[i + 1], v[i + 2]]);
    for (let k = 0; k < 3; k++) a[i + k] += back * v[i + k] + bend * side[k] + p.sigma * mean[k];
    for (const { c, age } of f.pulls) {
      const r2 = 2 - 2 * dot(x, i, c, 0);
      const g = (p.pull * Math.exp(-age / p.tau)) / (1 + r2 / (p.reach * p.reach)) / Math.sqrt(r2 + 0.0025);
      for (let k = 0; k < 3; k++) a[i + k] += g * c[k];
    }
    // 가속도를 접평면에 투영하고, 구심력 부분은 대원을 따라 정확히 움직여 처리합니다.
    const slow = p.drag * grip;
    const normal = dot(a, i, x, i);
    for (let k = 0; k < 3; k++) v[i + k] += (a[i + k] - normal * x[i + k] - slow * v[i + k]) * dt;
  }
  for (let i = 0; i < 3 * n; i += 3) {
    const speed = Math.sqrt(dot(v, i, v, i));
    if (speed > 1e-12) {
      const cos = Math.cos(speed * dt), sin = Math.sin(speed * dt);
      for (let k = 0; k < 3; k++) {
        const X = x[i + k], V = v[i + k] / speed;
        x[i + k] = X * cos + V * sin;
        v[i + k] = speed * (V * cos - X * sin);
      }
    }
    const m = Math.sqrt(dot(x, i, x, i));
    for (let k = 0; k < 3; k++) x[i + k] /= m;
    const t = dot(v, i, x, i);
    for (let k = 0; k < 3; k++) v[i + k] -= t * x[i + k];
  }
  for (const c of f.pulls) c.age += dt;
  f.pulls = f.pulls.filter((c) => c.age < 8 * p.tau);
  if (f.blast && (f.blast.age += dt) >= p.burst) f.blast = null;
}
