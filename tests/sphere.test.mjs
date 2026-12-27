import test from 'node:test';
import assert from 'node:assert/strict';
import { click, clumpAt, createFlock, step } from '../assets/sphere/sphere-model.mjs';

function seeded(seed) {
  return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
}
const at = (a, i) => [a[3 * i], a[3 * i + 1], a[3 * i + 2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// 논문 Definition 2.1의 R(x1, x2)y
function rotate(x1, x2, y) {
  const c = dot(x1, x2), u = cross(x1, x2), m = Math.hypot(...u) || 1, e = u.map((t) => t / m);
  return y.map((t, k) => c * t - x1[k] * dot(x2, y) + x2[k] * dot(x1, y) + (1 - c) * e[k] * dot(e, y));
}
const paper = { relax: 0, push: 0 }; // 논문에 없는 항을 끈 상태
const energy = (f, sigma) => {
  let kinetic = 0, bond = 0;
  for (let i = 0; i < f.n; i++) {
    kinetic += dot(at(f.v, i), at(f.v, i)) / f.n;
    for (let j = 0; j < f.n; j++) bond += (2 - 2 * dot(at(f.x, i), at(f.x, j))) * sigma / (2 * f.n * f.n);
  }
  return kinetic + bond;
};

test('the alignment force equals the rotation operator of the paper', () => {
  const f = createFlock(2, seeded(9)), dt = 1e-6, K = 5, rho = 0.7, beta = 1.2;
  const [x1, x2, v1, v2] = [at(f.x, 0), at(f.x, 1), at(f.v, 0), at(f.v, 1)];
  const r2 = 2 - 2 * dot(x1, x2), psi = K * (1 - r2 / 4) * (1 + r2 / rho ** 2) ** -beta;
  const R = rotate(x2, x1, v2);
  assert.ok(Math.abs(dot(R, x1)) < 1e-12 && Math.abs(Math.hypot(...R) - Math.hypot(...v2)) < 1e-12);
  step(f, dt, { ...paper, K, rho, beta });
  const speed2 = dot(v1, v1);
  for (let k = 0; k < 3; k++) {
    const expected = -speed2 * x1[k] + (psi / 2) * (R[k] - v1[k]);
    assert.ok(Math.abs((f.v[k] - v1[k]) / dt - expected) < 1e-5, `${(f.v[k] - v1[k]) / dt} ${expected}`);
  }
});

test('particles stay on the sphere with tangent velocities, and the paper energy decreases', () => {
  for (const sigma of [0, 0.02]) {
    const f = createFlock(60, seeded(4));
    let before = energy(f, sigma);
    const first = before;
    for (let i = 0; i < 600; i++) {
      step(f, 1 / 240, { ...paper, sigma });
      if (i % 60 === 59) { const e = energy(f, sigma); assert.ok(e <= before + 1e-7, `${e} ${before}`); before = e; }
    }
    assert.ok(before < first);
    for (let i = 0; i < f.n; i++) {
      assert.ok(Math.abs(Math.hypot(...at(f.x, i)) - 1) < 1e-12);
      assert.ok(Math.abs(dot(at(f.x, i), at(f.v, i))) < 1e-12);
    }
  }
});

test('a uniform crowd has no clump; a gathered flock scatters when clicked, and only the clump does', () => {
  for (let k = 1; k <= 50; k++) assert.equal(clumpAt(createFlock(200, seeded(k)), [0, 0, 1]), null);
  const f = createFlock(200, seeded(3));
  click(f, [0, 0, 1]);
  assert.equal(f.blast, null);
  let clicks = 1;
  while (!f.blast && clicks < 15) {
    for (let i = 0; i < 60; i++) step(f, 1 / 60);
    click(f, [0, 0, 1]); clicks++;
  }
  assert.ok(f.blast, `no burst after ${clicks} clicks`);
  const { who } = f.blast, speed = (i) => Math.hypot(...at(f.v, i));
  assert.ok(who.reduce((a, b) => a + b) >= 100);
  for (let i = 0; i < 200; i++) if (!who[i]) assert.ok(speed(i) < 0.42, `${speed(i)}`);
  for (let i = 0; i < 180; i++) step(f, 1 / 60);
  assert.equal(f.blast, null);
  assert.equal(clumpAt(f, [0, 0, 1]), null);
});

test('antipodal particles and rapid clicks stay finite', () => {
  const f = createFlock(120, seeded(8));
  f.x.set([0, 0, 1, 0, 0, -1]); f.v.set([0.04, 0, 0, 0, 0.04, 0]);
  for (let i = 0; i < 600; i++) {
    if (i % 7 === 0) click(f, [0.3 * Math.sin(i), 0.2, Math.sqrt(1 - 0.04 - 0.09 * Math.sin(i) ** 2)]);
    step(f, 1 / 30);
  }
  assert.ok(f.x.every(Number.isFinite) && f.v.every(Number.isFinite));
});
