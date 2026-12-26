// 고정된 구 위에서 움직이는 Cucker–Smale 무리를 캔버스에 그립니다.
//   works-sphere.mjs: Works 첫 화면의 배경 (화면보다 큰 구)    side-sphere.mjs: 모든 페이지의 왼쪽 탭 (작은 구)
// 좌표는 오른쪽 x, 위 y, 보는 사람 쪽 z이고 구의 반지름이 1입니다.
// 카메라는 (0, 0, EYE)에서 중심을 봅니다. 투시도법이라 가까운 앞면은 크고 먼 뒷면은 작게 보입니다.
import { click, createFlock, step } from './sphere-model.mjs';

const EYE = 2.6;                   // 카메라에서 구의 중심까지의 거리 (반지름 = 1)
const still = window.matchMedia('(prefers-reduced-motion: reduce)');

// ink: 색(RGB), alpha: 확대율에 따른 진하기, radius: 화면에 보이는 구의 반지름(px)
// line, tail: 입자의 굵기와 최대 길이(px), burst: 흩어질 때 번지는 원의 크기(px)
// options에 없는 값은 sphere-model.mjs의 DEFAULTS를 따릅니다.
// flock: 이어서 쓸 무리 (없으면 새로 만듭니다)
export function show(canvas, look) {
  const ctx = canvas.getContext('2d');
  const INK = look.ink;
  let flock = look.flock, last = 0, frame = 0, W = 0, H = 0, R = 1;

  function resize() {
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    W = box.width; H = box.height;
    // 투시도법에서 구의 윤곽은 반지름 EYE/√(EYE² − 1)로 보입니다.
    R = look.radius(W, H) * (Math.sqrt(EYE * EYE - 1) / EYE);
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * ratio);
    canvas.height = Math.round(H * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (!flock) {
      flock = createFlock(look.count(W));
      for (let i = 0; i < 90; i++) step(flock, 1 / 30, look.options);
      start();
    }
    draw();
  }

  // (x, y, z)의 화면 위치와 확대율. 깊이 z = 0에서 확대율이 1입니다.
  function project(x, y, z) {
    const scale = EYE / (EYE - z);
    return [W / 2 + R * x * scale, H / 2 - R * y * scale, scale];
  }
  const facing = (z) => z > 1 / EYE; // 카메라에서 보이는 앞면

  function particles(front) {
    const { n, x, v } = flock;
    ctx.lineCap = 'round';
    for (let i = 0; i < 3 * n; i += 3) {
      if (facing(x[i + 2]) !== front) continue;
      const speed = Math.hypot(v[i], v[i + 1], v[i + 2]) || 1;
      const tail = Math.min(look.tail, 9 + speed * R * 0.02) / R / speed;
      const [X, Y, scale] = project(x[i], x[i + 1], x[i + 2]);
      const [U, V] = project(x[i] - v[i] * tail, x[i + 1] - v[i + 1] * tail, x[i + 2] - v[i + 2] * tail);
      ctx.lineWidth = look.line * scale;
      ctx.strokeStyle = `rgba(${INK}, ${look.alpha(scale)})`;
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
    particles(false);
    if (look.outline) {
      ctx.lineWidth = 1;
      ctx.strokeStyle = `rgba(${INK}, ${look.outline})`;
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, look.radius(W, H), 0, 2 * Math.PI);
      ctx.stroke();
    }
    particles(true);
    flock.pulls.forEach((c) => ring(c, 26));
    if (flock.blast) ring(flock.blast, look.burst);
  }

  function tick(now) {
    step(flock, Math.min((now - last) / 1000, 1 / 30), look.options);
    last = now;
    draw();
    frame = requestAnimationFrame(tick);
  }

  function start() {
    cancelAnimationFrame(frame);
    if (still.matches || !flock || canvas.hidden) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  document.addEventListener('click', (event) => {
    if (still.matches || !flock || canvas.hidden || !look.accepts(event)) return;
    if (!window.getSelection().isCollapsed) return;
    const box = canvas.getBoundingClientRect();
    const point = pick(event.clientX - box.left, event.clientY - box.top);
    if (point) click(flock, point, look.options);
  });

  new ResizeObserver(resize).observe(canvas);
  resize();
  start();
  still.addEventListener('change', start);
  return { start, get flock() { return flock; } };
}
