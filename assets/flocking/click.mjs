// 클릭: 누른 곳으로 끌고, 전체의 절반 이상이 뭉친 덩어리를 누르면 그 덩어리만 무작위 방향으로 흩어집니다. 모형에는 없는 힘이고, 누른 직후에만 있습니다.
// 흩어지는 입자는 apart초 동안 누구와도 상호작용하지 않습니다. (step의 options.apart에 clicker의 apart를 넘깁니다)
import { clump, CLUMP } from './clump.mjs';

export const CLICK = { pull: 2.4, tau: 0.55, drag: 4, ...CLUMP, burst: 0.8, apart: 1.5 };

export function clicker(space, options = {}) {
  const p = { ...CLICK, ...options }, way = [0, 0, 0];
  const self = {
    pulls: [], blast: null,
    get busy() { return self.pulls.length > 0 || !!self.blast; },
    get apart() { return self.blast?.who; },
    reset() { self.pulls = []; self.blast = null; },
    click(f, c) {
      if (self.blast) return;
      const x = f.x, d2 = (a, i, b, j) => (a[i] - b[j]) ** 2 + (a[i + 1] - b[j + 1]) ** 2 + (a[i + 2] - b[j + 2]) ** 2;
      const who = clump(f.n, space.area, (i, j) => d2(x, 3 * i, x, 3 * j), (i) => d2(x, 3 * i, c, 0), p);
      if (who) {
        for (let i = 0; i < 3 * f.n; i += 3) {
          if (!who[i / 3]) continue;
          let v = [0, 1, 2].map(() => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random()));
          if (space.id === 'plane') v[2] = 0;
          if (space.normal) { const n = space.normal(f.x, i), o = v[0] * n[0] + v[1] * n[1] + v[2] * n[2]; v = v.map((t, k) => t - o * n[k]); }
          const m = Math.hypot(...v) || 1, s = p.burst * (0.15 + 0.85 * Math.random());
          f.v.set(v.map((t) => (t / m) * s), i);
        }
        self.pulls = [];
        self.blast = { c, age: 0, who };
      } else {
        self.pulls.push({ c, age: 0 });
        if (self.pulls.length > 3) self.pulls.shift();
      }
    },
    force(f, acc) {
      if (!self.pulls.length) return;
      let grip = 0;
      space.prepare(f);
      for (const { c, age } of self.pulls) {
        const fall = Math.exp(-age / p.tau);
        grip = Math.max(grip, fall);
        space.target?.(c);
        for (let i = 0; i < f.n; i++) {
          space.toward(f, i, way, c);
          for (let k = 0; k < 3; k++) acc[3 * i + k] += p.pull * fall * way[k];
        }
      }
      for (let i = 0; i < 3 * f.n; i++) acc[i] -= p.drag * grip * f.v[i];
    },
    advance(dt) {
      for (const q of self.pulls) q.age += dt;
      self.pulls = self.pulls.filter((q) => q.age < 8 * p.tau);
      if (self.blast && (self.blast.age += dt) > p.apart) self.blast = null;
    },
  };
  return self;
}
