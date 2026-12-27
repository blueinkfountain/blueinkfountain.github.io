import test from 'node:test';
import assert from 'node:assert/strict';
import { energy, step } from '../assets/flocking/model.mjs';
import * as S from '../assets/flocking/spaces.mjs';
import { STARTS, start } from '../assets/flocking/starts.mjs';
import torusTable from '../assets/flocking/torus-table.mjs';
import eightTable from '../assets/flocking/eight-table.mjs';

const seeded = (a) => () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
const spaces = { plane: S.plane(), space: S.space(), sphere: S.sphere(), torus: S.torus(torusTable), eight: S.eight(eightTable) };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a.reduce((s, x, k) => s + x * b[k], 0);
const mix = (a, u, b, v) => u.map((x, k) => a * x + b * v[k]);

for (const [id, space] of Object.entries(spaces)) {
  test(`${id}: 에너지는 늘지 않고 점은 표면에 남는다`, () => {
    for (const [kind] of STARTS[id]) {
      const f = start(space, kind, { n: 30 }, seeded(5));
      let before = energy(f);
      for (let i = 0; i < 600; i++) {
        step(f, 1 / 60, space);
        const now = energy(f);
        assert.ok(now <= before + 1e-10, `${kind} ${before} → ${now}`);
        before = now;
      }
      assert.ok([...f.x, ...f.v].every(Number.isFinite));
      if (space.distance) for (let i = 0; i < f.n; i++) assert.ok(Math.abs(space.distance(...f.x.slice(3 * i, 3 * i + 3))) < 1e-6);
    }
  });
}

test('평면과 3차원: 평균 속도가 보존되고 모두 평균 속도로 모인다', () => {
  for (const id of ['plane', 'space']) {
    const f = start(spaces[id], 'random', { n: 40 }, seeded(8)), mean = () => [0, 1, 2].map((k) => { let s = 0; for (let i = k; i < 120; i += 3) s += f.v[i] / 40; return s; });
    const m = mean();
    for (let i = 0; i < 3600; i++) step(f, 1 / 60, spaces[id]);
    mean().forEach((x, k) => assert.ok(Math.abs(x - m[k]) < 1e-12));
    assert.ok(Math.abs(energy(f) - dot(m, m)) < 1e-6);
  }
});

test('구면: 평행이동이 논문의 회전 연산자와 같다', () => {
  const random = seeded(3), o = { p: [], q: [] };
  for (let q = 0; q < 100; q++) {
    const f = start(spaces.sphere, 'random', { n: 2, s: 1 }, random), a = [...f.x.slice(0, 3)], b = [...f.x.slice(3)], y = [...f.v.slice(3)];
    spaces.sphere.pair(f, 0, 1, o);
    if (o.g < 0.999) continue;
    const c = dot(b, a), u = cross(b, a), m = Math.hypot(...u), e = u.map((t) => t / m);
    y.forEach((t, k) => assert.ok(Math.abs(c * t - b[k] * dot(a, y) + a[k] * dot(b, y) + (1 - c) * e[k] * dot(e, y) - o.p[k]) < 1e-9));
  }
});

// 임의의 점에서 측지선을 쏘아 끝점까지의 거리와, 함께 옮긴 벡터를 표의 값과 비교
for (const [id, limit] of [['torus', 0.012], ['eight', 0.06]]) {
  test(`${id}: 표의 거리와 평행이동이 직접 쏜 측지선과 같다`, () => {
    const space = spaces[id], random = seeded(21), far = [], bend = [], o = { p: [0, 0, 0], q: [0, 0, 0] };
    for (let q = 0; q < 300; q++) {
      const L = 0.05 + 0.75 * random(), one = start(space, 'random', { n: 1, s: 1 }, random), f = { n: 2, x: new Float64Array(6), v: new Float64Array(6) };
      const u = [...one.v], side = cross(space.normal(one.x, 0), u);
      f.x.set(one.x); f.v.set(mix(0.6, u, 0.8, side));
      for (let i = 0; i < 300; i++) space.drift(one, L / 300);
      const w = [...one.v], want = mix(0.6, w, 0.8, cross(space.normal(one.x, 0), w));
      f.x.set(one.x, 3);
      space.prepare(f); space.pair(f, 0, 1, o);
      if (o.d < L - 0.03 || o.g < 0.9) continue; // 더 짧은 길이 따로 있는 쌍
      far.push(Math.abs(o.d - L)); bend.push(Math.acos(Math.min(1, dot(want, o.q) / Math.hypot(...o.q))));
    }
    const most = (a) => a.sort((x, y) => x - y)[Math.floor(0.95 * a.length)];
    assert.ok(far.length > 120, `${far.length}`);
    assert.ok(most(far) < 0.015, `거리 ${most(far)}`);
    assert.ok(most(bend) < limit, `각 ${most(bend)}`);
  });
}

