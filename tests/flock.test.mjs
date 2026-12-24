import test from 'node:test';
import assert from 'node:assert/strict';
import { click, createFlock, density, pullTo, step } from '../assets/home/flock-model.mjs';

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

test('density ratio is about 1 for a uniform crowd and ignores a few stragglers', () => {
  let mean = 0;
  for (let k = 0; k < 200; k++) mean += density(createFlock(200, 1000, 1000, seeded(k + 1)), 100, 700) / 200;
  assert.ok(mean > 0.85 && mean < 1.15, `${mean}`);
  const f = createFlock(200, 1000, 800, seeded(2)); // 170개는 반지름 60 원판, 30개는 흩어진 채
  for (let i = 0; i < 170; i++) {
    const r = 60 * Math.sqrt((i + 0.5) / 170), a = i * 2.4;
    f.x[i] = 500 + r * Math.cos(a); f.y[i] = 400 + r * Math.sin(a);
  }
  assert.ok(density(f, 500, 400) > 50, `${density(f, 500, 400)}`);
  assert.ok(density(f, 590, 400) < 20, `${density(f, 590, 400)}`);
});

test('clicking the middle of a gathered flock scatters it wide for about 2.5 seconds', () => {
  const f = createFlock(200, 1200, 800, seeded(5));
  const near = () => f.x.filter((x, i) => Math.hypot(x - 600, f.y[i] - 400) < 100).length / f.n;
  click(f, 600, 400);
  assert.equal(f.blast, null, 'a spread-out flock is pulled, not scattered');
  for (let i = 0; i < f.n; i++) {          // 반지름 60 안에 뭉친 상태
    const r = 60 * Math.sqrt((i + 0.5) / f.n), a = i * 2.4;
    f.x[i] = 600 + r * Math.cos(a); f.y[i] = 400 + r * Math.sin(a);
  }
  f.pulls = [];
  click(f, 1000, 100);
  assert.equal(f.blast, null, 'a click away from the crowd pulls');
  f.pulls = [];
  click(f, 605, 395);
  assert.ok(f.blast);
  for (let i = 0; i < 60; i++) step(f, 1 / 60);
  assert.ok(near() < 0.15, `${near()}`);
  for (let i = 0; i < 60; i++) step(f, 1 / 60);
  assert.ok(f.blast, 'still scattering after 2 s');
  for (let i = 0; i < 60; i++) step(f, 1 / 60);
  assert.equal(f.blast, null, 'over by 3 s');
  for (let i = 0; i < 480; i++) step(f, 1 / 60);
  const speed = f.vx.reduce((s, v, i) => s + Math.hypot(v, f.vy[i]), 0) / f.n;
  assert.ok(speed < 60, `${speed}`);
});

test('the system stays finite and on screen under rapid clicks at low frame rate', () => {
  const f = createFlock(200, 375, 700, seeded(11));
  for (let i = 0; i < 600; i++) {
    if (i % 5 === 0) click(f, (i * 37) % 375, (i * 91) % 700);
    step(f, 1 / 30);
  }
  for (let i = 0; i < f.n; i++) assert.ok(f.x[i] >= 0 && f.x[i] <= 375 && f.y[i] >= 0 && f.y[i] <= 700);
});
