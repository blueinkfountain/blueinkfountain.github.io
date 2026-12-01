/** Pure numerics for the Vector Field Lab (curl & divergence).
 * No DOM, eval, server, or external dependency. Formulas use the ODE Lab's
 * restricted LaTeX parser.
 */
import {compileLatex} from '../euler-method/latex.mjs';

export const MAX_COORD = 1e6;

const S = String.raw;

/** 2D presets. divFn / curlFn are the exact values, used by the tests. */
export const PRESETS_2D = Object.freeze({
  source: {
    group: 'Divergence', name: 'Source', eq: ['x', 'y'], div: '2', curl: '0', L: 3, probe: [0.6, 0.3],
    divFn: () => 2, curlFn: () => 0,
    note: S`원점에서 뿜어져 나오는 흐름. 작은 영역의 넓이가 \(A(t)=A_0e^{2t}\)로 커지고, 바람개비는 돌지 않는다.`,
  },
  sink: {
    group: 'Divergence', name: 'Sink', eq: ['-x', '-y'], div: '-2', curl: '0', L: 3, probe: [2, 1],
    divFn: () => -2, curlFn: () => 0,
    note: S`원점으로 모여드는 흐름. 넓이가 \(A_0e^{-2t}\)로 줄어든다. 입자 밀도가 원점 근처에서 커지는 것을 보라.`,
  },
  saddle: {
    group: 'Divergence', name: 'Saddle (pure strain)', eq: ['x', '-y'], div: '0', curl: '0', L: 3, probe: [0.4, 2],
    divFn: () => 0, curlFn: () => 0,
    note: S`\(x\)방향으로 늘어나고 \(y\)방향으로 줄어든다. 고리의 모양은 크게 변하지만 넓이와 바람개비의 방향은 그대로다.`,
  },
  rotation: {
    group: 'Curl', name: 'Rigid rotation', eq: ['-y', 'x'], div: '0', curl: '2', L: 3, probe: [1.5, 0],
    divFn: () => 0, curlFn: () => 2,
    note: S`강체 회전. 어디에 놓아도 바람개비는 \(\omega=\tfrac12\cdot 2=1\)로 반시계 방향으로 돌고, 넓이는 보존된다.`,
  },
  shear: {
    group: 'Curl', name: 'Shear flow', eq: ['y', '0'], div: '0', curl: '-1', L: 3, probe: [0, 0],
    divFn: () => 0, curlFn: () => -1,
    note: S`유선은 모두 직선인데도 curl \(\neq 0\). 위쪽이 더 빨라서 바람개비가 시계 방향(\(\omega=-\tfrac12\))으로 돈다.`,
  },
  vortex: {
    group: 'Curl', name: 'Irrotational vortex', eq: [S`\frac{-y}{x^2+y^2}`, S`\frac{x}{x^2+y^2}`], div: '0', curl: S`0\ \ ((x,y)\neq 0)`, L: 3, probe: [1.5, 0],
    divFn: () => 0, curlFn: () => 0,
    note: S`입자는 원점 주위를 돌지만 원점 밖에서는 curl \(=0\). 바람개비는 방향을 유지한 채 공전만 한다 — 강체 회전과 비교해 보라.`,
  },
  taylor: {
    group: 'Curl', name: 'Taylor–Green cells', eq: [S`\sin(x)\cos(y)`, S`-\cos(x)\sin(y)`], div: '0', curl: S`2\sin x\sin y`, L: 3.2, probe: [0.9, 0.9],
    divFn: () => 0, curlFn: (x, y) => 2 * Math.sin(x) * Math.sin(y),
    note: S`회전 방향이 번갈아 나타나는 소용돌이 격자. 배경을 Curl로 바꾸면 부호가 체스판처럼 바뀐다.`,
  },
  spiral: {
    group: 'Both', name: 'Spiral sink', eq: ['-0.3x-y', 'x-0.3y'], div: '-0.6', curl: '2', L: 3, probe: [2, 0],
    divFn: () => -0.6, curlFn: () => 2,
    note: S`회전과 수축이 동시에: 바람개비는 \(\omega=1\)로 돌고, 고리의 넓이는 \(e^{-0.6t}\)로 줄어든다.`,
  },
  pulse: {
    group: 'Time-dependent', name: 'Pulsating source', eq: [S`x\cos(t)`, S`y\cos(t)`], div: S`2\cos t`, curl: '0', L: 3, probe: [0.6, 0.4],
    divFn: (x, y, t) => 2 * Math.cos(t), curlFn: () => 0,
    note: S`\(t\)에 따라 source와 sink가 번갈아 나타난다. \(A(t)=A_0e^{2\sin t}\): 넓이가 커졌다 작아졌다를 반복한다.`,
  },
  oscillating: {
    group: 'Time-dependent', name: 'Oscillating rotation', eq: [S`-y\cos(t)`, S`x\cos(t)`], div: '0', curl: S`2\cos t`, L: 3, probe: [1.2, 0],
    divFn: () => 0, curlFn: (x, y, t) => 2 * Math.cos(t),
    note: S`회전 방향이 주기적으로 바뀐다. 바람개비 각도 \(\theta(t)=\sin t\): 앞뒤로 흔들린다.`,
  },
});

