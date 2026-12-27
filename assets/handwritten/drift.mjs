// Handwritten 배경: 지금 올라와 있는 노트에서 무작위로 고른 한 쪽의 글씨가 흐릿하게 스쳐 지나갑니다.
// 목록은 이 페이지의 PDF 링크에서 읽으므로, 노트를 새로 올리면 저절로 바뀝니다.
import * as pdfjs from '../work-viewer/pdf.min.mjs';

const INK = [0, 125, 193]; // 글씨 색 (빨강, 초록, 파랑)
const OPACITY = 0.3;      // 진하기 (0~1)
const SECONDS = [16, 22]; // 한 장이 화면을 가로지르는 시간
const PAUSE = 0.8;        // 다음 장이 나오기까지의 사이(초)
const HEIGHT = 0.82;      // 화면 높이에 대한 종이 크기
const TILT = 7;           // 기울기(도)

pdfjs.GlobalWorkerOptions.workerSrc = new URL('../work-viewer/pdf.worker.min.mjs', import.meta.url).href;

const layer = document.querySelector('.note-drift');
const still = window.matchMedia('(prefers-reduced-motion: reduce)');
const links = [...new Set([...document.querySelectorAll('.academic-tree-container a.file-link')].map((a) => a.href))];
const between = (a, b) => a + Math.random() * (b - a);
const wait = (s) => new Promise((done) => setTimeout(done, s * 1000));
let deck = [];

// 모든 노트를 한 번씩 돌고 나서야 같은 노트가 다시 나옵니다.
function nextLink() {
  if (!deck.length) {
    deck = [...links];
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
  }
  return deck.pop();
}

const PAPER = 185;        // 이보다 밝은 점은 종이와 모눈(회색 192)으로 보고 지웁니다.

// 글씨만 남겨 INK 색으로 바꿉니다. 글씨가 거의 없는 쪽이면 false.
function keepInk(ctx, width, height) {
  const image = ctx.getImageData(0, 0, width, height);
  const { data } = image;
  let dark = 0;
  for (let i = 0; i < data.length; i += 4) {
    const light = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    if (light < 150) dark++;
    data[i] = INK[0]; data[i + 1] = INK[1]; data[i + 2] = INK[2];
    data[i + 3] = light < PAPER ? Math.min(255, ((PAPER - light) / PAPER) * 320) : 0;
  }
  ctx.putImageData(image, 0, 0);
  return dark >= 0.0008 * width * height;
}

async function drawPage(url) {
  // 큰 PDF도 고른 쪽에 필요한 부분만 받습니다.
  const task = pdfjs.getDocument({ url, disableAutoFetch: true, disableStream: true });
  try {
    const pdf = await task.promise;
    const page = await pdf.getPage(1 + Math.floor(Math.random() * pdf.numPages));
    const base = page.getViewport({ scale: 1 });
    const box = layer.getBoundingClientRect();
    const size = Math.min((box.height * HEIGHT) / base.height, (box.width * 0.9) / base.width);
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const viewport = page.getViewport({ scale: size * ratio });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    canvas.style.width = `${canvas.width / ratio}px`;
    canvas.style.height = `${canvas.height / ratio}px`;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    await page.render({ canvasContext: ctx, viewport }).promise;
    return keepInk(ctx, canvas.width, canvas.height) ? canvas : null;
  } finally {
    task.destroy();
  }
}

// 화면 밖 한쪽에서 들어와 반대쪽 밖으로 나갑니다.
async function pass(canvas) {
  const { width, height } = layer.getBoundingClientRect();
  const w = parseFloat(canvas.style.width), h = parseFloat(canvas.style.height);
  const margin = h * 0.15; // 기울어진 모서리까지 화면 밖에 두기 위한 여유
  const side = Math.random() < 0.5 ? 1 : -1;
  const xs = side > 0 ? [-w - margin, width + margin] : [width + margin, -w - margin];
  const y = () => between(-0.15 * h, height - 0.85 * h);
  const tilt = between(-TILT, TILT);
  const at = (x, top, turn) => `translate(${x}px, ${top}px) rotate(${turn}deg)`;
  layer.replaceChildren(canvas);
  canvas.style.opacity = OPACITY;
  await canvas.animate(
    { transform: [at(xs[0], y(), tilt), at(xs[1], y(), tilt + between(-3, 3))] },
    { duration: between(...SECONDS) * 1000, easing: 'linear' },
  ).finished;
  canvas.remove();
}

function visible() {
  if (!document.hidden) return Promise.resolve();
  return new Promise((done) => {
    const check = () => { if (!document.hidden) { document.removeEventListener('visibilitychange', check); done(); } };
    document.addEventListener('visibilitychange', check);
  });
}

async function run() {
  let failures = 0;
  while (failures < 5) {
    await visible(); // 다른 탭을 보는 동안에는 새로 받지 않습니다.
    try {
      const canvas = await drawPage(nextLink());
      if (!canvas) { await wait(PAUSE); continue; } // 빈 쪽이면 다른 노트로
      if (still.matches) { // "동작 줄이기" 설정에서는 한 장을 멈춘 채로 둡니다.
        const box = layer.getBoundingClientRect();
        canvas.style.opacity = OPACITY;
        canvas.style.transform = `translate(${(box.width - parseFloat(canvas.style.width)) / 2}px, ${(box.height - parseFloat(canvas.style.height)) / 2}px)`;
        layer.replaceChildren(canvas);
        return;
      }
      await pass(canvas);
      failures = 0;
    } catch (error) {
      console.warn('Handwritten background:', error);
      failures++;
    }
    await wait(PAUSE);
  }
}

if (layer && links.length && !navigator.connection?.saveData) run();
