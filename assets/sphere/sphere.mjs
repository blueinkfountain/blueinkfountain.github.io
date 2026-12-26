// ===== 색 =====  아래 세 값만 고치면 됩니다. CSS 색이면 무엇이든 됩니다. 예: '#0a3d8f', 'rgb(10, 61, 143)'
const COLOR = {
  big: '#0a3d8f',    // 큰 구의 입자
  small: '#0a3d8f',  // 작은 구의 입자
  line: '#2f74c0',   // 적도와 작은 구의 윤곽선
};

// 화면보다 큰 구와 그 안의 작은 구. 각 구 위에서 Cucker–Smale 무리가 서로 독립적으로 움직입니다. (docs/Mirror.md)
// 좌표는 오른쪽 x, 위 y, 보는 사람 쪽 z이고, 큰 구의 반지름이 1입니다. 두 구는 중심이 같고 고정되어 있습니다.
// 카메라는 (0, 0, EYE)에서 중심을 봅니다. 투시도법이라 가까운 앞면은 크고 먼 뒷면은 작게 보입니다.
import { click, createFlock, step } from './sphere-model.mjs';

const EYE = 2.6;                   // 카메라에서 중심까지의 거리
const FILL = 0.65;                 // 화면 가운데에서 모서리까지의 거리 / 보이는 큰 구의 반지름
const TILT = (15 * Math.PI) / 180; // 적도를 위에서 내려다보는 각도

// options에 없는 값은 sphere-model.mjs의 DEFAULTS를 따릅니다.
// v0: 기본 속도(구의 반지름 기준), relax: 그 속도로 돌아오는 세기, K: 이웃과 방향을 맞추는 세기, push: 가까울 때 밀어내는 세기
const big = {
  r: 1, color: COLOR.big, count: 340, countNarrow: 180,
  options: { v0: 0.0675, K: 24, push: 0.125 }, // DEFAULTS의 속도 1.5배, 상호작용 0.5배
};
const small = {
  r: 1 / 4, color: COLOR.small, count: 130, countNarrow: 90,
  options: { v0: 0.18, relax: 1.2, gap: 0.12, burstSpeed: 2.2 }, // 0.18 × 1/4 = 0.045: DEFAULTS와 같은 실제 속도
};
const spheres = [big, small];

const canvas = document.querySelector('.works-sphere');
const ctx = canvas.getContext('2d');
const still = window.matchMedia('(prefers-reduced-motion: reduce)');
let last = 0, frame = 0, W = 0, H = 0, R = 1;