export const PRESETS_3D = Object.freeze({
  source: {
    group: 'Divergence', name: 'Source', eq: ['x', 'y', 'z'], div: '3', curl: S`\mathbf 0`, L: 3, probe: [0.5, 0.3, 0.2],
    divFn: () => 3, curlFn: () => [0, 0, 0],
    note: S`모든 방향으로 퍼지는 흐름. 작은 구의 부피가 \(V_0e^{3t}\)로 커진다.`,
  },
  strain: {
    group: 'Divergence', name: 'Axial strain', eq: ['x', 'y', '-2z'], div: '0', curl: S`\mathbf 0`, L: 3, probe: [0.3, 0.3, 2],
    divFn: () => 0, curlFn: () => [0, 0, 0],
    note: S`\(x,y\)로 늘어나고 \(z\)로 눌린다. 구가 납작한 원반이 되지만 부피는 보존된다.`,
  },
  rotation: {
    group: 'Curl', name: 'Rotation about z', eq: ['-y', 'x', '0'], div: '0', curl: S`(0,\,0,\,2)`, L: 3, probe: [1.5, 0, 0],
    divFn: () => 0, curlFn: () => [0, 0, 2],
    note: S`\(z\)축 둘레의 강체 회전. 축이 \(z\)인 바람개비는 \(\omega=1\)로 돌고, 축이 \(x\)나 \(y\)이면 돌지 않는다.`,
  },
  helix: {
    group: 'Curl', name: 'Helical flow', eq: ['-y', 'x', '0.5'], div: '0', curl: S`(0,\,0,\,2)`, L: 3, probe: [1.5, 0, -2],
    divFn: () => 0, curlFn: () => [0, 0, 2],
    note: S`회전하며 위로 올라가는 나선 흐름. 균일한 \(z\)성분은 발산과 회전에 영향을 주지 않는다.`,
  },
  shear: {
    group: 'Curl', name: 'Shear flow', eq: ['z', '0', '0'], div: '0', curl: S`(0,\,1,\,0)`, L: 3, probe: [0, 0, 0],
    divFn: () => 0, curlFn: () => [0, 1, 0],
    note: S`\(x\)방향 속도가 높이 \(z\)에 따라 달라진다. \(\nabla\times\mathbf F=(0,1,0)\): 축이 \(y\)인 바람개비만 돈다.`,
  },
  abc: {
    group: 'Curl', name: 'ABC flow', eq: [S`\sin(z)+\cos(y)`, S`\sin(x)+\cos(z)`, S`\sin(y)+\cos(x)`], div: '0', curl: S`\mathbf F`, L: 3, probe: [0, 0, 0],
    divFn: () => 0,
    curlFn: (x, y, z) => [Math.sin(z) + Math.cos(y), Math.sin(x) + Math.cos(z), Math.sin(y) + Math.cos(x)],
    note: S`Arnold–Beltrami–Childress 흐름: \(\nabla\times\mathbf F=\mathbf F\), \(\nabla\cdot\mathbf F=0\). 부피는 보존되지만 궤적은 혼돈적이다.`,
  },
  spiral: {
    group: 'Both', name: 'Spiral sink', eq: ['-0.2x-y', 'x-0.2y', '-0.2z'], div: '-0.6', curl: S`(0,\,0,\,2)`, L: 3, probe: [2, 0, 1],
    divFn: () => -0.6, curlFn: () => [0, 0, 2],
    note: S`회전하며 수축: 바람개비는 \(z\)축 방향으로 \(\omega=1\)로 돌고, 부피는 \(e^{-0.6t}\)로 줄어든다.`,
  },
  pulse: {
    group: 'Time-dependent', name: 'Pulsating source', eq: [S`x\cos(t)`, S`y\cos(t)`, S`z\cos(t)`], div: S`3\cos t`, curl: S`\mathbf 0`, L: 3, probe: [0.5, 0.5, 0.5],
    divFn: (x, y, z, t) => 3 * Math.cos(t), curlFn: () => [0, 0, 0],
    note: S`부피가 \(V_0e^{3\sin t}\)로 커졌다 작아졌다를 반복한다.`,
  },
});

