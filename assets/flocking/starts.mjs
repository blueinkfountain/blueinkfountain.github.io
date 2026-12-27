// 처음 상태. 모두 { x, v }를 채워 돌려줍니다.
//   s: 속력, length: 처음에 퍼진 길이, offset: 곡선에서 벗어난 거리, noise: 방향의 흔들림 (라디안)
import { createFlock } from './model.mjs';

export const START = { n: 100, s: 0.3, length: 1.2, offset: 0.05, noise: 0.2 };
const gauss = (random) => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());

// 접평면에 내린 뒤 길이를 s로
function aim(space, x, i, v, s) {
  if (space.normal) {
    const n = space.normal(x, i), d = v[0] * n[0] + v[1] * n[1] + v[2] * n[2];
    v = v.map((t, k) => t - d * n[k]);
  }
  const m = Math.hypot(...v) || 1;
  return v.map((t) => (t * s) / m);
}
// 접평면에서 각 t만큼 돌립니다. 3차원 공간이면 무작위 축으로 돌립니다.
function twist(space, x, i, v, t, random) {
  let n = space.normal ? space.normal(x, i) : [0, 0, 1];
  if (space.id === 'space') {
    const u = [gauss(random), gauss(random), gauss(random)], q = v[0] ** 2 + v[1] ** 2 + v[2] ** 2 || 1;
    const d = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / q, w = u.map((c, k) => c - d * v[k]), m = Math.hypot(...w);
    n = w.map((c) => c / m);
  }
  const c = [n[1] * v[2] - n[2] * v[1], n[2] * v[0] - n[0] * v[2], n[0] * v[1] - n[1] * v[0]];
  return v.map((a, k) => a * Math.cos(t) + c[k] * Math.sin(t));
}

// 표면에 고르게 놓인 점
function anywhere(space, random) {
  const x = [0, 0, 0];
  if (space.id === 'sphere') { for (let k = 0; k < 3; k++) x[k] = gauss(random); space.project(x, 0); return x; }
  if (space.id === 'torus') {
    const { R, r } = space;
    let t;
    do t = 2 * Math.PI * random(); while (random() * (R + r) > R + r * Math.cos(t));
    const p = 2 * Math.PI * random(), q = R + r * Math.cos(t);
    return [q * Math.cos(p), q * Math.sin(p), r * Math.sin(t)];
  }
  if (space.id === 'eight') {
    const { vertices: V, faces: F } = space;
    if (!space.sums) {
      let sum = 0;
      space.sums = Float64Array.from({ length: F.length / 3 }, (_, q) => {
        const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((e) => V[3 * F[3 * q + k] + e]));
        const u = b.map((t, e) => t - a[e]), w = c.map((t, e) => t - a[e]);
        return (sum += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]));
      });
    }
    const goal = random() * space.sums.at(-1);
    let q = 0, hi = space.sums.length - 1;
    while (q < hi) { const m = (q + hi) >> 1; if (space.sums[m] < goal) q = m + 1; else hi = m; }
    let a = random(), b = random();
    if (a + b > 1) { a = 1 - a; b = 1 - b; }
    for (let k = 0; k < 3; k++) x[k] = (1 - a - b) * V[3 * F[3 * q] + k] + a * V[3 * F[3 * q + 1] + k] + b * V[3 * F[3 * q + 2] + k];
    space.project(x, 0);
    return x;
  }
  return x;
}

