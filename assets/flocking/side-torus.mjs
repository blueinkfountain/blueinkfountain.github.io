// 모든 페이지의 왼쪽 탭 아래에 있는 토러스(도넛). 그 위에서 Cucker–Smale 무리가 움직입니다. (_includes/head_custom.html)
// 모형은 model.mjs, 곡면은 spaces.mjs에 있습니다. 척력과 속력을 유지하는 항은 없습니다.
import { clicker } from './click.mjs';
import { energy, step } from './model.mjs';
import { torus } from './spaces.mjs';
import { start as begin } from './starts.mjs';

// ===== 바꿀 수 있는 값 =====
const INK = '255, 255, 255';                          // 색 (RGB)
const MODEL = { K: 0.12, rho: 1, beta: 0.25 };        // 정렬의 세기, 소통이 약해지는 거리와 정도
const START = { n: 100, s: 0.3, length: 1.2, offset: 0.05, noise: 0.2 }; // 입자 수, 속력, 퍼진 길이, 흔들림
const KIND = 'both';                                  // 처음 배치: both(두 적도), outer, inner, random
const YAW = 0, PITCH = 0.88, EYE = 6;                // 보는 방향(라디안)과 거리
const CLICK = { pull: 2.4, tau: 0.55, drag: 4, crowd: 6, share: 0.5, burst: 0.8, apart: 1.5 }; // 끌기와 산개. 절반(share) 이상 뭉친 덩어리만 흩어집니다.

const KEY = 'side-torus:' + JSON.stringify([MODEL, START, KIND]);
const still = window.matchMedia('(prefers-reduced-motion: reduce)');
const sidebar = document.querySelector('.side-bar'), menu = sidebar?.querySelector('.nav-list');

