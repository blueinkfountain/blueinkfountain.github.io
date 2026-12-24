import test from 'node:test';
import assert from 'node:assert/strict';
import { createFlock, pullTo, step } from '../assets/home/flock-model.mjs';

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
  for (let i = 0; i < 50; i++) step(f, 1 / 60);
  assert.ok(distance() < before * 0.75, `${before} -> ${distance()}`);
  for (let i = 0; i < 900; i++) step(f, 1 / 60);
  assert.equal(f.pulls.length, 0);
  const speed = f.vx.reduce((s, v, i) => s + Math.hypot(v, f.vy[i]), 0) / f.n;
  assert.ok(speed > 10 && speed < 60, `${speed}`);
});

test('the system stays finite and on screen under rapid clicks at low frame rate', () => {
  const f = createFlock(200, 375, 700, seeded(11));
  for (let i = 0; i < 600; i++) {
    if (i % 5 === 0) pullTo(f, (i * 37) % 375, (i * 91) % 700);
    step(f, 1 / 30);
  }
  for (let i = 0; i < f.n; i++) assert.ok(f.x[i] >= 0 && f.x[i] <= 375 && f.y[i] >= 0 && f.y[i] <= 700);
});
