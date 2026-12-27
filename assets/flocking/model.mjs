// 여러 공간 위의 Cucker–Smale 모형 (모든 입자끼리 소통)
//
//   dx_i/dt = v_i
//   ∇_{x_i'} v_i = (1/N) Σ_j ψ_ij (P_{x_j→x_i} v_j − v_i),   ψ_ij = K (1 + d²/ρ²)^(−β) g_ij
//
// d는 측지선 거리, P는 최단 측지선을 따른 평행이동입니다. 평면과 3차원 공간에서는 d = |x_i − x_j|, P = 항등이라
// 원래의 Cucker–Smale 모형입니다. 척력, 결합력, 속력을 유지하는 항은 없습니다.
//
// g는 최단 측지선이 둘이 되는 곳(P가 정해지지 않는 곳)에서 0이 되는 인자입니다.
// 그다음으로 짧은 측지선과의 길이 차가 0이면 0, soft 이상이면 1입니다. 구면에서는 대척점에서 0입니다.
//
// 공간마다 다른 부분(거리, 평행이동, 측지선 운동)은 spaces.mjs에 있습니다.
export const DEFAULTS = { K: 1, rho: 1, beta: 0.25 };

export const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

export function createFlock(n) {
  return { n, x: new Float64Array(3 * n), v: new Float64Array(3 * n), t: 0, align: 1 };
}

// |v|²의 평균. 정렬이 어긋난 만큼 줄어들 뿐 늘지 않습니다.
export function energy(f) {
  let sum = 0;
  for (let i = 0; i < 3 * f.n; i++) sum += f.v[i] * f.v[i];
  return sum / f.n;
}
export const speed = (f) => Math.sqrt(energy(f));

const o = { d: 0, g: 0, p: new Float64Array(3), q: new Float64Array(3) };

// push(acc)를 주면 정렬 말고 다른 힘을 더할 수 있습니다. (블로그의 클릭)
// options.apart: 1로 표시된 입자는 누구와도 상호작용하지 않습니다. (클릭으로 흩어지는 동안)
export function step(f, dt, space, options = DEFAULTS, push) {
  const { K, rho, beta, apart } = options, { n, x, v } = f, acc = new Float64Array(3 * n);
  let agree = 0, total = 0;
  if (K > 0) {
    space.prepare(f);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        if (apart && (apart[i] || apart[j])) continue;
        space.pair(f, i, j, o); // o.p = g P v_j (x_i에서), o.q = g P v_i (x_j에서)
        if (o.g < 1e-6) continue;
        const w = (K / n) * (1 + (o.d * o.d) / (rho * rho)) ** -beta, a = 3 * i, b = 3 * j;
        let dot = 0, vi = 0, vj = 0;
        for (let k = 0; k < 3; k++) {
          acc[a + k] += w * (o.p[k] - o.g * v[a + k]);
          acc[b + k] += w * (o.q[k] - o.g * v[b + k]);
          dot += v[a + k] * o.p[k]; vi += v[a + k] * v[a + k]; vj += v[b + k] * v[b + k];
        }
        agree += w * dot; total += w * o.g * Math.sqrt(vi * vj);
      }
    }
  }
  f.align = total > 1e-15 ? agree / total : 1; // 1이면 소통하는 모든 쌍이 완전히 정렬
  push?.(acc);
  for (let i = 0; i < 3 * n; i++) v[i] += dt * acc[i];
  space.drift(f, dt);
  f.t += dt;
}