async function mount() {
  const surface = torus((await import('./torus-table.mjs')).default);
  const canvas = document.createElement('canvas');
  canvas.className = 'side-torus';
  canvas.setAttribute('aria-hidden', 'true');
  sidebar.append(canvas);
  const ctx = canvas.getContext('2d');
  // 윤곽선을 찾고 크기를 맞출 때 쓰는 격자
  const { R, r } = surface, A = 96, B = 48, V = [], F = [];
  for (let i = 0; i < A; i++) {
    for (let j = 0; j < B; j++) {
      const p = (2 * Math.PI * i) / A, t = (2 * Math.PI * (j + 0.5)) / B, q = R + r * Math.cos(t);
      V.push(q * Math.cos(p), q * Math.sin(p), r * Math.sin(t));
      const a = i * B + j, b = ((i + 1) % A) * B + j, c = i * B + ((j + 1) % B), d = ((i + 1) % A) * B + ((j + 1) % B);
      F.push(a, b, c, b, d, c);
    }
  }
  const fresh = () => begin(surface, KIND, START);
  let f = fresh(), W = 0, H = 0, unit = 1, frame = 0, last = 0, idle = 0, fade = 1, outline = [];
  const hand = clicker(surface, CLICK);

  // 다른 페이지로 옮겨도 이어서 움직이도록 상태를 탭이 열려 있는 동안 기억합니다.
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY));
    if (saved.x.length === 3 * f.n && saved.v.length === 3 * f.n && [...saved.x, ...saved.v].every(Number.isFinite)) { f.x.set(saved.x); f.v.set(saved.v); }
  } catch { /* 저장된 것이 없으면 새로 시작합니다. */ }

  // 오른쪽, 위, 카메라 쪽 방향. 구멍은 z축 방향입니다.
  const right = [Math.cos(YAW), Math.sin(YAW), 0];
  const near = [Math.sin(YAW) * Math.cos(PITCH), -Math.cos(YAW) * Math.cos(PITCH), Math.sin(PITCH)];
  const up = [near[1] * right[2] - near[2] * right[1], near[2] * right[0] - near[0] * right[2], near[0] * right[1] - near[1] * right[0]];
  const eye = near.map((t) => t * EYE), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  function project(x) {
    const scale = EYE / (EYE - dot(x, near));
    return [W / 2 + unit * dot(x, right) * scale, H / 2 - unit * dot(x, up) * scale, scale];
  }
  // 카메라를 향한 면이고, 앞쪽의 다른 부분에 가리지 않는가
  function visible(x, n, slack = 0) {
    const d = eye.map((t, k) => t - x[k]), m = Math.hypot(...d), u = d.map((t) => t / m);
    if (dot(n, u) < -slack) return false;
    for (let k = 0, t = 0.03; k < 40 && t < 2.2; k++) {
      const g = surface.distance(x[0] + t * u[0], x[1] + t * u[1], x[2] + t * u[2]);
      if (g < -2e-3) return false;
      t += Math.max(g, 0.012);
    }
    return true;
  }

  // 윤곽선: 시선이 표면에 접하는 곳, n·(eye − x) = 0. 삼각형마다 0이 되는 선분을 찾아 표면에 맞춥니다.
  function contour() {
    outline = [];
    const value = new Float64Array(V.length / 3);
    const tangent = (x) => { const n = surface.normal(x, 0); return dot(n, eye.map((t, k) => t - x[k])); };
    for (let i = 0; i < value.length; i++) value[i] = tangent([V[3 * i], V[3 * i + 1], V[3 * i + 2]]);
    for (let q = 0; q < F.length; q += 3) {
      const ends = [];
      for (let e = 0; e < 3; e++) {
        const a = F[q + e], b = F[q + ((e + 1) % 3)];
        if (value[a] > 0 === value[b] > 0) continue;
        // 변 위에서 이분법
        let lo = 0, hi = 1, x;
        for (let k = 0; k < 18; k++) {
          const t = (lo + hi) / 2;
          x = [0, 1, 2].map((c) => V[3 * a + c] + t * (V[3 * b + c] - V[3 * a + c]));
          surface.project(x, 0);
          if (tangent(x) > 0 === value[a] > 0) lo = t; else hi = t;
        }
        ends.push(x);
      }
      if (ends.length !== 2) continue;
      const path = [0, 0.25, 0.5, 0.75, 1].map((t) => {
        const x = [0, 1, 2].map((c) => ends[0][c] + t * (ends[1][c] - ends[0][c]));
        surface.project(x, 0);
        return x;
      });
      for (let k = 0; k < 4; k++) {
        const m = [0, 1, 2].map((c) => (path[k][c] + path[k + 1][c]) / 2);
        surface.project(m, 0);
        if (visible(m, surface.normal(m, 0), 0.2)) outline.push([project(path[k]), project(path[k + 1])]);
      }
    }
  }

  function resize() {
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const first = !W;
    W = box.width; H = box.height;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * ratio);
    canvas.height = Math.round(H * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    unit = 1;
    let w = 0, h = 0;
    for (let i = 0; i < V.length; i += 3) {
      const [X, Y] = project([V[i], V[i + 1], V[i + 2]]);
      w = Math.max(w, Math.abs(X - W / 2)); h = Math.max(h, Math.abs(Y - H / 2));
    }
    unit = Math.min((W / 2 - 3) / w, (H / 2 - 3) / h);
    contour();
    draw();
    if (first) run();
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.lineCap = 'round';
    const marks = [];
    for (let i = 0; i < 3 * f.n; i += 3) {
      const x = [f.x[i], f.x[i + 1], f.x[i + 2]], v = [f.v[i], f.v[i + 1], f.v[i + 2]], m = Math.hypot(...v) || 1;
      const tail = Math.min(7, 1.5 + m * unit * 0.12) / unit / m;
      marks.push([visible(x, surface.normal(x, 0)), project(x), project(x.map((t, k) => t - v[k] * tail))]);
    }
    const particles = (front) => {
      ctx.strokeStyle = `rgba(${INK}, ${(front ? 0.85 : 0.25) * fade})`;
      for (const [seen, [X, Y, scale], [U, V]] of marks) {
        if (seen !== front) continue;
        ctx.lineWidth = 1.6 * scale;
        ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(U, V); ctx.stroke();
      }
    };
    particles(false);
    ctx.lineWidth = 1;
    ctx.strokeStyle = `rgba(${INK}, 0.45)`;
    ctx.beginPath();
    for (const [[X, Y], [U, V]] of outline) { ctx.moveTo(X, Y); ctx.lineTo(U, V); }
    ctx.stroke();
    particles(true);
    for (const [{ c, age }, size] of [...hand.pulls.map((q) => [q, 20]), ...(hand.blast ? [[hand.blast, 60]] : [])]) {
      if (age >= 0.7) continue;
      const [X, Y] = project(c);
      ctx.lineWidth = 1.3;
      ctx.strokeStyle = `rgba(${INK}, ${0.5 * (1 - age / 0.7)})`;
      ctx.beginPath(); ctx.arc(X, Y, 3 + (size * age) / 0.7, 0, 2 * Math.PI); ctx.stroke();
    }
  }

  function advance(dt) {
    step(f, dt, surface, { ...MODEL, apart: hand.apart }, (acc) => hand.force(f, acc));
    hand.advance(dt);
    // 이 모형은 속력을 되살리지 않습니다. 거의 멈춘 채 5초가 지나면 처음 배치로 다시 시작합니다.
    idle = !hand.busy && Math.sqrt(energy(f)) < 0.12 * START.s ? idle + dt : 0;
    if (idle > 5) { f = fresh(); fade = 0; idle = 0; }
    fade = Math.min(1, fade + dt / 0.8);
  }
  function tick(now) {
    advance(Math.min((now - last) / 1000, 1 / 30));
    last = now;
    draw();
    frame = requestAnimationFrame(tick);
  }
  function run() {
    cancelAnimationFrame(frame);
    if (still.matches || !W || canvas.hidden) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  // 화면의 점을 지나는 시선이 곡면과 처음 만나는 점. 구멍이나 바깥이면 null.
  function pick(sx, sy) {
    const a = (sx - W / 2) / unit, b = (H / 2 - sy) / unit, d = [0, 1, 2].map((k) => a * right[k] + b * up[k] - eye[k]), m = Math.hypot(...d);
    for (let k = 0, t = EYE - 1.5; k < 300 && t < EYE + 1.6; k++) {
      const x = d.map((c, q) => eye[q] + (c / m) * t), g = surface.distance(...x);
      if (g < 1e-3) { surface.project(x, 0); return x; }
      t += 0.8 * g;
    }
    return null;
  }
  document.addEventListener('click', (event) => {
    if (still.matches || canvas.hidden || !W || !event.target.closest('.side-bar') || event.target.closest('a, button')) return;
    const box = canvas.getBoundingClientRect(), c = pick(event.clientX - box.left, event.clientY - box.top);
    if (!c) return;
    hand.click(f, c);
    canvas.dataset.state = hand.blast ? 'burst' : 'pull';
  });

  // 펼친 메뉴가 토러스까지 내려오면 숨깁니다. 탭이 펼쳐지고 접힐 때는 오른쪽이 가려질 뿐 움직이지 않습니다.
  const makeRoom = () => {
    const bottom = menu.getBoundingClientRect().bottom - sidebar.getBoundingClientRect().top + sidebar.scrollTop;
    const hide = bottom + 10 > window.innerHeight - H - 15;
    if (hide === canvas.hidden) return;
    canvas.hidden = hide;
    run();
  };
  new ResizeObserver(resize).observe(canvas);
  resize();
  new ResizeObserver(makeRoom).observe(menu);
  window.addEventListener('resize', () => { canvas.hidden = false; resize(); makeRoom(); run(); });
  makeRoom();
  still.addEventListener('change', run);
  window.addEventListener('pagehide', () => {
    try { sessionStorage.setItem(KEY, JSON.stringify({ x: [...f.x], v: [...f.v] })); } catch { /* 다음 페이지에서 새로 시작합니다. */ }
  });
}

if (menu) {
  // 넓은 화면에서만 씁니다. 표(약 240KB)도 그때만 받습니다.
  const wide = window.matchMedia('(min-width: 50rem)');
  if (wide.matches) mount(); else wide.addEventListener('change', () => mount(), { once: true });
}
