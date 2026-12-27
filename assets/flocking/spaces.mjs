// 공간마다의 거리, 평행이동, 측지선 운동.
//   prepare(f): 한 단계의 계산 준비      pair(f, i, j, o): 거리 o.d, 인자 o.g, 옮긴 속도 g P v_j, g P v_i
//   drift(f, dt): 측지선을 따라 이동      normal(x): 바깥 법선 (곡면만)
//   toward(f, i, out, c): i번째 입자에서 점 c로 가는 방향 (가까우면 짧아짐). area: 넓이. 둘 다 클릭에만 씁니다.
import { smooth } from './model.mjs';

const dot = (a, i, b, j) => a[i] * b[j] + a[i + 1] * b[j + 1] + a[i + 2] * b[j + 2];
const bytes = (text) => {
  const raw = atob(text), out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out.buffer;
};

// 벡터 d를 방향으로. 길이가 0.12보다 짧으면 그만큼 줄입니다.
function ease(d, out) {
  const m = Math.max(Math.hypot(...d), 0.12);
  for (let k = 0; k < 3; k++) out[k] = d[k] / m;
}

// ───── 평면과 3차원 공간 ─────
function flat(id, dimension) {
  return {
    id, dimension, area: 4, prepare() {},
    toward: ({ x }, i, out, c) => ease(c.map((t, k) => t - x[3 * i + k]), out),
    pair({ x, v }, i, j, o) {
      const a = 3 * i, b = 3 * j;
      o.d = Math.hypot(x[a] - x[b], x[a + 1] - x[b + 1], x[a + 2] - x[b + 2]);
      o.g = 1;
      for (let k = 0; k < 3; k++) { o.p[k] = v[b + k]; o.q[k] = v[a + k]; }
    },
    drift({ x, v }, dt) { for (let i = 0; i < x.length; i++) x[i] += dt * v[i]; },
  };
}
export const plane = () => flat('plane', 2);
export const space = () => flat('space', 3);

// n에 수직인 v를 m에 수직이 되도록 최소로 돌립니다.
function turn(v, i, n, m, out, k) {
  const c = 1 + n[0] * m[0] + n[1] * m[1] + n[2] * m[2], s = (v[i] * m[0] + v[i + 1] * m[1] + v[i + 2] * m[2]) / c;
  for (let q = 0; q < 3; q++) out[k + q] = v[i + q] - s * (n[q] + m[q]);
}

// 곡면 F = 0: x + dt v를 표면에 내리고 속도는 새 접평면으로 돌립니다. 속력은 그대로입니다.
function surfaceDrift(project, normal) {
  return ({ n, x, v }, dt) => {
    for (let i = 0; i < 3 * n; i += 3) {
      const a = normal(x, i);
      // 앞 단계의 힘에 남은 법선 성분을 지웁니다.
      const off = v[i] * a[0] + v[i + 1] * a[1] + v[i + 2] * a[2];
      for (let k = 0; k < 3; k++) v[i + k] -= off * a[k];
      for (let k = 0; k < 3; k++) x[i + k] += dt * v[i + k];
      project(x, i);
      turn(v, i, a, normal(x, i), v, i);
    }
  };
}

