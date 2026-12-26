// 화면보다 큰 구의 가운데를 비추고, 그 위에서 Cucker–Smale 무리가 움직입니다. (docs/Mirror.md)
// 좌표는 오른쪽 x, 위 y, 보는 사람 쪽 z. 구는 고정되어 있고,
// 카메라는 (0, 0, EYE)에서 중심을 봅니다. 투시도법이라 가까운 앞면은 크고 먼 뒷면은 작게 보입니다.
import { click, createFlock, step } from './sphere-model.mjs';

const EYE = 2.6;                   // 카메라에서 구의 중심까지의 거리 (반지름 = 1)
const FILL = 0.65;                 // 화면 가운데에서 모서리까지의 거리 / 보이는 구의 반지름
const TILT = (15 * Math.PI) / 180; // 적도를 위에서 내려다보는 각도
const INK = '0, 125, 193';

const canvas = document.querySelector('.works-sphere');
const ctx = canvas.getContext('2d');
const still = window.matchMedia('(prefers-reduced-motion: reduce)');
let flock, last = 0, frame = 0, W = 0, H = 0, R = 1;

function resize() {
  const box = canvas.getBoundingClientRect();
  if (!box.width || !box.height) return;
  W = box.width; H = box.height;
  // 투시도법에서 구의 윤곽은 반지름 EYE/√(EYE² − 1)로 보입니다.
  R = (Math.hypot(W, H) / 2 / FILL) * (Math.sqrt(EYE * EYE - 1) / EYE);
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(W * ratio);
  canvas.height = Math.round(H * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  if (!flock) {
    flock = createFlock(W < 600 ? 180 : 340);
    for (let i = 0; i < 90; i++) step(flock, 1 / 30);
  }
  draw();
}

// (x, y, z)의 화면 위치와 확대율. 깊이 z = 0에서 확대율이 1입니다.
function project(x, y, z) {
  const scale = EYE / (EYE - z);
  return [W / 2 + R * x * scale, H / 2 - R * y * scale, scale];
}
const facing = (z) => z > 1 / EYE; // 카메라에서 보이는 앞면
const shade = (scale) => 0.16 + 0.22 * scale; // 멀수록 옅게

// 적도: 앞쪽은 실선, 뒤쪽은 점선
function equator(front) {
  ctx.lineWidth = front ? 1.4 : 1;
  ctx.setLineDash(front ? [] : [12, 20]);
  ctx.strokeStyle = `rgba(${INK}, ${front ? 0.34 : 0.28})`;
  ctx.beginPath();
  // 뒤쪽 호의 가운데가 −90°. 앞뒤 경계는 z = cos(TILT) sin(t) = 1/EYE인 곳입니다.
  const edge = Math.asin(1 / EYE / Math.cos(TILT));
  const [from, to] = front ? [edge, Math.PI - edge] : [Math.PI - edge, 2 * Math.PI + edge];
  for (let k = 0; k <= 120; k++) {
    const t = from + ((to - from) * k) / 120;
    const [X, Y] = project(Math.cos(t), -Math.sin(TILT) * Math.sin(t), Math.cos(TILT) * Math.sin(t));
    if (k) ctx.lineTo(X, Y); else ctx.moveTo(X, Y);
  }
  ctx.stroke();
  ctx.setLineDash([]);
}

function particles(front) {
  const { n, x, v } = flock;
  ctx.lineCap = 'round';
  for (let i = 0; i < 3 * n; i += 3) {
    if (facing(x[i + 2]) !== front) continue;
    const speed = Math.hypot(v[i], v[i + 1], v[i + 2]) || 1;
    const tail = Math.min(20, 9 + speed * R * 0.02) / R / speed;
    const [X, Y, scale] = project(x[i], x[i + 1], x[i + 2]);
    const [U, V] = project(x[i] - v[i] * tail, x[i + 1] - v[i + 1] * tail, x[i + 2] - v[i + 2] * tail);
    ctx.lineWidth = 1.7 * scale;
    ctx.strokeStyle = `rgba(${INK}, ${shade(scale)})`;
    ctx.beginPath();
    ctx.moveTo(X, Y);
    ctx.lineTo(U, V);
    ctx.stroke();
  }
}

function ring({ c, age }, size) {
  const t = age / 0.7;
  if (t >= 1) return;
  const [X, Y] = project(...c);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = `rgba(${INK}, ${0.5 * (1 - t)})`;
  ctx.beginPath();
  ctx.arc(X, Y, 4 + size * t, 0, 2 * Math.PI);
  ctx.stroke();
}

// 화면의 점을 지나는 시선이 구와 처음 만나는 점 (앞면). 구를 벗어나면 null.
function pick(sx, sy) {
  const u = (sx - W / 2) / R, w = (H / 2 - sy) / R, a = u * u + w * w + EYE * EYE;
  const d = EYE ** 4 - a * (EYE * EYE - 1);
  if (d < 0) return null;
  const t = (EYE * EYE - Math.sqrt(d)) / a;
  return [u * t, w * t, EYE * (1 - t)];
}

function draw() {
  ctx.clearRect(0, 0, W, H);
  equator(false);
  particles(false);
  equator(true);
  particles(true);
  flock.pulls.forEach((c) => ring(c, 26));
  if (flock.blast) ring(flock.blast, 220);
}

function tick(now) {
  step(flock, Math.min((now - last) / 1000, 1 / 30));
  last = now;
  draw();
  frame = requestAnimationFrame(tick);
}

function start() {
  cancelAnimationFrame(frame);
  if (still.matches || !flock) return;
  last = performance.now();
  frame = requestAnimationFrame(tick);
}

document.addEventListener('click', (event) => {
  if (still.matches || !flock || event.target.closest('a, button, input, summary, .side-bar, .search')) return;
  if (!window.getSelection().isCollapsed) return;
  const box = canvas.getBoundingClientRect();
  const point = pick(event.clientX - box.left, event.clientY - box.top);
  if (point) click(flock, point);
});

new ResizeObserver(resize).observe(canvas);
resize();
start();
still.addEventListener('change', start);