// 선형화: 무리가 함께 적도에서 η만큼 벗어나면 η'' = −K_G s² η (K_G는 가우스 곡률, 정렬의 세기와 무관)
const { R, r } = torusTable;
for (const K of [0, 1, 4]) {
  const group = (inner, eta) => {
    const f = start(spaces.torus, inner ? 'inner' : 'outer', { n: 20, s: 0.3, length: 0.3, offset: 0, noise: 0 }, seeded(2));
    for (let i = 0; i < 60; i += 3) {
      const p = Math.atan2(f.x[i + 1], f.x[i]), t = inner ? Math.PI - eta / r : eta / r, q = R + r * Math.cos(t);
      f.x.set([q * Math.cos(p), q * Math.sin(p), r * Math.sin(t)], i);
      f.v.set([-0.3 * Math.sin(p), 0.3 * Math.cos(p), 0], i);
    }
    return f;
  };
  const height = (f) => { let s = 0; for (let i = 2; i < 60; i += 3) s += f.x[i] / 20; return s; };
  test(`토러스 바깥 적도: 반 주기 π/(s√K_G) 뒤에 반대쪽에 온다 (정렬 ${K})`, () => {
    const f = group(false, 0.01), w = 0.3 / Math.sqrt(r * (R + r));
    for (let t = 0; t < Math.PI / w; t += 1 / 240) step(f, 1 / 240, spaces.torus, { K, rho: 1, beta: 0.25 });
    assert.ok(Math.abs(height(f) / 0.01 + 1) < 0.06, `${height(f) / 0.01}`);
  });
  test(`토러스 안쪽 적도: 정렬과 상관없이 cosh(s√|K_G| t)로 멀어진다 (정렬 ${K})`, () => {
    const f = group(true, 0.001), w = 0.3 / Math.sqrt(r * (R - r)), T = 2.5 / w;
    let t = 0;
    for (; t < T; t += 1 / 240) step(f, 1 / 240, spaces.torus, { K, rho: 1, beta: 0.25 });
    assert.ok(Math.abs(height(f) / 0.001 / Math.cosh(w * t) - 1) < 0.08, `${height(f) / 0.001} ${Math.cosh(w * t)}`);
  });
}

test('토러스 바깥 적도: 호가 π√(r(R + r))를 넘으면 최단 경로가 적도보다 짧다', () => {
  const o = { p: [], q: [] }, reach = (arc) => {
    const f = { n: 2, x: Float64Array.from([1, 0, 0, Math.cos(arc), Math.sin(arc), 0]), v: new Float64Array(6) };
    spaces.torus.prepare(f); spaces.torus.pair(f, 0, 1, o);
    return o.d;
  };
  assert.ok(Math.abs(reach(1.5) - 1.5) < 0.004);
  assert.ok(reach(2.4) < 2.25);
});

test('클릭: 다섯 공간 모두에서 모이고, 뭉친 뒤 누르면 흩어진다', async () => {
  const { clicker } = await import('../assets/flocking/click.mjs');
  for (const [id, space] of Object.entries(spaces)) {
    const f = start(space, STARTS[id].at(-1)[0], { n: 40 }, seeded(17)), hand = clicker(space), c = [...f.x.slice(0, 3)];
    const run = (T) => { for (let t = 0; t < T; t += 1 / 60) { step(f, 1 / 60, space, { K: 1, rho: 1, beta: 0.25, apart: hand.apart }, (acc) => hand.force(f, acc)); hand.advance(1 / 60); } };
    let clicks = 0;
    while (!hand.blast && clicks < 15) { hand.click(f, c); clicks++; if (!hand.blast) run(0.8); }
    assert.ok(hand.blast && clicks >= 2, `${id} ${clicks}`);
    run(1.4);
    const d = Float64Array.from({ length: 40 }, (_, i) => Math.hypot(...c.map((t, k) => t - f.x[3 * i + k]))).sort();
    assert.ok(d[20] > 0.3, `${id} ${d[20]}`);
    assert.ok([...f.x, ...f.v].every(Number.isFinite));
  }
});