// ───── 단위구면 ─────  P는 S.-H. Choi, D. Kwon, H. Seo (arXiv:2010.10693)의 회전 연산자와 같습니다.
export function sphere({ soft = 0.3 } = {}) {
  const normal = (x, i) => { const m = Math.hypot(x[i], x[i + 1], x[i + 2]); return [x[i] / m, x[i + 1] / m, x[i + 2] / m]; };
  const project = (x, i) => { const n = normal(x, i); x[i] = n[0]; x[i + 1] = n[1]; x[i + 2] = n[2]; };
  return {
    id: 'sphere', dimension: 2, area: 4 * Math.PI, normal, project, prepare() {}, drift: surfaceDrift(project, normal),
    distance: (x, y, z) => Math.hypot(x, y, z) - 1,
    toward({ x }, i, out, c) {
      const a = 3 * i, o = c[0] * x[a] + c[1] * x[a + 1] + c[2] * x[a + 2], d = c.map((t, k) => t - o * x[a + k]);
      const m = Math.hypot(...d), arc = Math.atan2(m, o); // 대원을 따라 남은 거리
      ease(d.map((t) => (m > 1e-9 ? (t * arc) / m : 0)), out);
    },
    pair({ x, v }, i, j, o) {
      const a = 3 * i, b = 3 * j, c = Math.max(-1, Math.min(1, dot(x, a, x, b)));
      o.d = Math.acos(c);
      o.g = smooth((2 * (Math.PI - o.d)) / soft);
      if (o.g < 1e-6) return;
      const s = (o.g * dot(x, a, v, b)) / (1 + c), t = (o.g * dot(x, b, v, a)) / (1 + c);
      for (let k = 0; k < 3; k++) {
        const m = x[a + k] + x[b + k];
        o.p[k] = o.g * v[b + k] - s * m;
        o.q[k] = o.g * v[a + k] - t * m;
      }
    },
  };
}

// 가까운 두 점(직선 거리 < near): 최단 측지선 대신 법선을 맞추는 최소 회전을 씁니다.
function close(f, N, i, j, o) {
  const a = 3 * i, b = 3 * j, { x, v } = f, c = dot(N, a, N, b), s = dot(N, a, v, b) / (1 + c), t = dot(N, b, v, a) / (1 + c);
  const chord = Math.hypot(x[a] - x[b], x[a + 1] - x[b + 1], x[a + 2] - x[b + 2]);
  o.d = chord; o.g = 1;
  for (let k = 0; k < 3; k++) {
    const m = N[a + k] + N[b + k];
    o.p[k] = v[b + k] - s * m;
    o.q[k] = v[a + k] - t * m;
  }
}

