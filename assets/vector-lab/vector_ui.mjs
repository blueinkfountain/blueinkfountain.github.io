/** Vector Field Lab UI.
 * Tracer particles are advected by F(x, t) in real time. A probe is a small
 * material loop (2D) or sphere (3D) carried by the flow: its area/volume
 * measures ∇·F, and the paddle wheel at its centre turns at ½(∇×F)·n.
 */
import {PixelPainter} from '../euler-method/pixel.mjs';
import {panByPixels, arrowMovement} from '../euler-method/camera.mjs?v=drag-pan-shift-v2-20261017';
import {
  PRESETS_2D, PRESETS_3D, compileField, isTimeDependent, divCurl, integrateStep,
  polygonArea, sphereMesh, meshVolume, makeRng, cross, dot, norm, normalize, rotateAbout, perpendicular,
} from './vector_math.mjs?v=vector-lab-v1';

const root = document.getElementById('vector-lab');
if (!root) throw new Error('Vector Field Lab root is absent.');
const el = id => root.querySelector(`#${id}`);
const D = root.dataset.mode === '3d' ? 3 : 2;
const PRESETS = D === 3 ? PRESETS_3D : PRESETS_2D;
const canvas = el('dl-canvas'), ctx = canvas.getContext('2d');
const pixel = document.createElement('canvas'), pg = pixel.getContext('2d');
const heat = document.createElement('canvas'), hg = heat.getContext('2d');

