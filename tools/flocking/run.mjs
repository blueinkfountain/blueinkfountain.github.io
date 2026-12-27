// 화면 없이 여러 조건을 한꺼번에 돌려 표(CSV)로 냅니다.
//   node tools/flocking/run.mjs torus outer length 0.4,0.8,1.2,1.6,2,2.4,3
//   node tools/flocking/run.mjs sphere great length 1,2,3 K=2 n=60 time=60 repeat=5
// 순서: 공간, 처음 상태, 바꿀 값의 이름, 값들. 나머지는 이름=값으로 고정합니다.
import { energy, step } from '../../assets/flocking/model.mjs';
import * as spaces from '../../assets/flocking/spaces.mjs';
import { STARTS, start } from '../../assets/flocking/starts.mjs';

const [id = 'torus', kind = 'outer', name = 'length', values = '1.2', ...rest] = process.argv.slice(2);
if (!STARTS[id]?.some(([k]) => k === kind)) {
  console.error(`쓸 수 있는 조합: ${Object.entries(STARTS).map(([k, s]) => `${k} (${s.map(([q]) => q).join(', ')})`).join(', ')}`);
  process.exit(1);
}
const fixed = { n: 100, s: 0.3, length: 1.2, offset: 0.05, noise: 0.2, K: 1, rho: 1, beta: 0.25, dt: 1 / 60, time: 60, repeat: 5 };
for (const r of rest) { const [k, v] = r.split('='); if (!(k in fixed)) { console.error(`모르는 이름: ${k}`); process.exit(1); } fixed[k] = +v; }
const table = ['torus', 'eight'].includes(id) ? (await import(`../../assets/flocking/${id}-table.mjs`)).default : undefined;
const space = table ? spaces[id](table) : spaces[id]();
const random = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

console.log(`# ${id} ${kind}, ${Object.entries(fixed).filter(([k]) => k !== name).map(([k, v]) => `${k}=${+(+v).toFixed(4)}`).join(' ')}`);
console.log(`${name},속력비 평균,최소,최대,정렬 평균`);
for (const value of values.split(',').map(Number)) {
  const p = { ...fixed, [name]: value }, ratio = [], align = [];
  for (let q = 0; q < p.repeat; q++) {
    const f = start(space, kind, p, random(q + 1)), e = energy(f);
    for (let i = 0; i < Math.round(p.time / p.dt); i++) step(f, p.dt, space, p);
    ratio.push(Math.sqrt(energy(f) / e)); align.push(f.align);
  }
  const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  console.log([value, mean(ratio), Math.min(...ratio), Math.max(...ratio), mean(align)].map((v) => +v.toFixed(4)).join(','));
}