/** Accept "P = ..." / "P(x,y,t) = ..." or just the right-hand side. */
export function fieldRhs(input, name) {
  let text = String(input).trim();
  const eq = text.indexOf('=');
  if (eq >= 0) {
    const lhs = text.slice(0, eq).replace(/\s+/g, '');
    if (!new RegExp(`^${name}(\\([xyzt,]*\\))?$`).test(lhs)) throw new SyntaxError(`Expected ${name} on the left.`);
    text = text.slice(eq + 1);
  }
  return text;
}

/** Compile component formulas to F(p, t) -> number[]. */
export function compileField(expressions, dim) {
  if (![2, 3].includes(dim) || expressions.length !== dim) throw new RangeError('Field must have 2 or 3 components.');
  const names = dim === 3 ? ['P', 'Q', 'R'] : ['P', 'Q'];
  const vars = dim === 3 ? ['x', 'y', 'z', 't'] : ['x', 'y', 't'];
  const fs = expressions.map((s, i) => {
    try { return compileLatex(fieldRhs(s, names[i]), vars); }
    catch (e) { throw new SyntaxError(`${names[i]}: ${e.message}`); }
  });
  return dim === 3
    ? (p, t) => [fs[0](p[0], p[1], p[2], t), fs[1](p[0], p[1], p[2], t), fs[2](p[0], p[1], p[2], t)]
    : (p, t) => [fs[0](p[0], p[1], t), fs[1](p[0], p[1], t)];
}

/** True when F changes with t at a handful of sample points. */
export function isTimeDependent(F, dim) {
  const rng = makeRng(7);
  for (let k = 0; k < 16; k++) {
    const p = Array.from({length: dim}, () => 4 * rng() - 2);
    const a = F(p, 0.37), b = F(p, 1.91);
    for (let i = 0; i < dim; i++) {
      if (!Number.isFinite(a[i]) || !Number.isFinite(b[i])) continue;
      if (Math.abs(a[i] - b[i]) > 1e-12 * (1 + Math.abs(a[i]))) return true;
    }
  }
  return false;
}

/** Fourth-order central differences: J[i][j] = ∂F_i/∂x_j. */
export function jacobian(F, p, t, h = 1e-3) {
  const d = p.length, J = Array.from({length: d}, () => new Array(d).fill(0));
  for (let j = 0; j < d; j++) {
    const at = s => { const q = p.slice(); q[j] += s * h; return F(q, t); };
    const a = at(-2), b = at(-1), c = at(1), e = at(2);
    for (let i = 0; i < d; i++) {
      const v = (a[i] - 8 * b[i] + 8 * c[i] - e[i]) / (12 * h);
      if (!Number.isFinite(v)) return null;
      J[i][j] = v;
    }
  }
  return J;
}

/** Divergence and curl at p. In 2D curl is the scalar (∇×F)·k. */
export function divCurl(F, p, t, h = 1e-3) {
  const J = jacobian(F, p, t, h);
  if (!J) return null;
  let div = 0;
  for (let i = 0; i < p.length; i++) div += J[i][i];
  const curl = p.length === 2
    ? J[1][0] - J[0][1]
    : [J[2][1] - J[1][2], J[0][2] - J[2][0], J[1][0] - J[0][1]];
  return {J, div, curl};
}