// 닫힌 측지선 위의 점과 접선: from에서 dir로 출발해 한 바퀴를 잘게 따라갑니다. (대칭면 위의 곡선이라 벗어나지 않습니다.)
function loop(space, from, dir) {
  const f = { n: 1, x: Float64Array.from(from), v: Float64Array.from(dir) }, h = 0.004, out = [];
  space.project(f.x, 0);
  const flat = [0, 1, 2].find((k) => Math.abs(from[k]) < 1e-12 && Math.abs(dir[k]) < 1e-12);
  for (let q = 0; q < 5000; q++) {
    out.push([[...f.x], [...f.v]]);
    space.drift(f, h);
    if (flat !== undefined) { f.x[flat] = 0; f.v[flat] = 0; }
    if (q > 50 && Math.hypot(...from.map((t, k) => t - f.x[k])) < 0.9 * h) break;
  }
  return { points: out, length: out.length * h, at(s) { const m = out.length; return out[((Math.round(s / h) % m) + m) % m]; } };
}
export function loops(space) {
  if (space.id === 'sphere') return { great: loop(space, [1, 0, 0], [0, 1, 0]) };
  if (space.id === 'torus') return { outer: loop(space, [space.R + space.r, 0, 0], [0, 1, 0]), inner: loop(space, [space.R - space.r, 0, 0], [0, 1, 0]) };
  if (space.id === 'eight') {
    const { R, r, c } = space;
    return { outer: loop(space, [0, 0, c + R + r], [1, 0, 0]), top: loop(space, [0, 0, c + R - r], [1, 0, 0]), bottom: loop(space, [0, 0, -c - R + r], [1, 0, 0]) };
  }
  return {};
}

// 곡선의 center에서 길이 length만큼 퍼져 같은 방향으로 가는 무리를 i0부터 n개
function along(space, f, i0, n, curve, { s, length, offset, noise }, random, center = 0) {
  for (let i = 3 * i0; i < 3 * (i0 + n); i += 3) {
    const [p, t] = curve.at(center + length * (random() - 0.5)), m = space.normal(p, 0), d = offset * gauss(random);
    const side = [m[1] * t[2] - m[2] * t[1], m[2] * t[0] - m[0] * t[2], m[0] * t[1] - m[1] * t[0]];
    for (let k = 0; k < 3; k++) f.x[i + k] = p[k] + d * side[k];
    space.project(f.x, i);
    f.v.set(twist(space, f.x, i, aim(space, f.x, i, t, s), noise * gauss(random), random), i);
  }
}

export const STARTS = {
  plane: [['together', '한쪽으로 가는 무리'], ['random', '무작위 방향']],
  space: [['together', '한쪽으로 가는 무리'], ['random', '무작위 방향']],
  sphere: [['great', '대원을 따라'], ['random', '전체에 무작위']],
  torus: [['outer', '바깥 적도를 따라'], ['inner', '안쪽 적도를 따라'], ['both', '두 적도에 반씩'], ['random', '전체에 무작위']],
  eight: [['outer', '바깥 둘레를 따라'], ['top', '한 구멍을 따라'], ['both', '바깥과 두 구멍'], ['random', '전체에 무작위']],
};

export function start(space, kind, options = {}, random = Math.random) {
  const p = { ...START, ...options }, f = createFlock(p.n), n = p.n;
  if (!space.normal) {
    const three = space.dimension === 3;
    for (let i = 0; i < 3 * n; i += 3) {
      let q;
      do q = [2 * random() - 1, 2 * random() - 1, three ? 2 * random() - 1 : 0]; while (Math.hypot(...q) > 1);
      f.x.set(q.map((t) => (t * p.length) / 2), i);
      const v = kind === 'together' ? twist(space, f.x, i, [p.s, 0, 0], p.noise * gauss(random), random) : aim(space, f.x, i, [gauss(random), gauss(random), three ? gauss(random) : 0], p.s);
      f.v.set(v, i);
    }
    return f;
  }
  if (kind === 'random') {
    for (let i = 0; i < 3 * n; i += 3) {
      f.x.set(anywhere(space, random), i);
      f.v.set(aim(space, f.x, i, [gauss(random), gauss(random), gauss(random)], p.s), i);
    }
    return f;
  }
  space.loops ??= loops(space);
  if (kind === 'both') {
    const names = Object.keys(space.loops), first = Math.round(n / 2), rest = names.slice(1);
    along(space, f, 0, first, space.loops.outer, p, random);
    rest.forEach((name, k) => {
      const a = first + Math.round(((n - first) * k) / rest.length), b = first + Math.round(((n - first) * (k + 1)) / rest.length);
      along(space, f, a, b - a, space.loops[name], { ...p, length: Math.min(p.length, 0.8 * space.loops[name].length) }, random);
    });
  } else along(space, f, 0, n, space.loops[kind], p, random);
  return f;
}
