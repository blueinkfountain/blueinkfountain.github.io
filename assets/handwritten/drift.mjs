// Handwritten 배경: 지금 올라와 있는 노트에서 무작위로 고른 쪽들의 글씨가 빈틈없이 줄지어 흐릿하게 지나갑니다.
// 목록은 이 페이지의 PDF 링크에서 읽으므로, 노트를 새로 올리면 저절로 바뀝니다.
import * as pdfjs from '../work-viewer/pdf.min.mjs';

const INK = [0, 125, 193]; // 글씨 색 (빨강, 초록, 파랑)
const OPACITY = 0.3;      // 진하기 (0~1)
const SECONDS = 14;       // 화면 너비만큼 움직이는 데 걸리는 시간. 작을수록 빠릅니다.
const HEIGHT = 0.9;       // 화면 높이에 대한 종이 크기
const GAP = 0.03;         // 앞 장과의 간격 (화면 높이에 대한 비율)
const TILT = 2;           // 기울기(도)
const POOL = 40;          // 한 번 방문에서 새로 받는 쪽수. 다 받으면 받은 쪽을 섞어 다시 씁니다.
const PAPER = 185;        // 이보다 밝은 점은 종이와 모눈(회색 192)으로 보고 지웁니다.

pdfjs.GlobalWorkerOptions.workerSrc = new URL('../work-viewer/pdf.worker.min.mjs', import.meta.url).href;

const layer = document.querySelector('.note-drift');
const still = window.matchMedia('(prefers-reduced-motion: reduce)');
const links = [...new Set([...document.querySelectorAll('.academic-tree-container a.file-link')].map((a) => a.href))];
const between = (a, b) => a + Math.random() * (b - a);
const wait = (s) => new Promise((done) => setTimeout(done, s * 1000));

// 섞은 카드처럼 모두 한 번씩 나온 뒤에야 다시 나옵니다.
function dealer(cards) {
  let deck = [];
  return () => {
    if (!deck.length) {
      deck = [...cards];
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]];
      }
    }
    return deck.pop();
  };
}

// 글씨만 남겨 INK 색으로 바꾸고, 글씨가 있는 범위를 돌려줍니다. 반 넘게 빈 쪽이면 null.
function keepInk(ctx, width, height) {
  const image = ctx.getImageData(0, 0, width, height);
  const { data } = image;
  const rows = new Uint32Array(height), columns = new Uint32Array(width);
  let dark = 0;
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      const light = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      if (light < 150) { dark++; rows[y]++; columns[x]++; }
      data[i] = INK[0]; data[i + 1] = INK[1]; data[i + 2] = INK[2];
      data[i + 3] = light < PAPER ? Math.min(255, ((PAPER - light) / PAPER) * 320) : 0;
    }
  }
  const pad = Math.round(height * 0.006);
  const top = Math.max(0, rows.findIndex(Boolean) - pad), left = Math.max(0, columns.findIndex(Boolean) - pad);
  const bottom = Math.min(height, rows.findLastIndex(Boolean) + pad), right = Math.min(width, columns.findLastIndex(Boolean) + pad);
  // 쪽을 가로로 30칸 나눠 글씨가 있는 칸을 셉니다. 몇 줄만 적힌 쪽은 행렬에 구멍을 내므로 건너뜁니다.
  const filled = new Set();
  rows.forEach((n, y) => { if (n) filled.add(Math.floor((y / height) * 30)); });
  if (dark < 0.0008 * width * height || filled.size < 15) return null;
  ctx.putImageData(image, 0, 0);
  return { left, top, width: right - left, height: bottom - top };
}