// ───── 토러스 (도넛) ─────  표: θ_i ∈ [0, π], θ_j ∈ [0, 2π), Δφ ∈ [0, π]
export function torus(table, { soft = 0.3, near = 0.12 } = {}) {
  const { R, r, size } = table, A = size / 2 + 1, raw = new Int16Array(bytes(table.data)), count = raw.length / 3;
  const D = new Float32Array(count), G = new Float32Array(count), C = new Float32Array(count), S = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const g = smooth(raw[3 * i + 1] / 16000 / soft), t = (raw[3 * i + 2] / 32000) * Math.PI;
    D[i] = raw[3 * i] / 8000; G[i] = g; C[i] = g * Math.cos(t); S[i] = g * Math.sin(t);
  }
  const TAU = 2 * Math.PI, unit = size / TAU;
  const normal = (x, i) => {
    const q = Math.hypot(x[i], x[i + 1]), u = (q - R) / q, d = Math.hypot(q - R, x[i + 2]);
    return [(x[i] * u) / d, (x[i + 1] * u) / d, x[i + 2] / d];
  };
  const project = (x, i) => {
    const q = Math.hypot(x[i], x[i + 1]), d = Math.hypot(q - R, x[i + 2]), k = r / d, e = (R + (q - R) * k) / q;
    x[i] *= e; x[i + 1] *= e; x[i + 2] *= k;
  };
  let N, T, P, E;
  return {
    id: 'torus', dimension: 2, area: 4 * Math.PI * Math.PI * R * r, R, r, normal, project, drift: surfaceDrift(project, normal),
    distance: (x, y, z) => Math.hypot(Math.hypot(x, y) - R, z) - r,
    // 좌표 (θ, φ)에서 곧장 가는 방향. 최단 측지선에 가깝습니다.
    toward({ x }, i, out, c) {
      const t = T[i], q = R + r * Math.cos(t), e = 6 * i;
      let u = Math.atan2(c[2], Math.hypot(c[0], c[1]) - R) - t, p = Math.atan2(c[1], c[0]) - P[i];
      u -= TAU * Math.round(u / TAU); p -= TAU * Math.round(p / TAU);
      ease([0, 1, 2].map((k) => r * u * E[e + k] + q * p * E[e + 3 + k]), out);
    },
    curvature: (x, i) => { const q = Math.hypot(x[i], x[i + 1]); return (q - R) / (r * r * q); },
    prepare({ n, x }) {
      if (N?.length !== 3 * n) { N = new Float64Array(3 * n); T = new Float64Array(n); P = new Float64Array(n); E = new Float64Array(6 * n); }
      for (let i = 0; i < n; i++) {
        N.set(normal(x, 3 * i), 3 * i);
        const t = Math.atan2(x[3 * i + 2], Math.hypot(x[3 * i], x[3 * i + 1]) - R), p = Math.atan2(x[3 * i + 1], x[3 * i]);
        T[i] = t; P[i] = p;
        E.set([-Math.sin(t) * Math.cos(p), -Math.sin(t) * Math.sin(p), Math.cos(t), -Math.sin(p), Math.cos(p), 0], 6 * i);
      }
    },
    pair(f, i, j, o) {
      const a = 3 * i, b = 3 * j, { x, v } = f;
      if ((x[a] - x[b]) ** 2 + (x[a + 1] - x[b + 1]) ** 2 + (x[a + 2] - x[b + 2]) ** 2 < near * near) return close(f, N, i, j, o);
      let t = T[i], u = T[j], p = P[j] - P[i], sign = 1;
      p -= TAU * Math.round(p / TAU);
      if (t < 0) { t = -t; u = -u; sign = -sign; }
      if (p < 0) { p = -p; sign = -sign; }
      if (u < 0) u += TAU;
      t *= unit; u *= unit; p *= unit;
      const t0 = Math.min(A - 2, t | 0), u0 = Math.min(size - 1, u | 0), p0 = Math.min(A - 2, p | 0), ft = t - t0, fu = u - u0, fp = p - p0;
      let d = 0, g = 0, c = 0, s = 0;
      for (let q = 0; q < 8; q++) {
        const w = (q & 4 ? ft : 1 - ft) * (q & 2 ? fu : 1 - fu) * (q & 1 ? fp : 1 - fp);
        const k = ((t0 + (q >> 2)) * size + ((u0 + ((q >> 1) & 1)) % size)) * A + p0 + (q & 1);
        d += w * D[k]; g += w * G[k]; c += w * C[k]; s += w * S[k];
      }
      s *= sign; o.d = d; o.g = g;
      const e = 6 * i, h = 6 * j;
      const j1 = dot(E, h, v, b), j2 = dot(E, h + 3, v, b), i1 = dot(E, e, v, a), i2 = dot(E, e + 3, v, a);
      const p1 = c * j1 - s * j2, p2 = s * j1 + c * j2, q1 = c * i1 + s * i2, q2 = -s * i1 + c * i2;
      for (let k = 0; k < 3; k++) {
        o.p[k] = p1 * E[e + k] + p2 * E[e + 3 + k];
        o.q[k] = q1 * E[h + k] + q2 * E[h + 3 + k];
      }
    },
  };
}

