// 고정된 구 위에서 Cucker–Smale 무리가 움직입니다. (docs/Mirror.md)
//   본문 배경: 화면보다 큰 구의 가운데를 비춥니다.    왼쪽 탭 아래: 전체가 보이는 작은 구. 둘은 서로 독립입니다.
// 좌표는 오른쪽 x, 위 y, 보는 사람 쪽 z이고 구의 반지름이 1입니다.
// 카메라는 (0, 0, EYE)에서 중심을 봅니다. 투시도법이라 가까운 앞면은 크고 먼 뒷면은 작게 보입니다.
import { click, createFlock, step } from './sphere-model.mjs';

const EYE = 2.6;                   // 카메라에서 구의 중심까지의 거리 (반지름 = 1)
const still = window.matchMedia('(prefers-reduced-motion: reduce)');

// ink: 색(RGB), alpha: 확대율에 따른 진하기, radius: 화면에 보이는 구의 반지름(px)
// line, tail: 입자의 굵기와 최대 길이(px), burst: 흩어질 때 번지는 원의 크기(px)
// options에 없는 값은 sphere-model.mjs의 DEFAULTS를 따릅니다.
const BIG = {
  ink: '0, 125, 193', alpha: (scale) => 0.16 + 0.22 * scale,
  radius: (W, H) => Math.hypot(W, H) / 2 / 0.65,
  count: (W) => (W < 600 ? 180 : 340), line: 1.7, tail: 20, burst: 220, options: {},
  accepts: (event) => !event.target.closest('a, button, input, summary, .side-bar, .search'),
};
const SMALL = {
  ink: '255, 255, 255', alpha: (scale) => 0.2 + 0.28 * scale,
  radius: (W) => W / 2 - 1, outline: 0.45,
  count: () => 130, line: 1.3, tail: 8, burst: 70,
  options: { v0: 0.18, relax: 1.2, gap: 0.12, burstSpeed: 2.2 },
  accepts: (event) => event.target.closest('.side-bar') && !event.target.closest('a, button'),
};

function show(canvas, look) {
  const ctx = canvas.getContext('2d');
  const INK = look.ink;
  let flock, last = 0, frame = 0, W = 0, H = 0, R = 1;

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
  return start;
}

show(document.querySelector('.works-sphere'), BIG);

// 작은 구는 왼쪽 탭 안으로 옮깁니다. 탭의 실제 폭은 늘 펼친 크기이고 접힐 때는 오른쪽이 가려질 뿐이라, 구는 움직이지 않습니다.
const small = document.querySelector('.side-sphere');
const sidebar = document.querySelector('.side-bar'), menu = sidebar.querySelector('.nav-list');
sidebar.append(small);
const startSmall = show(small, SMALL);

// 펼친 메뉴가 구까지 내려오면 구를 숨깁니다.
function makeRoom() {
  const bottom = menu.getBoundingClientRect().bottom - sidebar.getBoundingClientRect().top + sidebar.scrollTop;
  const hide = bottom + 10 > window.innerHeight - 315; // 구의 지름 300 + 아래 여백 15
  if (hide === small.hidden) return;
  small.hidden = hide;
  startSmall();
}
new ResizeObserver(makeRoom).observe(menu);
window.addEventListener('resize', makeRoom);
makeRoom();
