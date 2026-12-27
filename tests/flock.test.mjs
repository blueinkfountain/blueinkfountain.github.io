import test from 'node:test';
import assert from 'node:assert/strict';
import { click, clumpAt, createFlock, pullTo, step } from '../assets/home/flock-model.mjs';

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

// 앞의 m개는 (cx, cy)를 중심으로 한 원판에, 나머지는 (850, 450)에 따로 모아 둡니다.
function two(m, seed = 2) {
  const f = createFlock(200, 1200, 900, seeded(seed));
  for (let i = 0; i < 200; i++) {
    const big = i < m, k = big ? i : i - m, of = big ? m : 200 - m, r = 7 * Math.sqrt(k + 0.5), a = k * 2.4;
    f.x[i] = (big ? 300 : 850) + r * Math.cos(a); f.y[i] = 450 + r * Math.sin(a);
    f.vx[i] = 0; f.vy[i] = 34;
    assert.ok(r < 7 * Math.sqrt(of));
  }
  return f;
}

test('a uniform crowd has no clump, and a clump needs half of all particles', () => {
  for (let k = 1; k <= 50; k++) assert.equal(clumpAt(createFlock(200, 1000, 1000, seeded(k)), 100, 700), null);
  assert.equal(clumpAt(two(96), 300, 450), null);
  assert.equal(clumpAt(two(104), 300, 450).reduce((a, b) => a + b), 104);
  assert.equal(clumpAt(two(104), 850, 450), null, 'the smaller group is not a clump');
  assert.equal(clumpAt(two(104), 580, 100), null, 'nothing is there');
});

test('only the clicked clump scatters and nothing interacts with it for 1.5 seconds', () => {
  const f = two(120); // 비교: 나머지 80개만 있을 때와 똑같이 움직이는가
  const alone = createFlock(80, 1200, 900, seeded(2));
  for (const key of ['x', 'y', 'vx', 'vy']) alone[key].set(two(120)[key].subarray(120));
  click(f, 300, 450);
  assert.ok(f.blast);
  for (let i = 0; i < 120; i++) assert.ok(Math.hypot(f.vx[i], f.vy[i]) > 200);
  for (let i = 120; i < 200; i++) assert.deepEqual([f.vx[i], f.vy[i]], [0, 34]);
  while (f.blast.age < 1.5) { step(f, 1 / 60); step(alone, 1 / 60); }
  for (let i = 0; i < 80; i++) assert.ok(Math.hypot(f.x[120 + i] - alone.x[i], f.y[120 + i] - alone.y[i]) < 1e-6);
  step(f, 1 / 60); step(alone, 1 / 60); step(f, 1 / 60); step(alone, 1 / 60);
  assert.ok(alone.vx.some((v, i) => Math.abs(v - f.vx[120 + i]) > 1e-6), 'interaction returns');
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