const PROBE_COLORS = ['#e84349', '#02986f', '#aa56c9', '#d48d24', '#009da8', '#b45b4c'];
const PARTICLE = '#2054a4', TRAIL = '#b3c3d6', ARROW = '#5a77a3';
const WHITE = [255, 255, 255], RED = [223, 77, 83], BLUE = [35, 88, 167], PURPLE = [150, 70, 190], GRAY = [168, 182, 200];
const TRAIL_LEN = 10, TRAIL_EVERY = 3, RING_POINTS = 64, MAX_PROBES = 6;
const MESH = sphereMesh(10, 16);
const NAMES = D === 3 ? ['P', 'Q', 'R'] : ['P', 'Q'];
const INPUTS = D === 3 ? ['vl-p', 'vl-q', 'vl-r'] : ['vl-p', 'vl-q'];

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const finite = Number.isFinite;
const format = x => !finite(x) ? '—' : Math.abs(x) < 1e-9 ? '0' : (Math.abs(x) > 9999 || Math.abs(x) < .0001 && x !== 0 ? x.toExponential(2) : x.toFixed(3).replace(/\.?0+$/, '').replace(/^-0$/, '0'));
const setText = (id, text) => { el(id).textContent = text; };
const hexA = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${n >> 8 & 255},${n & 255},${a})`; };
const mix = (a, b, u) => a.map((v, i) => Math.round(v + (b[i] - v) * u));
const rgb = c => `rgb(${c[0]},${c[1]},${c[2]})`;
const num = (id, lo, hi, fallback) => { const v = Number(el(id).value); return finite(v) ? clamp(v, lo, hi) : fallback; };

let F = null, timeDep = false, fieldVersion = 0, presetKey = '';
let width = 760, height = 510, dpr = 1, scale = 60, pan = [0, 0], yaw = .55, pitch = .32;
let time = 0, playing = false, lastTick = null, speed = 1, tMax = 30, h = .01, method = 'rk4', boxL = 3;
let sim = null, probeSpecs = [], nextProbe = 0, drag = null, hover = null, renderRequested = false, lastMetrics = 0;
let heatKey = '', heatScale = 1, heatZero = false;

/* ---------- view ---------- */
function resize() {
  const rect = canvas.getBoundingClientRect();
  if (rect.width < 40) return;
  width = rect.width; height = rect.height; dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  pixel.width = Math.ceil(width); pixel.height = Math.ceil(height);
  heatKey = '';
  queue();
}
const worldToScreen = (x, y) => [width / 2 + (x - pan[0]) * scale, height / 2 - (y - pan[1]) * scale];
const worldFromScreen = (px, py) => [(px - width / 2) / scale + pan[0], (height / 2 - py) / scale + pan[1]];
/** z-up camera: turn about the z-axis by yaw, then tilt by pitch (right-handed). */
function projection([x, y, z = 0]) {
  const c = Math.cos(yaw), s = Math.sin(yaw), p = Math.cos(pitch), q = Math.sin(pitch);
  return [c * x - s * y, p * z + q * (s * x + c * y)];
}
const project = v => worldToScreen(...projection(v));
const toScreen = D === 3 ? project : p => worldToScreen(p[0], p[1]);

function fitView() {
  if (D === 2) {
    const L = PRESETS[presetKey]?.L ?? 3;
    pan = [0, 0]; scale = clamp(Math.min((width - 40) / (2 * L), (height - 40) / (2 * L)), 5, 250);
  } else {
    const pts = [];
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) pts.push(projection([x * boxL, y * boxL, z * boxL]));
    const lo = [0, 1].map(k => Math.min(...pts.map(p => p[k]))), hi = [0, 1].map(k => Math.max(...pts.map(p => p[k])));
    pan = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
    scale = clamp(Math.min((width - 60) / (hi[0] - lo[0]), (height - 60) / (hi[1] - lo[1])), 5, 250);
  }
  heatKey = ''; queue();
}

/* ---------- simulation ---------- */
function spawnRegion() {
  if (D === 3) return {lo: [-boxL, -boxL, -boxL], hi: [boxL, boxL, boxL]};
  const [l, b] = worldFromScreen(0, height), [r, t] = worldFromScreen(width, 0);
  return {lo: [l, b], hi: [r, t]};
}
function inRegion(p, reg, m) {
  for (let k = 0; k < D; k++) {
    const pad = m * (reg.hi[k] - reg.lo[k]);
    if (!(p[k] >= reg.lo[k] - pad && p[k] <= reg.hi[k] + pad)) return false;
  }
  return true;
}
function spawn(i, reg, staggered = false) {
  for (let k = 0; k < D; k++) sim.x[D * i + k] = reg.lo[k] + (reg.hi[k] - reg.lo[k]) * sim.rng();
  sim.ttl[i] = sim.life > 0 ? sim.life * (.6 + .4 * sim.rng()) : Infinity;
  sim.age[i] = staggered && sim.life > 0 ? sim.ttl[i] * sim.rng() : 0;
  sim.trailCount[i] = 0;
}
function readSettings() {
  h = num('vl-step', .001, .1, .01);
  method = el('vl-method').value === 'euler' ? 'euler' : 'rk4';
  tMax = num('vl-tmax', 1, 1000, 30);
  if (D === 3) boxL = num('vl-box-size', .5, 50, 3);
}
function newSim() {
  readSettings();
  const N = Math.round(num('vl-n', 10, 3000, 500));
  sim = {
    t: 0, steps: 0, N, life: num('vl-life', 0, 1000, 6), rng: makeRng(20261202),
    x: new Float64Array(D * N), age: new Float64Array(N), ttl: new Float64Array(N),
    trail: new Float64Array(N * TRAIL_LEN * D), trailCount: new Uint8Array(N), trailHead: new Uint8Array(N),
    probes: [],
  };
  const reg = spawnRegion();
  for (let i = 0; i < N; i++) spawn(i, reg, true);
  activateProbes();
  heatKey = '';
}
function pushTrails() {
  for (let i = 0; i < sim.N; i++) {
    const head = sim.trailHead[i], base = (i * TRAIL_LEN + head) * D;
    for (let k = 0; k < D; k++) sim.trail[base + k] = sim.x[D * i + k];
    sim.trailHead[i] = (head + 1) % TRAIL_LEN;
    sim.trailCount[i] = Math.min(sim.trailCount[i] + 1, TRAIL_LEN);
  }
}
function stepSim() {
  const t = sim.t, reg = spawnRegion(), p = new Array(D);
  for (let i = 0; i < sim.N; i++) {
    for (let k = 0; k < D; k++) p[k] = sim.x[D * i + k];
    const q = integrateStep(F, p, t, h, method);
    sim.age[i] += h;
    if (!q || !inRegion(q, reg, .04) || sim.age[i] > sim.ttl[i]) { spawn(i, reg); continue; }
    for (let k = 0; k < D; k++) sim.x[D * i + k] = q[k];
  }
  for (const probe of sim.probes) stepProbe(probe, t);
  sim.steps++;
  if (sim.steps % TRAIL_EVERY === 0) pushTrails();
  sim.t = sim.steps * h;
  activateProbes();
}
/** Advance toward `target`, at most ~12 ms per animation frame. */
function advance(target) {
  if (!F) return true;
  if (!sim || target < sim.t - h) newSim();  // only a real rewind restarts the run
  const deadline = performance.now() + 12;
  while (sim.t + h / 2 <= target && performance.now() < deadline) stepSim();
  return sim.t + h / 2 > target;
}

/* ---------- probes ---------- */
function axisVector(axis, info) {
  if (axis === 'x') return [1, 0, 0];
  if (axis === 'y') return [0, 1, 0];
  if (axis === 'z') return [0, 0, 1];
  return info && norm(info.curl) > 1e-9 ? normalize(info.curl) : [0, 0, 1];
}
function makeProbe(spec) {
  const c = spec.p.slice(), info = divCurl(F, c, sim.t);
  if (D === 2) {
    const ring = new Float64Array(2 * RING_POINTS);
    for (let j = 0; j < RING_POINTS; j++) {
      const a = 2 * Math.PI * j / RING_POINTS;
      ring[2 * j] = c[0] + spec.r * Math.cos(a); ring[2 * j + 1] = c[1] + spec.r * Math.sin(a);
    }
    return {spec, c, ring, size0: Math.abs(polygonArea(ring)), theta: 0, logInt: 0, info, lost: !info};
  }
  const pts = new Float64Array(MESH.unit.length);
  for (let i = 0; i < pts.length; i++) pts[i] = c[i % 3] + spec.r * MESH.unit[i];
  const n = axisVector(spec.axis, info);
  return {spec, c, pts, size0: Math.abs(meshVolume(pts, MESH.tris)), theta: 0, logInt: 0, info, n, u: perpendicular(n), omega: info ? dot(info.curl, n) / 2 : 0, lost: !info};
}
function activateProbes() {
  for (const spec of probeSpecs) {
    if (sim.t < spec.birth - 1e-9 || sim.probes.some(p => p.spec === spec)) continue;
    sim.probes.push(makeProbe(spec));
  }
}
function probeDeriv(s, t) {
  const c = s.slice(0, D), f = F(c, t), dc = divCurl(F, c, t);
  if (!dc || !f.every(finite)) return null;
  return D === 2 ? [...f, dc.div, dc.curl / 2] : [...f, dc.div];
}
function stepProbe(probe, t) {
  if (probe.lost) return;
  const arr = D === 2 ? probe.ring : probe.pts, q = new Array(D);
  for (let j = 0; j < arr.length; j += D) {
    for (let k = 0; k < D; k++) q[k] = arr[j + k];
    const r = integrateStep(F, q, t, h, method);
    if (!r) { probe.lost = true; return; }
    for (let k = 0; k < D; k++) arr[j + k] = r[k];
  }
  const s = D === 2 ? [...probe.c, probe.logInt, probe.theta] : [...probe.c, probe.logInt];
  const r = integrateStep(probeDeriv, s, t, h, method);
  if (!r) { probe.lost = true; return; }
  probe.c = r.slice(0, D); probe.logInt = r[D];
  if (D === 2) probe.theta = r[D + 1];
  probe.info = divCurl(F, probe.c, t + h);
  if (!probe.info) { probe.lost = true; return; }
  if (D === 3) {
    if (probe.spec.axis === 'curl' && norm(probe.info.curl) > 1e-9) probe.n = normalize(probe.info.curl);
    const proj = dot(probe.u, probe.n);
    let u = probe.u.map((v, i) => v - proj * probe.n[i]);
    u = norm(u) > 1e-9 ? normalize(u) : perpendicular(probe.n);
    probe.omega = dot(probe.info.curl, probe.n) / 2;
    probe.u = rotateAbout(u, probe.n, probe.omega * h);
    probe.theta += probe.omega * h;
  }
}
function addProbe(p) {
  if (!F) return;
  if (!sim) newSim();
  const spec = {
    id: ++nextProbe, p: p.slice(), birth: sim.t, colorIndex: (nextProbe - 1) % PROBE_COLORS.length,
    r: num('vl-radius', .02, 5, D === 3 ? .4 : .3), axis: D === 3 ? el('vl-axis').value : null,
  };
  probeSpecs.push(spec);
  while (probeSpecs.length > MAX_PROBES) {
    const old = probeSpecs.shift();
    sim.probes = sim.probes.filter(q => q.spec !== old);
  }
  activateProbes(); lastMetrics = 0; queue();
}
function clearProbes() { probeSpecs = []; if (sim) sim.probes = []; lastMetrics = 0; queue(); }

/* ---------- drawing ---------- */
function gridLines() {
  const [left, bottom] = worldFromScreen(0, height), [right, top] = worldFromScreen(width, 0);
  const raw = 75 / scale, pow = 10 ** Math.floor(Math.log10(raw)), unit = ([1, 2, 5, 10].find(n => n * pow >= raw) || 10) * pow;
  ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(160,180,205,.28)'; ctx.beginPath();
  for (let x = Math.ceil(left / unit) * unit; x < right; x += unit) { const sx = worldToScreen(x, 0)[0]; ctx.moveTo(sx, 0); ctx.lineTo(sx, height); }
  for (let y = Math.ceil(bottom / unit) * unit; y < top; y += unit) { const sy = worldToScreen(0, y)[1]; ctx.moveTo(0, sy); ctx.lineTo(width, sy); }
  ctx.stroke();
  if (D === 3) return;
  ctx.strokeStyle = '#95a9c1'; ctx.beginPath();
  const [ax, ay] = worldToScreen(0, 0);
  if (ax >= 0 && ax <= width) { ctx.moveTo(ax, 0); ctx.lineTo(ax, height); }
  if (ay >= 0 && ay <= height) { ctx.moveTo(0, ay); ctx.lineTo(width, ay); }
  ctx.stroke();
}
function robustScale(values) {
  const abs = values.filter(finite).map(Math.abs).sort((a, b) => a - b);
  return Math.max(abs.length ? abs[Math.floor(.95 * (abs.length - 1))] : 0, .05);
}
function setLegend(title, lo, hi, sequential) {
  const legend = el('vl-legend');
  if (title === null) { legend.hidden = true; return; }
  legend.hidden = false;
  legend.classList.toggle('is-sequential', sequential);
  setText('vl-legend-title', title); setText('vl-legend-min', lo); setText('vl-legend-max', hi);
}
function drawHeat2D() {
  const kind = el('vl-heat').value;
  if (kind === 'none' || !F) { setLegend(null); return; }
  const cell = timeDep ? 10 : 8, cols = Math.ceil(width / cell), rows = Math.ceil(height / cell);
  const t = sim ? sim.t : 0;
  const key = [kind, cols, rows, scale, pan[0], pan[1], fieldVersion, timeDep ? t : 0].join('|');
  if (key !== heatKey) {
    const values = new Float64Array(cols * rows);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const dc = divCurl(F, worldFromScreen((c + .5) * cell, (r + .5) * cell), t);
      values[r * cols + c] = dc ? (kind === 'div' ? dc.div : dc.curl) : NaN;
    }
    heatScale = robustScale(Array.from(values));
    heatZero = Array.from(values).every(v => !finite(v) || Math.abs(v) < 1e-6);
    heat.width = cols; heat.height = rows;
    const img = hg.createImageData(cols, rows);
    for (let i = 0; i < values.length; i++) {
      const u = finite(values[i]) ? clamp(values[i] / heatScale, -1, 1) : 0;
      const col = mix(WHITE, u >= 0 ? RED : BLUE, Math.abs(u) * .45);
      img.data.set([col[0], col[1], col[2], 255], 4 * i);
    }
    hg.putImageData(img, 0, 0); heatKey = key;
  }
  ctx.save(); ctx.imageSmoothingEnabled = true; ctx.drawImage(heat, 0, 0, width, height); ctx.restore();
  const title = kind === 'div' ? '∇·F' : '(∇×F)·k';
  setLegend(heatZero ? `${title} = 0 in view` : title, `−${format(heatScale)}`, `+${format(heatScale)}`, false);
}
function arrowHead(p, a, b, color) {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
  if (!(len > 3)) return;
  const ux = dx / len, uy = dy / len, head = 4, side = 2.2;
  p.line(b[0], b[1], b[0] - ux * head - uy * side, b[1] - uy * head + ux * side, color);
  p.line(b[0], b[1], b[0] - ux * head + uy * side, b[1] - uy * head - ux * side, color);
}
function drawArrows2D(p) {
  if (!el('vl-arrows').checked) return;
  const t = sim ? sim.t : 0;
  for (let sy = 20; sy < height; sy += 40) for (let sx = 20; sx < width; sx += 40) {
    const v = F(worldFromScreen(sx, sy), t), n = Math.hypot(v[0], v[1]);
    if (!finite(n) || !(n > 1e-12)) continue;
    const ux = v[0] / n, uy = -v[1] / n, a = [sx - ux * 9, sy - uy * 9], b = [sx + ux * 9, sy + uy * 9];
    p.line(a[0], a[1], b[0], b[1], ARROW); arrowHead(p, a, b, ARROW);
  }
}
function drawArrows3D(p) {
  const colorMode = el('vl-color').value;
  if (!el('vl-arrows').checked) { setLegend(null); return; }
  const t = sim ? sim.t : 0, G = 5, sp = 2 * boxL / G, items = [];
  for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) for (let k = 0; k < G; k++) {
    const q = [-boxL + (i + .5) * sp, -boxL + (j + .5) * sp, -boxL + (k + .5) * sp];
    const v = F(q, t), n = norm(v);
    if (!v.every(finite) || !(n > 1e-12)) continue;
    let value = 0;
    if (colorMode !== 'plain') { const dc = divCurl(F, q, t); value = dc ? (colorMode === 'div' ? dc.div : norm(dc.curl)) : NaN; }
    items.push({q, d: v.map(x => x / n), value});
  }
  const s = robustScale(items.map(it => it.value));
  for (const {q, d, value} of items) {
    let color = ARROW;
    if (colorMode === 'div') { const u = finite(value) ? clamp(value / s, -1, 1) : 0; color = rgb(mix(GRAY, u >= 0 ? RED : BLUE, Math.abs(u))); }
    if (colorMode === 'curl') color = rgb(mix(GRAY, PURPLE, finite(value) ? clamp(value / s, 0, 1) : 0));
    const a = project(q.map((x, m) => x - d[m] * sp * .24)), b = project(q.map((x, m) => x + d[m] * sp * .24));
    p.line(a[0], a[1], b[0], b[1], color); arrowHead(p, a, b, color);
  }
  const zero = items.every(it => !finite(it.value) || Math.abs(it.value) < 1e-6);
  if (colorMode === 'div') setLegend(zero ? '∇·F = 0 in box' : '∇·F', `−${format(s)}`, `+${format(s)}`, false);
  else if (colorMode === 'curl') setLegend(zero ? '∇×F = 0 in box' : '|∇×F|', '0', format(s), true);
  else setLegend(null);
}
function drawBox3D(p) {
  const L = boxL, o = project([0, 0, 0]);
  if (el('vl-box').checked) {
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      for (const [u, v] of [[[-1, a, b], [1, a, b]], [[a, -1, b], [a, 1, b]], [[a, b, -1], [a, b, 1]]]) {
        const s = project(u.map(x => x * L)), e = project(v.map(x => x * L));
        p.line(s[0], s[1], e[0], e[1], '#ccd8e6');
      }
    }
  }
  for (let axis = 0; axis < 3; axis++) {
    const end = [0, 0, 0]; end[axis] = L * 1.15;
    const e = project(end);
    p.line(o[0], o[1], e[0], e[1], ['#de5b65', '#2b9e75', '#3a63da'][axis]);
    ctx.fillStyle = ['#b84a56', '#158362', '#3159bc'][axis];
    ctx.font = '12px ui-monospace,monospace'; ctx.fillText(['x', 'y', 'z'][axis], e[0] + 5, e[1] - 3);
  }
}
function drawParticles(p) {
  if (!sim) return;
  const trails = el('vl-trails').checked, q = new Array(D);
  for (let i = 0; i < sim.N; i++) {
    for (let k = 0; k < D; k++) q[k] = sim.x[D * i + k];
    const head = toScreen(q);
    if (trails && sim.trailCount[i] > 0) {
      let prev = null;
      for (let j = 0; j < sim.trailCount[i]; j++) {
        const slot = (sim.trailHead[i] - sim.trailCount[i] + j + TRAIL_LEN) % TRAIL_LEN, base = (i * TRAIL_LEN + slot) * D;
        for (let k = 0; k < D; k++) q[k] = sim.trail[base + k];
        const s = toScreen(q);
        if (prev) p.line(prev[0], prev[1], s[0], s[1], TRAIL);
        prev = s;
      }
      p.line(prev[0], prev[1], head[0], head[1], TRAIL);
    }
    p.point(head[0], head[1], PARTICLE, 1);
  }
}
function probeOutline(p, probe) {
  const color = PROBE_COLORS[probe.spec.colorIndex];
  if (D === 2) {
    const pts = [];
    for (let j = 0; j < RING_POINTS; j++) pts.push(worldToScreen(probe.ring[2 * j], probe.ring[2 * j + 1]));
    for (let j = 0; j < RING_POINTS; j++) { const a = pts[j], b = pts[(j + 1) % RING_POINTS]; p.line(a[0], a[1], b[0], b[1], color); }
    return;
  }
  const at = i => project([probe.pts[3 * i], probe.pts[3 * i + 1], probe.pts[3 * i + 2]]);
  for (const line of [...MESH.rings, ...MESH.meridians]) {
    let prev = at(line[0]);
    for (let j = 1; j < line.length; j++) { const s = at(line[j]); p.line(prev[0], prev[1], s[0], s[1], hexA(color, .75)); prev = s; }
  }
}
function probeFill(probe) {
  if (D !== 2) return;
  ctx.beginPath();
  for (let j = 0; j < RING_POINTS; j++) { const [x, y] = worldToScreen(probe.ring[2 * j], probe.ring[2 * j + 1]); j ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
  ctx.closePath(); ctx.fillStyle = hexA(PROBE_COLORS[probe.spec.colorIndex], .13); ctx.fill();
}
function paddleWheel(probe) {
  const color = PROBE_COLORS[probe.spec.colorIndex], c = toScreen(probe.c);
  ctx.save(); ctx.lineCap = 'round';
  if (D === 2) {
    const R = probe.spec.r * .85 * scale;
    for (let k = 0; k < 4; k++) {
      const a = probe.theta + k * Math.PI / 2;
      ctx.beginPath(); ctx.moveTo(c[0], c[1]); ctx.lineTo(c[0] + R * Math.cos(a), c[1] - R * Math.sin(a));
      ctx.strokeStyle = k ? hexA(color, .8) : '#172b46'; ctx.lineWidth = k ? 1.6 : 2.6; ctx.stroke();
    }
    const m = worldToScreen(probe.ring[0], probe.ring[1]);
    ctx.beginPath(); ctx.arc(m[0], m[1], 3, 0, 2 * Math.PI); ctx.fillStyle = color; ctx.fill();
  } else {
    const R = probe.spec.r * 1.3, n = probe.n, u = probe.u, v = cross(n, u);
    const pt = (a, rad = R) => project(probe.c.map((x, i) => x + rad * (Math.cos(a) * u[i] + Math.sin(a) * v[i])));
    ctx.beginPath();
    for (let k = 0; k <= 40; k++) { const s = pt(2 * Math.PI * k / 40); k ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1]); }
    ctx.strokeStyle = hexA(color, .9); ctx.lineWidth = 1.3; ctx.stroke();
    for (let k = 0; k < 4; k++) {
      const s = pt(k * Math.PI / 2);
      ctx.beginPath(); ctx.moveTo(c[0], c[1]); ctx.lineTo(s[0], s[1]);
      ctx.strokeStyle = k ? hexA(color, .9) : '#172b46'; ctx.lineWidth = k ? 1.6 : 2.6; ctx.stroke();
    }
    // Wheel axis n (dashed) and the curl vector ∇×F.
    const a = project(probe.c.map((x, i) => x - R * 1.2 * n[i])), b = project(probe.c.map((x, i) => x + R * 1.2 * n[i]));
    ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
    ctx.strokeStyle = hexA(color, .7); ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]);
    const curl = probe.info?.curl;
    if (curl && norm(curl) > 1e-6) {
      const e = project(probe.c.map((x, i) => x + R * 2 * curl[i] / norm(curl)));
      ctx.beginPath(); ctx.moveTo(c[0], c[1]); ctx.lineTo(e[0], e[1]); ctx.strokeStyle = '#172b46'; ctx.lineWidth = 1.8; ctx.stroke();
      const dx = e[0] - c[0], dy = e[1] - c[1], l = Math.hypot(dx, dy);
      if (l > 6) {
        const ux = dx / l, uy = dy / l;
        ctx.beginPath(); ctx.moveTo(e[0], e[1]); ctx.lineTo(e[0] - 7 * ux - 3.5 * uy, e[1] - 7 * uy + 3.5 * ux);
        ctx.lineTo(e[0] - 7 * ux + 3.5 * uy, e[1] - 7 * uy - 3.5 * ux); ctx.closePath(); ctx.fillStyle = '#172b46'; ctx.fill();
      }
      ctx.font = '11px ui-monospace,monospace'; ctx.fillStyle = '#172b46'; ctx.fillText('∇×F', e[0] + 5, e[1] - 4);
    }
  }
  ctx.beginPath(); ctx.arc(c[0], c[1], 3.2, 0, 2 * Math.PI); ctx.fillStyle = '#fff'; ctx.fill();
  ctx.strokeStyle = color; ctx.lineWidth = 1.4; ctx.stroke();
  if (probe.lost) { ctx.font = '11px ui-monospace,monospace'; ctx.fillStyle = color; ctx.fillText('lost', c[0] + 6, c[1] - 6); }
  ctx.restore();
}
function draw() {
  renderRequested = false;
  ctx.fillStyle = '#fbfdff'; ctx.fillRect(0, 0, width, height);
  if (D === 2) drawHeat2D();
  gridLines();
  pg.clearRect(0, 0, pixel.width, pixel.height);
  const p = new PixelPainter(pg, width, height, 1);
  const probes = sim ? sim.probes : [];
  if (F) {
    if (D === 2) { for (const probe of probes) probeFill(probe); drawArrows2D(p); }
    else { drawBox3D(p); drawArrows3D(p); }
    drawParticles(p);
    for (const probe of probes) probeOutline(p, probe);
  }
  ctx.save(); ctx.imageSmoothingEnabled = false; ctx.drawImage(pixel, 0, 0, width, height); ctx.restore();
  for (const probe of probes) paddleWheel(probe);
  updateHover();
  if (performance.now() - lastMetrics > 120) { lastMetrics = performance.now(); updateMetrics(); }
}
function queue() { if (renderRequested) return; renderRequested = true; requestAnimationFrame(draw); }

/* ---------- readouts ---------- */
function updateHover() {
  const t = sim ? sim.t : 0;
  if (D === 3 || !hover || !F) {
    setText('dl-coordinates', D === 3 ? `3D · box ±${format(boxL)} · ${sim ? sim.N : 0} particles` : `2D · ${sim ? sim.N : 0} particles`);
    return;
  }
  const w = worldFromScreen(...hover), dc = divCurl(F, w, t);
  setText('dl-coordinates', `x ${format(w[0])} · y ${format(w[1])} · ∇·F ${format(dc?.div)} · curl ${format(dc?.curl)}`);
}
function updateMetrics() {
  const box = el('vl-metrics');
  const probes = sim ? sim.probes : [];
  if (!probes.length) {
    box.textContent = D === 2 ? 'Click the plot to drop a probe.' : 'Set a position and press “Place probe”.';
    return;
  }
  const rows = probes.slice().reverse().map(probe => {
    const color = PROBE_COLORS[probe.spec.colorIndex], info = probe.info;
    const ratio = D === 2 ? Math.abs(polygonArea(probe.ring)) / probe.size0 : Math.abs(meshVolume(probe.pts, MESH.tris)) / probe.size0;
    const lines = [`<div class="vl-probe-title"><span class="vl-dot" style="background:${color}"></span>probe ${probe.spec.id} · (${probe.c.map(format).join(', ')})${probe.lost ? ' · lost' : ''}</div>`];
    if (D === 2) {
      lines.push(`∇·F = ${format(info?.div)} &nbsp; curl = ${format(info?.curl)}`);
      lines.push(`A/A₀ = ${format(ratio)} &nbsp; e<sup>∫∇·F dt</sup> = ${format(Math.exp(probe.logInt))}`);
      lines.push(`paddle ω = ${format(info ? info.curl / 2 : NaN)} &nbsp; θ = ${format(probe.theta)} rad`);
    } else {
      lines.push(`∇·F = ${format(info?.div)}`);
      lines.push(`∇×F = (${info ? info.curl.map(format).join(', ') : '—'})`);
      lines.push(`V/V₀ = ${format(ratio)} &nbsp; e<sup>∫∇·F dt</sup> = ${format(Math.exp(probe.logInt))}`);
      lines.push(`axis n = (${probe.n.map(format).join(', ')})`);
      lines.push(`ω = ½(∇×F)·n = ${format(probe.omega)} &nbsp; θ = ${format(probe.theta)} rad`);
    }
    return `<div class="vl-probe">${lines.map(l => l.startsWith('<div') ? l : `<div>${l}</div>`).join('')}</div>`;
  });
  box.innerHTML = rows.join('');
}
function typeset(node) {
  const MJ = window.MathJax;
  if (MJ?.typesetPromise) { MJ.typesetClear?.([node]); MJ.typesetPromise([node]).catch(() => {}); }
  else if (MJ?.startup?.promise) MJ.startup.promise.then(() => typeset(node));
}
function updateFormulaCard() {
  const box = el('vl-current');
  box.replaceChildren();
  const add = (cls, text) => { const d = document.createElement('div'); d.className = cls; d.textContent = text; box.append(d); };
  const preset = PRESETS[presetKey];
  const exprs = INPUTS.map(id => el(id).value.trim() || '\\;?\\;');
  add('vl-current-name', preset ? preset.name : 'Custom field');
  add('vl-current-line', String.raw`\(\mathbf F=\big(${exprs.join(',\\;')}\big)\)`);
  if (preset) {
    add('vl-current-line', String.raw`\(\nabla\cdot\mathbf F=${preset.div}\)`);
    add('vl-current-line', D === 2 ? String.raw`\((\nabla\times\mathbf F)\cdot\mathbf k=${preset.curl}\)` : String.raw`\(\nabla\times\mathbf F=${preset.curl}\)`);
    add('vl-note', preset.note);
  } else {
    add('vl-note', D === 2
      ? '∇·F와 curl은 수치 미분으로 계산한다. 커서를 그래프 위에 올리거나 probe를 놓아 값을 확인해 보자.'
      : '∇·F와 ∇×F는 수치 미분으로 계산한다. probe를 놓아 값을 확인해 보자.');
  }
  typeset(box);
}

/* ---------- field / presets ---------- */
function setError(text) { setText('vl-error', text); el('vl-error').hidden = !text; }
function compileInputs() {
  try {
    const G = compileField(INPUTS.map(id => el(id).value), D);
    F = G; timeDep = isTimeDependent(G, D); fieldVersion++; heatKey = '';
    setError('');
    return true;
  } catch (e) { setError(e.message); return false; }
}
function restart() {
  playing = false; time = 0; sim = null;
  if (F) newSim();
  syncTime(); queue();
}
function applyPreset(key) {
  const preset = PRESETS[key];
  if (!preset) { presetKey = ''; updateFormulaCard(); return; }
  presetKey = key; el('vl-preset').value = key;
  INPUTS.forEach((id, i) => { el(id).value = preset.eq[i]; });
  if (D === 3) { el('vl-box-size').value = String(preset.L); boxL = preset.L; ['vl-px', 'vl-py', 'vl-pz'].forEach((id, i) => { el(id).value = String(preset.probe[i]); }); }
  compileInputs(); fitView();
  nextProbe = 0; probeSpecs = [];
  const r = num('vl-radius', .02, 5, D === 3 ? .4 : .3);
  probeSpecs.push({id: ++nextProbe, p: preset.probe.slice(), birth: 0, colorIndex: 0, r, axis: D === 3 ? el('vl-axis').value : null});
  updateFormulaCard(); restart();
  setText('dl-result', `${preset.name}${timeDep ? ' · time-dependent' : ''}`);
}
function populatePresets() {
  const select = el('vl-preset'), groups = {};
  for (const [key, preset] of Object.entries(PRESETS)) {
    if (!groups[preset.group]) {
      groups[preset.group] = document.createElement('optgroup');
      groups[preset.group].label = preset.group;
      select.append(groups[preset.group]);
    }
    const opt = document.createElement('option'); opt.value = key; opt.textContent = preset.name;
    groups[preset.group].append(opt);
  }
}

/* ---------- playback ---------- */
function syncTime() {
  const s = el('dl-time');
  s.max = String(tMax); s.value = String(clamp(time, 0, tMax));
  setText('dl-time-value', `t = ${format(sim ? sim.t : time)}`);
  setText('dl-play', playing ? 'Ⅱ Pause' : '▶ Play');
  el('dl-play').disabled = !F;
}
function frame(now) {
  const elapsed = lastTick === null ? 0 : clamp((now - lastTick) / 1000, 0, .08); lastTick = now;
  if (playing) { time = clamp(time + elapsed * speed, 0, tMax); if (time >= tMax) playing = false; }
  const caught = advance(time);
  setText('dl-status', !F ? 'Ready' : !caught ? 'Computing…' : playing ? 'Playing' : 'Paused');
  syncTime(); queue();
  if (playing || !caught) requestAnimationFrame(frame); else lastTick = null;
}
function kick() { lastTick = null; requestAnimationFrame(frame); }

/* ---------- events ---------- */
populatePresets();
el('vl-preset').addEventListener('change', () => {
  const key = el('vl-preset').value;
  if (key) applyPreset(key); else { presetKey = ''; updateFormulaCard(); }
});
let editTimer = null;
for (const id of INPUTS) el(id).addEventListener('input', () => {
  clearTimeout(editTimer);
  editTimer = setTimeout(() => {
    presetKey = ''; el('vl-preset').value = '';
    if (compileInputs()) { updateFormulaCard(); restart(); setText('dl-result', `Custom field${timeDep ? ' · time-dependent' : ''}`); }
  }, 300);
});
const simInputs = ['vl-n', 'vl-life', 'vl-step', 'vl-method', ...(D === 3 ? ['vl-box-size'] : [])];
for (const id of simInputs) el(id).addEventListener('change', () => {
  sim = null; if (D === 3) { readSettings(); fitView(); }
  kick();
});
el('vl-tmax').addEventListener('change', () => { readSettings(); time = Math.min(time, tMax); kick(); });
el('vl-respawn').addEventListener('click', () => {
  if (!sim) return;
  sim.life = num('vl-life', 0, 1000, 6);
  const reg = spawnRegion();
  for (let i = 0; i < sim.N; i++) spawn(i, reg, true);
  queue();
});
el('vl-clear-probes').addEventListener('click', clearProbes);
for (const id of ['vl-arrows', 'vl-trails', ...(D === 2 ? ['vl-heat'] : ['vl-color', 'vl-box'])]) el(id).addEventListener('change', queue);
if (D === 3) {
  el('vl-place').addEventListener('click', () => addProbe(['vl-px', 'vl-py', 'vl-pz'].map(id => num(id, -1e4, 1e4, 0))));
}
el('dl-fit').addEventListener('click', fitView);
el('dl-play').addEventListener('click', () => {
  if (!F) return;
  if (!playing && time >= tMax) time = 0;
  playing = !playing; syncTime(); kick();
});
el('dl-reset-time').addEventListener('click', () => { playing = false; time = 0; sim = null; kick(); });
el('dl-time').addEventListener('pointerdown', () => { playing = false; syncTime(); });
el('dl-time').addEventListener('input', () => { playing = false; time = clamp(Number(el('dl-time').value) || 0, 0, tMax); kick(); });
el('dl-speed').addEventListener('change', () => { speed = Number(el('dl-speed').value) || 1; });

canvas.addEventListener('pointerdown', e => {
  if (e.button !== 0 && e.pointerType === 'mouse') return;
  canvas.focus({preventScroll: true});
  drag = {x: e.offsetX, y: e.offsetY, pan: pan.slice(), yaw, pitch, moved: false};
  canvas.setPointerCapture(e.pointerId); canvas.classList.add('is-moving');
});
canvas.addEventListener('pointermove', e => {
  hover = [e.offsetX, e.offsetY];
  if (!drag) { queue(); return; }
  const dx = e.offsetX - drag.x, dy = e.offsetY - drag.y;
  if (Math.hypot(dx, dy) > 4) drag.moved = true;
  if (!drag.moved) return;
  if (D === 3 && e.shiftKey) { yaw = drag.yaw + dx * .007; pitch = clamp(drag.pitch + dy * .007, -1.5, 1.5); }
  else pan = panByPixels(drag.pan, dx, dy, scale);
  queue();
});
canvas.addEventListener('pointerleave', () => { hover = null; queue(); });
for (const evt of ['pointerup', 'pointercancel']) canvas.addEventListener(evt, e => {
  if (drag && !drag.moved && evt === 'pointerup' && D === 2) addProbe(worldFromScreen(e.offsetX, e.offsetY));
  drag = null; canvas.classList.remove('is-moving');
});
canvas.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const delta = arrowMovement(e.key); if (!delta) return;
  e.preventDefault(); pan = panByPixels(pan, ...delta, scale); queue();
});
canvas.addEventListener('wheel', e => {
  e.preventDefault(); const old = worldFromScreen(e.offsetX, e.offsetY);
  scale = clamp(scale * Math.exp(-e.deltaY * .003), 5, 250);
  const after = worldFromScreen(e.offsetX, e.offsetY);
  pan[0] += old[0] - after[0]; pan[1] += old[1] - after[1]; queue();
}, {passive: false});
new ResizeObserver(resize).observe(canvas);
window.addEventListener('visibilitychange', () => { lastTick = null; });

setText('dl-graph-label', D === 3 ? 'Flow · 3D' : 'Flow · 2D');
resize();
applyPreset(D === 3 ? 'rotation' : 'rotation');
syncTime(); queue();
