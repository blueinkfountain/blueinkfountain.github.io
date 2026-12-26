// 모든 페이지의 왼쪽 탭 아래에 있는 작은 구. (_includes/head_custom.html)
// 값의 뜻은 sphere-view.mjs에 있습니다.
import { createFlock } from './sphere-model.mjs';
import { show } from './sphere-view.mjs';

const SMALL = {
  ink: '255, 255, 255', alpha: (scale) => 0.2 + 0.28 * scale,
  radius: (W) => W / 2 - 1, outline: 0.45,
  count: () => 130, line: 1.3, tail: 8, burst: 70,
  options: { v0: 0.18, relax: 1.2, gap: 0.12, burstSpeed: 2.2 },
  accepts: (event) => event.target.closest('.side-bar') && !event.target.closest('a, button'),
};


const KEY = 'side-sphere';
const COUNT = SMALL.count();

// 다른 페이지로 옮겨도 이어서 움직이도록 입자의 위치와 속도를 탭이 열려 있는 동안 기억합니다.
function recall() {
  try {
    const { x, v } = JSON.parse(sessionStorage.getItem(KEY));
    if (x.length !== 3 * COUNT || v.length !== 3 * COUNT || ![...x, ...v].every(Number.isFinite)) return undefined;
    const flock = createFlock(COUNT);
    flock.x.set(x);
    flock.v.set(v);
    return flock;
  } catch { return undefined; }
}

const sidebar = document.querySelector('.side-bar'), menu = sidebar?.querySelector('.nav-list');
if (menu) {
  // 탭의 실제 폭은 늘 펼친 크기이고 접힐 때는 오른쪽이 가려질 뿐이라, 구는 움직이지 않습니다.
  const canvas = document.createElement('canvas');
  canvas.className = 'side-sphere';
  canvas.setAttribute('aria-hidden', 'true');
  sidebar.append(canvas);
  const view = show(canvas, { ...SMALL, flock: recall() });

  // 펼친 메뉴가 구까지 내려오면 구를 숨깁니다.
  const makeRoom = () => {
    const bottom = menu.getBoundingClientRect().bottom - sidebar.getBoundingClientRect().top + sidebar.scrollTop;
    const hide = bottom + 10 > window.innerHeight - 315; // 구의 지름 300 + 아래 여백 15
    if (hide === canvas.hidden) return;
    canvas.hidden = hide;
    view.start();
  };
  new ResizeObserver(makeRoom).observe(menu);
  window.addEventListener('resize', makeRoom);
  makeRoom();

  window.addEventListener('pagehide', () => {
    if (!view.flock) return;
    try {
      sessionStorage.setItem(KEY, JSON.stringify({ x: [...view.flock.x], v: [...view.flock.v] }));
    } catch { /* 저장할 수 없으면 새로 시작합니다. */ }
  });
}