// ───── 8자 (토러스 둘의 연결합, 종수 2) ─────
// 두 원까지의 거리를 부드럽게 이은 함수의 등위면. 구멍은 y축 방향, 두 구멍은 z = ±c.
// 표: 격자의 대표 꼭짓점(x, y, z > 0)에서 모든 꼭짓점까지. 나머지는 세 평면의 반사로 얻습니다.
export function eight(table, { soft = 0.15, near = 0.1 } = {}) {
  const { R, r, c, k: blend, reps, count } = table;
  const base = new Int16Array(bytes(table.points)), face = new Uint16Array(bytes(table.faces)), raw = new Uint8Array(bytes(table.data));
  const V = new Float64Array(3 * count), E1 = new Float64Array(3 * count), E2 = new Float64Array(3 * count);
  const signs = (g) => [g & 4 ? -1 : 1, g & 2 ? -1 : 1, g & 1 ? -1 : 1];

  function field(x, y, z, grad) {
    const za = z - c, zb = z + c, qa = Math.sqrt(x * x + za * za + 1e-12), qb = Math.sqrt(x * x + zb * zb + 1e-12);
    const ea = qa - R, eb = qb - R, da = Math.sqrt(ea * ea + y * y + 1e-12), db = Math.sqrt(eb * eb + y * y + 1e-12);
    const m = Math.min(da, db), wa = Math.exp((m - da) / blend), wb = Math.exp((m - db) / blend), w = wa + wb;
    if (grad) {
      const ka = (wa * ea) / (w * da * qa), kb = (wb * eb) / (w * db * qb);
      grad[0] = (ka + kb) * x; grad[1] = y * (wa / da + wb / db) / w; grad[2] = ka * za + kb * zb;
    }
    return m - blend * Math.log(w) - r;
  }
  const G = [0, 0, 0];
  const normal = (x, i) => { field(x[i], x[i + 1], x[i + 2], G); const m = Math.hypot(...G); return [G[0] / m, G[1] / m, G[2] / m]; };
  const project = (x, i) => {
    for (let q = 0; q < 4; q++) {
      const value = field(x[i], x[i + 1], x[i + 2], G), s = value / (G[0] * G[0] + G[1] * G[1] + G[2] * G[2]);
      x[i] -= s * G[0]; x[i + 1] -= s * G[1]; x[i + 2] -= s * G[2];
      if (Math.abs(value) < 1e-9) break;
    }
  };
  // 꼭짓점과 접평면의 틀. 틀도 반사로 옮깁니다.
  for (let i = 0; i < count; i++) {
    const s = signs((i / reps) | 0), q = i % reps, e = new Float64Array(6);
    const p = [base[3 * q] / 20000, base[3 * q + 1] / 20000, base[3 * q + 2] / 20000], n = normal(p, 0);
    const u = [0.31, 0.77, 0.55], l = Math.hypot(...u), h = (u[0] * n[0] + u[1] * n[1] + u[2] * n[2]) / l;
    for (let k = 0; k < 3; k++) e[k] = u[k] / l - h * n[k];
    const m = Math.hypot(e[0], e[1], e[2]);
    for (let k = 0; k < 3; k++) e[k] /= m;
    e[3] = n[1] * e[2] - n[2] * e[1]; e[4] = n[2] * e[0] - n[0] * e[2]; e[5] = n[0] * e[1] - n[1] * e[0];
    for (let k = 0; k < 3; k++) { V[3 * i + k] = s[k] * p[k]; E1[3 * i + k] = s[k] * e[k]; E2[3 * i + k] = s[k] * e[3 + k]; }
  }
  // E2를 반사로 옮겼으므로 모든 꼭짓점에서 같은 성분으로 씁니다: 옮긴 e₁ = (cos α, sin α), 옮긴 e₂ = σ(−sin α, cos α)
  const D = new Float32Array(reps * count), W = new Float32Array(reps * count), C = new Float32Array(reps * count), S = new Float32Array(reps * count);
  const BC = new Float32Array(reps * count), BS = new Float32Array(reps * count), hand = new Float32Array(count);
  for (let b = 0; b < count; b++) { const g = (b / reps) | 0; hand[b] = ((g & 1) + ((g >> 1) & 1) + (g >> 2)) & 1 ? -1 : 1; }
  for (let i = 0; i < reps * count; i++) {
    const g = smooth(raw[4 * i + 1] / 500 / soft), t = ((raw[4 * i + 2] - 128) / 127) * Math.PI, b = ((raw[4 * i + 3] - 128) / 127) * Math.PI;
    D[i] = raw[4 * i] / 100; W[i] = g; C[i] = g * Math.cos(t); S[i] = g * Math.sin(t); BC[i] = Math.cos(b); BS[i] = Math.sin(b);
  }
  const at = (a, b) => ((a % reps) * count + (((b / reps) | 0) ^ ((a / reps) | 0)) * reps + (b % reps));

  // 삼각형 찾기: 이웃으로 건너가며 무게중심 좌표가 모두 0 이상인 곳까지
  const faces = face.length / 3, across = new Int32Array(face.length).fill(-1), edges = new Map();
  for (let q = 0; q < face.length; q++) {
    const u = face[q], w = face[q % 3 === 2 ? q - 2 : q + 1], key = u < w ? u * count + w : w * count + u;
    if (edges.has(key)) { across[q] = edges.get(key); across[edges.get(key)] = q; } else edges.set(key, q);
  }
  const L = [0, 0, 0];
  function bary(q, x, i) {
    const a = 3 * face[3 * q], b = 3 * face[3 * q + 1], d = 3 * face[3 * q + 2];
    const ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2], wx = V[d] - V[a], wy = V[d + 1] - V[a + 1], wz = V[d + 2] - V[a + 2];
    const px = x[i] - V[a], py = x[i + 1] - V[a + 1], pz = x[i + 2] - V[a + 2];
    const uu = ux * ux + uy * uy + uz * uz, uw = ux * wx + uy * wy + uz * wz, ww = wx * wx + wy * wy + wz * wz;
    const pu = px * ux + py * uy + pz * uz, pw = px * wx + py * wy + pz * wz, m = uu * ww - uw * uw;
    L[1] = (ww * pu - uw * pw) / m; L[2] = (uu * pw - uw * pu) / m; L[0] = 1 - L[1] - L[2];
  }
  function locate(x, i, from) {
    let q = from;
    if (q < 0) {
      let best = 1e9;
      for (let k = 0; k < faces; k++) {
        let s = 0;
        for (let e = 0; e < 3; e++) s += (x[i + e] - (V[3 * face[3 * k] + e] + V[3 * face[3 * k + 1] + e] + V[3 * face[3 * k + 2] + e]) / 3) ** 2;
        if (s < best) { best = s; q = k; }
      }
    }
    for (let hop = 0; hop < 60; hop++) {
      bary(q, x, i);
      const e = L[0] <= L[1] && L[0] <= L[2] ? 0 : L[1] <= L[2] ? 1 : 2;
      if (L[e] >= -1e-3) break;
      q = (across[3 * q + ((e + 1) % 3)] / 3) | 0; // e의 맞은편 변
    }
    let sum = 0;
    for (let e = 0; e < 3; e++) { L[e] = Math.max(0, L[e]); sum += L[e]; }
    for (let e = 0; e < 3; e++) L[e] /= sum;
    return q;
  }
  // 점의 자리: 세 꼭짓점, 무게, 점의 접평면으로 돌린 틀 (무게를 곱해 둠)
  function seat(x, i, from, node, frame, k) {
    const q = locate(x, i, from), n = normal(x, i);
    for (let e = 0; e < 3; e++) {
      const b = face[3 * q + e], m = normal(V, 3 * b);
      node[3 * k + e] = b;
      turn(E1, 3 * b, m, n, frame, 18 * k + 6 * e);
      turn(E2, 3 * b, m, n, frame, 18 * k + 6 * e + 3);
      for (let h = 0; h < 6; h++) frame[18 * k + 6 * e + h] *= L[e];
    }
    return [q, n];
  }
  let N, node, frame, where;
  const aim = { node: new Int32Array(3), frame: new Float64Array(18), x: new Float64Array(3) };
  return {
    id: 'eight', dimension: 2, area: 4.45, R, r, c, normal, project, drift: surfaceDrift(project, normal), vertices: V, faces: face,
    distance: (x, y, z) => field(x, y, z),
    prepare({ n, x }) {
      if (N?.length !== 3 * n) { N = new Float64Array(3 * n); node = new Int32Array(3 * n); frame = new Float64Array(18 * n); where = new Int32Array(n).fill(-1); }
      for (let i = 0; i < n; i++) {
        // 상태가 갑자기 바뀌었으면(다시 시작) 처음부터 찾습니다.
        if (where[i] >= 0 && Math.hypot(...[0, 1, 2].map((k) => x[3 * i + k] - V[3 * face[3 * where[i]] + k])) > 0.3) where[i] = -1;
        const [q, m] = seat(x, 3 * i, where[i], node, frame, i);
        where[i] = q; N.set(m, 3 * i);
      }
    },
    pair(f, i, j, o) {
      const a = 3 * i, b = 3 * j, { x, v } = f;
      if ((x[a] - x[b]) ** 2 + (x[a + 1] - x[b + 1]) ** 2 + (x[a + 2] - x[b + 2]) ** 2 < near * near && dot(N, a, N, b) > 0.3) return close(f, N, i, j, o);
      o.d = 0; o.g = 0;
      for (let k = 0; k < 3; k++) { o.p[k] = 0; o.q[k] = 0; }
      for (let s = 0; s < 3; s++) {
        const fi = 18 * i + 6 * s, na = node[a + s], ls = Math.sqrt(frame[fi] ** 2 + frame[fi + 1] ** 2 + frame[fi + 2] ** 2);
        const i1 = dot(frame, fi, v, a), i2 = dot(frame, fi + 3, v, a);
        for (let t = 0; t < 3; t++) {
          const fj = 18 * j + 6 * t, nb = node[b + t], k = at(na, nb), lt = Math.sqrt(frame[fj] ** 2 + frame[fj + 1] ** 2 + frame[fj + 2] ** 2);
          const w = ls * lt, C0 = C[k], S0 = S[k], h = hand[na] * hand[nb];
          o.d += w * D[k]; o.g += w * W[k];
          const j1 = dot(frame, fj, v, b), j2 = h * dot(frame, fj + 3, v, b);
          const p1 = C0 * j1 - S0 * j2, p2 = S0 * j1 + C0 * j2, q1 = C0 * i1 + S0 * i2, q2 = h * (-S0 * i1 + C0 * i2);
          for (let e = 0; e < 3; e++) {
            o.p[e] += p1 * frame[fi + e] + p2 * frame[fi + 3 + e];
            o.q[e] += q1 * frame[fj + e] + q2 * frame[fj + 3 + e];
          }
        }
      }
    },
    // 점 c로 가는 최단 측지선의 처음 방향 (대략의 단위벡터). 블로그에서 클릭한 곳으로 끌 때 씁니다.
    target(c0) { aim.x.set(c0); seat(aim.x, 0, -1, aim.node, aim.frame, 0); },
    toward({ x }, i, out) {
      const a = 3 * i, gap = [0, 1, 2].map((k) => aim.x[k] - x[a + k]), chord = Math.hypot(...gap);
      out[0] = out[1] = out[2] = 0;
      let d = 0;
      if (chord < 0.12) {
        const off = gap[0] * N[a] + gap[1] * N[a + 1] + gap[2] * N[a + 2];
        for (let k = 0; k < 3; k++) out[k] = (gap[k] - off * N[a + k]) / 0.12;
        return chord;
      }
      for (let s = 0; s < 3; s++) {
        const fi = 18 * i + 6 * s, ls = Math.sqrt(frame[fi] ** 2 + frame[fi + 1] ** 2 + frame[fi + 2] ** 2);
        for (let t = 0; t < 3; t++) {
          const lt = Math.hypot(aim.frame[6 * t], aim.frame[6 * t + 1], aim.frame[6 * t + 2]), k = at(node[a + s], aim.node[t]);
          d += ls * lt * D[k];
          for (let e = 0; e < 3; e++) out[e] += lt * (BC[k] * frame[fi + e] + BS[k] * frame[fi + 3 + e]);
        }
      }
      return d;
    },
    seated: () => where,
  };
}
