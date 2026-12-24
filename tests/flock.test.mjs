import test from 'node:test';
import assert from 'node:assert/strict';
import { createFlock, pullTo, scatter, step } from '../assets/home/flock-model.mjs';

function seeded(seed) {
  return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
}
const spread = (f) => {
  const mean = (a) => a.reduce((s, v) => s + v, 0) / f.n;
  const mx = mean(f.vx), my = mean(f.vy);
  return f.vx.reduce((s, v, i) => s + (v - mx) ** 2 + (f.vy[i] - my) ** 2, 0) / f.n;
};
const plain = { relax: 0, push: 0 };

test('Cucker–Smale alignment conserves momentum and brings velocities together', () => {
  const f = createFlock(80, 600, 400, seeded(7));
  const sum = (a) => a.reduce((s, v) => s + v, 0);
  const before = [sum(f.vx), sum(f.vy), spread(f)];
  for (let i = 0; i < 300; i++) step(f, 1 / 60, plain);
  assert.ok(Math.abs(sum(f.vx) - before[0]) < 1e-6 && Math.abs(sum(f.vy) - before[1]) < 1e-6);
  assert.ok(spread(f) < before[2] / 10);
});

test('a click pulls particles toward it and then wears off', () => {
  const f = createFlock(80, 1000, 700, seeded(3));
  const distance = () => f.x.reduce((s, x, i) => s + Math.hypot(x - 500, f.y[i] - 350), 0) / f.n;
  const before = distance();
  pullTo(f, 500, 350);
  for (let i = 0; i < 50; i++) step(f, 1 / 60, { period: Infinity });
  assert.ok(distance() < before * 0.75, `${before} -> ${distance()}`);
  for (let i = 0; i < 900; i++) step(f, 1 / 60, { period: Infinity });
  assert.equal(f.pulls.length, 0);
  const speed = f.vx.reduce((s, v, i) => s + Math.hypot(v, f.vy[i]), 0) / f.n;
  assert.ok(speed > 10 && speed < 60, `${speed}`);
});

test('the flock scatters in random directions every period and then aligns again', () => {
  // 가까운 이웃끼리 같은 방향을 보는 정도: 1이면 완전 정렬, 0이면 무작위
  const order = (f) => {
    let sum = 0, pairs = 0;
    for (let i = 0; i < f.n; i++) for (let j = 0; j < i; j++) {
      if (Math.hypot(f.x[i] - f.x[j], f.y[i] - f.y[j]) > 80) continue;
      sum += (f.vx[i] * f.vx[j] + f.vy[i] * f.vy[j]) / (Math.hypot(f.vx[i], f.vy[i]) * Math.hypot(f.vx[j], f.vy[j]));
      pairs++;
    }
    return sum / pairs;
  };
  const f = createFlock(200, 1200, 800, seeded(5));
  const seen = [];
  for (let i = 0; i < 60 * 24; i++) { step(f, 1 / 60); if (i % 30 === 0) seen.push(order(f)); }
  const calm = order(f);
  assert.ok(seen[22] > 0.8, `before ${seen[22]}`);
  assert.ok(seen[25] < 0.35, `scattered ${seen[25]}`);
  assert.ok(calm > 0.8, `after ${calm}`);
  scatter(f);
  assert.equal(f.scatterAge, 0);
});

test('the system stays finite and on screen under rapid clicks at low frame rate', () => {
  const f = createFlock(200, 375, 700, seeded(11));
  for (let i = 0; i < 600; i++) {
    if (i % 5 === 0) pullTo(f, (i * 37) % 375, (i * 91) % 700);
    step(f, 1 / 30);
  }
  for (let i = 0; i < f.n; i++) assert.ok(f.x[i] >= 0 && f.x[i] <= 375 && f.y[i] >= 0 && f.y[i] <= 700);
});
