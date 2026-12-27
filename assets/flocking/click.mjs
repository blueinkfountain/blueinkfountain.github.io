// 클릭: 누른 곳으로 끌고, 뭉친 한가운데를 누르면 무작위 방향으로 흩어집니다. 모형에는 없는 힘이고, 누른 직후에만 있습니다.
export const CLICK = { pull: 2.4, tau: 0.55, drag: 4, crowd: 8, burst: 0.8, free: 1.5 };

export function clicker(space, options = {}) {
  const p = { ...CLICK, ...options }, way = [0, 0, 0];
  const self = {
    pulls: [], blast: null,
    get busy() { return self.pulls.length > 0 || !!self.blast; },
    reset() { self.pulls = []; self.blast = null; },
    // 80%가 들어가는 원판의 밀도가 평균의 crowd배를 넘으면 뭉친 것으로 봅니다.
    click(f, c) {
      if (self.blast) return;
      const d = Float64Array.from({ length: f.n }, (_, i) => Math.hypot(...c.map((t, k) => t - f.x[3 * i + k]))).sort();
      const far = Math.max(d[Math.ceil(0.8 * f.n) - 1], 0.02);
      if ((0.8 * space.area) / (Math.PI * far * far) > p.crowd) {
        for (let i = 0; i < 3 * f.n; i += 3) {
          let v = [0, 1, 2].map(() => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random()));
          if (space.id === 'plane') v[2] = 0;
          if (space.normal) { const n = space.normal(f.x, i), o = v[0] * n[0] + v[1] * n[1] + v[2] * n[2]; v = v.map((t, k) => t - o * n[k]); }
          const m = Math.hypot(...v) || 1, s = p.burst * (0.15 + 0.85 * Math.random());
          f.v.set(v.map((t) => (t / m) * s), i);
        }
        self.pulls = [];
        self.blast = { c, age: 0 };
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
      if (self.blast && (self.blast.age += dt) > p.free) self.blast = null;
    },
  };
  return self;
}