function resize() {
  const box = canvas.getBoundingClientRect();
  if (!box.width || !box.height) return;
  W = box.width; H = box.height;
  // 투시도법에서 큰 구의 윤곽은 반지름 EYE/√(EYE² − 1)로 보입니다.
  R = (Math.hypot(W, H) / 2 / FILL) * (Math.sqrt(EYE * EYE - 1) / EYE);
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(W * ratio);
  canvas.height = Math.round(H * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  for (const s of spheres) {
    if (s.flock) continue;
    s.flock = createFlock(W < 600 ? s.countNarrow : s.count);
    for (let i = 0; i < 90; i++) step(s.flock, 1 / 30, s.options);
  }
  draw();
}

// (x, y, z)의 화면 위치와 확대율. 깊이 z = 0에서 확대율이 1입니다.
function project(x, y, z) {
  const scale = EYE / (EYE - z);
  return [W / 2 + R * x * scale, H / 2 - R * y * scale, scale];
}
// 화면에 보이는 구의 반지름(px)
const apparent = (s) => (R * s.r * EYE) / Math.sqrt(EYE * EYE - s.r * s.r);

function stroke(color, alpha, width) {
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = width;
}

// 적도: 앞쪽은 실선, 뒤쪽은 점선
function equator(s, front) {
  stroke(COLOR.line, front ? 0.42 : 0.34, front ? 1.4 : 1);
  ctx.setLineDash(front ? [] : s === big ? [12, 20] : [6, 8]);
  ctx.beginPath();
  // 앞뒤 경계는 시선이 구에 접하는 곳, 곧 z = r cos(TILT) sin(t) = r²/EYE인 곳입니다.
  const edge = Math.asin(s.r / EYE / Math.cos(TILT));
  const [from, to] = front ? [edge, Math.PI - edge] : [Math.PI - edge, 2 * Math.PI + edge];
  for (let k = 0; k <= 120; k++) {
    const t = from + ((to - from) * k) / 120;
    const [X, Y] = project(s.r * Math.cos(t), -s.r * Math.sin(TILT) * Math.sin(t), s.r * Math.cos(TILT) * Math.sin(t));
    if (k) ctx.lineTo(X, Y); else ctx.moveTo(X, Y);
  }
  ctx.stroke();
  ctx.setLineDash([]);
}

function particles(s, front) {
  const { n, x, v } = s.flock, { r } = s;
  ctx.lineCap = 'round';
  for (let i = 0; i < 3 * n; i += 3) {
    if (x[i + 2] > r / EYE !== front) continue;
    const speed = Math.hypot(v[i], v[i + 1], v[i + 2]) || 1;
    const tail = Math.min(20, 9 + speed * r * R * 0.02) / R / speed;
    const [X, Y, scale] = project(r * x[i], r * x[i + 1], r * x[i + 2]);
    const [U, V] = project(r * x[i] - v[i] * tail, r * x[i + 1] - v[i + 1] * tail, r * x[i + 2] - v[i + 2] * tail);
    stroke(s.color, 0.42 + 0.22 * x[i + 2], 1.7 * scale); // 뒤로 갈수록 옅게
    ctx.beginPath();
    ctx.moveTo(X, Y);
    ctx.lineTo(U, V);
    ctx.stroke();
  }
}

function ring(s, { c, age }, size) {
  const t = age / 0.7;
  if (t >= 1) return;
  const [X, Y] = project(s.r * c[0], s.r * c[1], s.r * c[2]);
  stroke(s.color, 0.5 * (1 - t), 1.5);
  ctx.beginPath();
  ctx.arc(X, Y, 4 + size * t, 0, 2 * Math.PI);
  ctx.stroke();
}

function half(s, front) {
  equator(s, front);
  particles(s, front);
}

function draw() {
  ctx.globalAlpha = 1;
  ctx.clearRect(0, 0, W, H);
  // 먼 것부터: 큰 구의 뒷면, 작은 구, 큰 구의 앞면
  half(big, false);
  half(small, false);
  stroke(COLOR.line, 0.42, 1.2);
  ctx.beginPath();
  ctx.arc(W / 2, H / 2, apparent(small), 0, 2 * Math.PI);
  ctx.stroke();
  half(small, true);
  half(big, true);
  for (const s of spheres) {
    s.flock.pulls.forEach((c) => ring(s, c, s === big ? 26 : 16));
    if (s.flock.blast) ring(s, s.flock.blast, s === big ? 220 : 90);
  }
}

function tick(now) {
  const dt = Math.min((now - last) / 1000, 1 / 30);
  last = now;
  for (const s of spheres) step(s.flock, dt, s.options);
  draw();
  frame = requestAnimationFrame(tick);
}

function start() {
  cancelAnimationFrame(frame);
  if (still.matches || !big.flock) return;
  last = performance.now();
  frame = requestAnimationFrame(tick);
}

// 화면의 점을 지나는 시선이 구 s와 처음 만나는 점(단위벡터). 만나지 않으면 null.
function pick(s, sx, sy) {
  const u = (sx - W / 2) / R, w = (H / 2 - sy) / R, a = u * u + w * w + EYE * EYE;
  const d = EYE ** 4 - a * (EYE * EYE - s.r * s.r);
  if (d < 0) return null;
  const t = (EYE * EYE - Math.sqrt(d)) / a;
  return [(u * t) / s.r, (w * t) / s.r, (EYE * (1 - t)) / s.r];
}

document.addEventListener('click', (event) => {
  if (still.matches || !big.flock || event.target.closest('a, button, input, summary, .side-bar, .search')) return;
  if (!window.getSelection().isCollapsed) return;
  const box = canvas.getBoundingClientRect();
  // 작은 구 위를 클릭하면 작은 구에만, 그 바깥이면 큰 구에만 전달합니다.
  for (const s of [small, big]) {
    const point = pick(s, event.clientX - box.left, event.clientY - box.top);
    if (!point) continue;
    click(s.flock, point, s.options);
    canvas.dataset.clicked = s === small ? 'small' : 'big';
    break;
  }
});

new ResizeObserver(resize).observe(canvas);
resize();
start();
still.addEventListener('change', start);
