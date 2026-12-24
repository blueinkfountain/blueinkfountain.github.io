// LaTeX 문서 뷰어: PDF의 각 쪽을 화면 폭에 맞춰 직접 그립니다.
import * as pdfjs from './pdf.min.mjs';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('./pdf.worker.min.mjs', import.meta.url).href;

const ZOOMS = [1, 1.25, 1.5, 2, 2.5, 3];

async function open(viewer) {
  const holder = viewer.querySelector('.work-pages');
  let pdf;
  try {
    pdf = await pdfjs.getDocument({ url: viewer.dataset.pdf }).promise;
  } catch (error) {
    console.error(error);
    holder.innerHTML = '<p class="work-status">The document could not be displayed here. Use “Open PDF” above.</p>';
    return;
  }

  const sheets = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const { width, height } = page.getViewport({ scale: 1 });
    const el = document.createElement('div');
    el.className = 'work-page';
    el.id = `page-${n}`;
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', `Page ${n} of ${pdf.numPages}`);
    el.style.aspectRatio = `${width} / ${height}`;
    sheets.push({ page, el, width, drawn: 0, task: null, near: false });
  }
  holder.replaceChildren(...sheets.map((s) => s.el));

  async function draw(sheet) {
    const cssWidth = sheet.el.clientWidth;
    if (!cssWidth || Math.abs(sheet.drawn - cssWidth) < 1) return;
    sheet.drawn = cssWidth;
    sheet.task?.cancel();
    const viewport = sheet.page.getViewport({ scale: cssWidth / sheet.width });
    const ratio = Math.min(Math.max(window.devicePixelRatio || 1, 2), 3);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width * ratio);
    canvas.height = Math.round(viewport.height * ratio);
    const task = sheet.page.render({ canvas, viewport, transform: [ratio, 0, 0, ratio, 0, 0] });
    sheet.task = task;
    try {
      await task.promise;
    } catch (error) {
      if (error?.name !== 'RenderingCancelledException') { sheet.drawn = 0; console.error(error); }
      return;
    }
    const text = document.createElement('div');
    text.className = 'textLayer';
    text.style.setProperty('--total-scale-factor', viewport.scale);
    text.style.setProperty('--scale-round-x', '1px');
    text.style.setProperty('--scale-round-y', '1px');
    sheet.el.replaceChildren(canvas, text);
    await new pdfjs.TextLayer({ textContentSource: sheet.page.streamTextContent(), container: text, viewport }).render();
  }

  const byElement = new Map(sheets.map((s) => [s.el, s]));
  const seen = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const sheet = byElement.get(entry.target);
      sheet.near = entry.isIntersecting;
      if (sheet.near) draw(sheet);
    }
  }, { rootMargin: '900px 0px' });
  sheets.forEach((s) => seen.observe(s.el));

  let timer;
  const redraw = () => { clearTimeout(timer); timer = setTimeout(() => sheets.filter((s) => s.near).forEach(draw), 120); };
  new ResizeObserver(redraw).observe(holder);

  const controls = viewer.querySelector('.work-zoom');
  let level = 0;
  controls.hidden = false;
  controls.addEventListener('click', (event) => {
    const action = event.target.dataset?.zoom;
    if (!action) return;
    level = action === 'fit' ? 0 : Math.max(0, Math.min(ZOOMS.length - 1, level + (action === 'in' ? 1 : -1)));
    holder.style.setProperty('--zoom', ZOOMS[level]);
    redraw();
  });

  // 목차 링크(#page-3)로 바로 들어온 경우
  if (/^#page-\d+$/.test(location.hash)) document.querySelector(location.hash)?.scrollIntoView();
}

document.querySelectorAll('.work-viewer[data-pdf]').forEach(open);