/** One RK4 or Euler step of s' = deriv(s, t). Returns null on failure / blow-up. */
export function integrateStep(deriv, s, t, h, method = 'rk4') {
  const ok = v => Array.isArray(v) && v.length === s.length && v.every(Number.isFinite);
  const add = (a, k, f) => a.map((v, i) => v + f * k[i]);
  const k1 = deriv(s, t);
  if (!ok(k1)) return null;
  let next;
  if (method === 'euler') next = add(s, k1, h);
  else {
    const k2 = deriv(add(s, k1, h / 2), t + h / 2); if (!ok(k2)) return null;
    const k3 = deriv(add(s, k2, h / 2), t + h / 2); if (!ok(k3)) return null;
    const k4 = deriv(add(s, k3, h), t + h); if (!ok(k4)) return null;
    next = s.map((v, i) => v + h * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]) / 6);
  }
  return next.every(v => Number.isFinite(v) && Math.abs(v) < MAX_COORD) ? next : null;
}

/** Signed shoelace area of a closed polygon given as flat [x0,y0,x1,y1,...]. */
export function polygonArea(xy) {
  let a = 0;
  const n = xy.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    a += xy[2 * i] * xy[2 * j + 1] - xy[2 * j] * xy[2 * i + 1];
  }
  return a / 2;
}

/** Latitude–longitude unit sphere: points, triangles, and wire lines. */
export function sphereMesh(nLat = 10, nLon = 16) {
  const pts = [[0, 0, 1]];
  for (let r = 1; r < nLat; r++) {
    const th = Math.PI * r / nLat;
    for (let j = 0; j < nLon; j++) {
      const ph = 2 * Math.PI * j / nLon;
      pts.push([Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)]);
    }
  }
  pts.push([0, 0, -1]);
  const south = pts.length - 1, idx = (r, j) => 1 + (r - 1) * nLon + ((j % nLon) + nLon) % nLon;
  const tris = [], rings = [], meridians = [];
  for (let j = 0; j < nLon; j++) tris.push(0, idx(1, j), idx(1, j + 1));
  for (let r = 1; r < nLat - 1; r++) for (let j = 0; j < nLon; j++) {
    tris.push(idx(r, j), idx(r + 1, j), idx(r + 1, j + 1));
    tris.push(idx(r, j), idx(r + 1, j + 1), idx(r, j + 1));
  }
  for (let j = 0; j < nLon; j++) tris.push(south, idx(nLat - 1, j + 1), idx(nLat - 1, j));
  for (let r = 1; r < nLat; r++) rings.push(Array.from({length: nLon + 1}, (_, j) => idx(r, j)));
  for (let j = 0; j < nLon; j += 2) meridians.push([0, ...Array.from({length: nLat - 1}, (_, r) => idx(r + 1, j)), south]);
  return {unit: Float64Array.from(pts.flat()), tris: Uint16Array.from(tris), rings, meridians};
}

/** Signed volume enclosed by a closed triangle mesh (flat xyz points). */
export function meshVolume(pts, tris) {
  let v = 0;
  for (let k = 0; k < tris.length; k += 3) {
    const a = 3 * tris[k], b = 3 * tris[k + 1], c = 3 * tris[k + 2];
    const cx = pts[b + 1] * pts[c + 2] - pts[b + 2] * pts[c + 1];
    const cy = pts[b + 2] * pts[c] - pts[b] * pts[c + 2];
    const cz = pts[b] * pts[c + 1] - pts[b + 1] * pts[c];
    v += pts[a] * cx + pts[a + 1] * cy + pts[a + 2] * cz;
  }
  return v / 6;
}

/** Deterministic xorshift generator in [0, 1). */
export function makeRng(seed = 1) {
  let s = seed >>> 0 || 0x6d2b79f5;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
}

export const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
export const norm = a => Math.sqrt(dot(a, a));
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const normalize = a => { const n = norm(a); return n > 0 ? a.map(v => v / n) : a.slice(); };
/** Rotate u (perpendicular to unit n) by angle a about n. */
export const rotateAbout = (u, n, a) => {
  const w = cross(n, u), c = Math.cos(a), s = Math.sin(a);
  return u.map((v, i) => v * c + w[i] * s);
};
/** A unit vector perpendicular to unit n. */
export function perpendicular(n) {
  const k = [0, 1, 2].reduce((m, i) => Math.abs(n[i]) < Math.abs(n[m]) ? i : m, 0);
  const e = [0, 0, 0]; e[k] = 1;
  return normalize(cross(n, e));
}
