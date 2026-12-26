// Works 첫 화면의 배경: 화면보다 큰 구의 가운데를 비춥니다. (docs/Works.md)
// 값의 뜻은 sphere-view.mjs에 있습니다.
import { show } from './sphere-view.mjs';

const BIG = {
  ink: '0, 125, 193', alpha: (scale) => 0.16 + 0.22 * scale,
  radius: (W, H) => Math.hypot(W, H) / 2 / 0.65,
  count: (W) => (W < 600 ? 180 : 340), line: 1.7, tail: 20, burst: 220, options: {},
  accepts: (event) => !event.target.closest('a, button, input, summary, .side-bar, .search'),
};

show(document.querySelector('.works-sphere'), BIG);