async function drawSheet(url) {
  // 큰 PDF도 고른 쪽에 필요한 부분만 받습니다.
  const task = pdfjs.getDocument({ url, disableAutoFetch: true, disableStream: true });
  try {
    const pdf = await task.promise;
    const page = await pdf.getPage(1 + Math.floor(Math.random() * pdf.numPages));
    // 타자로 친 문서(LaTeX 등)는 글자 정보가 들어 있습니다. 손글씨만 보여줍니다.
    const { items } = await page.getTextContent();
    if (items.reduce((n, item) => n + item.str.length, 0) > 200) return null;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const viewport = page.getViewport({ scale: (layer.clientHeight * HEIGHT * ratio) / page.getViewport({ scale: 1 }).height });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    await page.render({ canvasContext: ctx, viewport }).promise;
    const ink = keepInk(ctx, canvas.width, canvas.height);
    if (!ink) return null;
    const cut = document.createElement('canvas');
    cut.width = ink.width;
    cut.height = ink.height;
    cut.getContext('2d').drawImage(canvas, -ink.left, -ink.top);
    const blob = await new Promise((done) => cut.toBlob(done));
    return { src: URL.createObjectURL(blob), width: ink.width / ratio, height: ink.height / ratio };
  } finally {
    task.destroy();
  }
}

// 모든 장은 하나의 긴 띠 위에 놓이고, 띠 전체가 일정한 속도로 왼쪽으로 흐릅니다.
const speed = still.matches ? 0 : layer.clientWidth / SECONDS; // px/s
const seconds = () => document.timeline.currentTime / 1000;
let tail = null; // 띠에서 마지막 장이 끝나는 자리

async function place(sheet) {
  const img = new Image();
  img.alt = '';
  img.src = sheet.src;
  await img.decode();
  const width = layer.clientWidth, height = layer.clientHeight;
  img.style.width = `${sheet.width}px`;
  img.style.height = `${sheet.height}px`;
  // 앞 장 바로 뒤에 붙입니다. 받는 것이 늦어 자리가 이미 지나갔으면 화면 왼쪽 끝부터 다시 잇습니다.
  const passed = speed * seconds();
  const start = Math.max(tail ?? passed, passed);
  tail = start + sheet.width + height * GAP;
  const y = between(0.02 * height, Math.max(0.02 * height, 0.98 * height - sheet.height));
  const turn = `rotate(${between(-TILT, TILT)}deg)`;
  layer.append(img);
  img.animate({ opacity: [0, OPACITY] }, { duration: 900, fill: 'both' });
  if (!speed) { // "동작 줄이기" 설정에서는 멈춘 채로 둡니다.
    img.style.transform = `translate(${start}px, ${y}px) ${turn}`;
    return;
  }
  const margin = 0.05 * height; // 기울어진 모서리까지 화면 밖에 두기 위한 여유
  const move = img.animate(
    { transform: [`translate(${width + margin}px, ${y}px) ${turn}`, `translate(${-sheet.width - margin}px, ${y}px) ${turn}`] },
    { duration: ((width + sheet.width + 2 * margin) / speed) * 1000, fill: 'both' },
  );
  move.startTime = ((start - width - margin) / speed) * 1000;
  move.finished.then(() => img.remove(), () => {});
}

function visible() {
  if (!document.hidden) return Promise.resolve();
  return new Promise((done) => {
    const check = () => { if (!document.hidden) { document.removeEventListener('visibilitychange', check); done(); } };
    document.addEventListener('visibilitychange', check);
  });
}

const nextLink = dealer(links);
const pool = [];
const nextOld = dealer(pool);
let failures = 0, tried = 0;

// 화면 오른쪽 밖으로 한 화면만큼 미리 이어 둡니다.
async function run() {
  while (failures < 8) {
    await visible(); // 다른 탭을 보는 동안에는 새로 받지 않습니다.
    if (tail !== null && tail - speed * seconds() > layer.clientWidth * (speed ? 2 : 1)) {
      if (!speed) return;
      await wait(0.5);
      continue;
    }
    try {
      const fresh = pool.length < POOL && tried < 3 * POOL;
      if (!fresh && !pool.length) return;
      if (fresh) tried++;
      const sheet = fresh ? await drawSheet(nextLink()) : nextOld();
      if (!sheet) continue;
      if (fresh) pool.push(sheet);
      await place(sheet);
      failures = 0;
    } catch (error) {
      console.warn('Handwritten background:', error);
      failures++;
      await wait(1);
    }
  }
}

if (layer && links.length && !navigator.connection?.saveData) for (let i = 0; i < 3; i++) run();
