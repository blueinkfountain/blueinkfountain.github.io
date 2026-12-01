import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PRESETS_2D, PRESETS_3D, compileField, isTimeDependent, divCurl, integrateStep,
  polygonArea, sphereMesh, meshVolume, makeRng, rotateAbout, perpendicular, dot, norm,
} from '../assets/vector-lab/vector_math.mjs';

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

test('every 2D preset compiles and its stated ∇·F and curl match finite differences', () => {
  const rng = makeRng(3);
  for (const [key, preset] of Object.entries(PRESETS_2D)) {
    const F = compileField(preset.eq, 2);
    for (let k = 0; k < 20; k++) {
      const p = [4 * rng() - 2, 4 * rng() - 2], t = 3 * rng();
      if (Math.hypot(...p) < 0.3) continue;
      const dc = divCurl(F, p, t);
      close(dc.div, preset.divFn(...p, t), 1e-6, `${key} div`);
      close(dc.curl, preset.curlFn(...p, t), 1e-6, `${key} curl`);
    }
  }
});

test('every 3D preset compiles and its stated ∇·F and ∇×F match finite differences', () => {
  const rng = makeRng(5);
  for (const [key, preset] of Object.entries(PRESETS_3D)) {
    const F = compileField(preset.eq, 3);
    for (let k = 0; k < 20; k++) {
      const p = [4 * rng() - 2, 4 * rng() - 2, 4 * rng() - 2], t = 3 * rng();
      const dc = divCurl(F, p, t);
      close(dc.div, preset.divFn(...p, t), 1e-6, `${key} div`);
      const exact = preset.curlFn(...p, t);
      for (let i = 0; i < 3; i++) close(dc.curl[i], exact[i], 1e-6, `${key} curl[${i}]`);
    }
  }
});

test('field input accepts P = … and rejects variables of the wrong dimension', () => {
  const F = compileField(['P = -y', 'Q(x,y,t) = x'], 2);
  assert.deepEqual(F([1, 2], 0), [-2, 1]);
  assert.throws(() => compileField(['z', 'x'], 2), /P:/);
  assert.throws(() => compileField(['', 'x'], 2), /P:/);
});

test('time dependence is detected from values, not from the letter t', () => {
  assert.equal(isTimeDependent(compileField([String.raw`\sqrt{x^2+1}`, String.raw`\tan(y)`], 2), 2), false);
  assert.equal(isTimeDependent(compileField([String.raw`x\cos(t)`, 'y'], 2), 2), true);
});

test('RK4 keeps a particle on its circle under rigid rotation', () => {
  const F = compileField(['-y', 'x'], 2);
  let p = [1, 0];
  for (let k = 0; k < 628; k++) p = integrateStep(F, p, k * 0.01, 0.01);
  close(Math.hypot(...p), 1, 1e-8, 'radius');
});

test('a material loop in a source grows like exp(∫∇·F dt) (Liouville)', () => {
  const F = compileField(['x', 'y'], 2);
  const M = 64, ring = [];
  for (let j = 0; j < M; j++) ring.push(0.5 + 0.2 * Math.cos(2 * Math.PI * j / M), 0.2 * Math.sin(2 * Math.PI * j / M));
  const a0 = polygonArea(ring);
  let pts = ring.slice();
  for (let k = 0; k < 50; k++) {
    const next = [];
    for (let j = 0; j < M; j++) next.push(...integrateStep(F, [pts[2 * j], pts[2 * j + 1]], k * 0.01, 0.01));
    pts = next;
  }
  close(polygonArea(pts) / a0, Math.exp(2 * 0.5), 1e-6, 'area ratio');
});

test('sphere mesh is closed and its volume scales with r³', () => {
  const mesh = sphereMesh(10, 16);
  const v1 = meshVolume(mesh.unit, mesh.tris);
  assert.ok(v1 > 0.85 * 4 / 3 * Math.PI && v1 < 4 / 3 * Math.PI, `unit volume ${v1}`);
  const shifted = mesh.unit.map((v, i) => 2 * v + [5, -3, 1][i % 3]);
  close(meshVolume(shifted, mesh.tris), 8 * v1, 1e-9, 'translated, scaled volume');
});

test('paddle-wheel spoke rotation stays perpendicular to the axis', () => {
  const n = [0.6, 0, 0.8], u = perpendicular(n);
  close(dot(u, n), 0, 1e-12, 'perpendicular');
  const r = rotateAbout(u, n, 1.1);
  close(dot(r, n), 0, 1e-12, 'still perpendicular');
  close(norm(r), 1, 1e-12, 'unit');
  close(dot(r, u), Math.cos(1.1), 1e-12, 'angle');
});
