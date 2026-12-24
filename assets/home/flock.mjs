// 홈 배경: 화면 뒤에서 Cucker–Smale 무리가 움직이고, 클릭한 쪽으로 잠깐 끌립니다.
// 뭉친 한가운데를 클릭하면 사방으로 흩어집니다.
import { click, createFlock, step } from './flock-model.mjs';

const canvas = document.querySelector('.home-flock');
const ctx = canvas.getContext('2d');
const still = window.matchMedia('(prefers-reduced-motion: reduce)');
let flock, last = 0, frame = 0;

function resize() {
  const { width, height } = canvas.getBoundingClientRect();
  if (!width || !height) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  if (!flock) {
    flock = createFlock(Math.round(Math.min(200, Math.max(60, (width * height) / 5200))), width, height);
    for (let i = 0; i < 90; i++) step(flock, 1 / 30); // 이미 무리를 지은 상태에서 시작
  }
  flock.width = width;
  flock.height = height;
  draw();
}

function draw() {
  const { n, x, y, vx, vy, width, height, pulls, blast } = flock;
  ctx.clearRect(0, 0, width, height);
  ctx.lineCap = 'round';
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(0, 125, 193, 0.42)';
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const speed = Math.hypot(vx[i], vy[i]) || 1;
    const length = Math.min(22, 5 + speed * 0.06) / speed;
    ctx.moveTo(x[i], y[i]);
    ctx.lineTo(x[i] - vx[i] * length, y[i] - vy[i] * length);
  }
  ctx.stroke();
  ctx.lineWidth = 1.5;
  for (const { x: cx, y: cy, age, size = 26 } of blast ? [...pulls, { ...blast, size: 220 }] : pulls) {
    const t = age / 0.7;
    if (t >= 1) continue;
    ctx.strokeStyle = `rgba(0, 125, 193, ${0.5 * (1 - t)})`;
    ctx.beginPath();
    ctx.arc(cx, cy, 4 + size * t, 0, 2 * Math.PI);
    ctx.stroke();
  }
}

function tick(now) {
  const dt = Math.min((now - last) / 1000, 1 / 30);
  last = now;
  step(flock, dt);
  draw();
  frame = requestAnimationFrame(tick);
}

function start() {
  cancelAnimationFrame(frame);
  if (still.matches || !flock) return; // "동작 줄이기" 설정에서는 멈춘 그림만 보여줍니다.
  last = performance.now();
  frame = requestAnimationFrame(tick);
}

document.addEventListener('click', (event) => {
  if (still.matches || !flock || event.target.closest('a, button, input, .side-bar, .search')) return;
  if (!window.getSelection().isCollapsed) return; // 글을 드래그해 선택한 경우
  const box = canvas.getBoundingClientRect();
  click(flock, event.clientX - box.left, event.clientY - box.top);
});

new ResizeObserver(resize).observe(canvas);
resize();
start();
still.addEventListener('change', start);
