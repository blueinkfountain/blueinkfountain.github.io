// LaTeX 문서 뷰어: PDF의 각 쪽을 화면 폭에 맞춰 직접 그립니다.
import * as pdfjs from './pdf.min.mjs';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('./pdf.worker.min.mjs', import.meta.url).href;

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

  // PDF 안의 링크(목차, 정리 번호, 외부 주소)를 페이지 위에 겹쳐 놓습니다.
  async function goTo(dest) {
    const target = typeof dest === 'string' ? await pdf.getDestination(dest) : dest;
    if (!Array.isArray(target)) return;
    const index = typeof target[0] === 'number' ? target[0] : await pdf.getPageIndex(target[0]);
    const { page, el, width } = sheets[index];
    const top = { XYZ: target[3], FitH: target[2], FitBH: target[2], FitR: target[5] }[target[1]?.name];
    const y = typeof top === 'number' ? page.getViewport({ scale: 1 }).convertToViewportPoint(0, top)[1] : 0;
    history.pushState(null, '', `#page-${index + 1}`);
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY + y * (el.clientWidth / width) - 24 });
  }

  async function links(sheet) {
    const layer = document.createElement('div');
    layer.className = 'work-links';
    const view = sheet.page.getViewport({ scale: 1 });
    const { width, height } = view;
    for (const note of await sheet.page.getAnnotations()) {
      if (note.subtype !== 'Link' || !(note.dest || note.url)) continue;
      const [ax, ay] = view.convertToViewportPoint(note.rect[0], note.rect[1]);
      const [bx, by] = view.convertToViewportPoint(note.rect[2], note.rect[3]);
      const [x1, x2, y1, y2] = [Math.min(ax, bx), Math.max(ax, bx), Math.min(ay, by), Math.max(ay, by)];
      const a = document.createElement('a');
      Object.assign(a.style, {
        left: `${(x1 / width) * 100}%`, top: `${(y1 / height) * 100}%`,
        width: `${((x2 - x1) / width) * 100}%`, height: `${((y2 - y1) / height) * 100}%`,
      });
      if (note.url) Object.assign(a, { href: note.url, target: '_blank', rel: 'noopener' });
      else {
        a.href = `#${sheet.el.id}`;
        a.addEventListener('click', (event) => { event.preventDefault(); goTo(note.dest).catch(console.error); });
      }
      a.setAttribute('aria-label', note.overlaidText || note.url || 'Go to section');
      layer.append(a);
    }
    return layer;
  }

  async function draw(sheet) {
    const cssWidth = sheet.el.clientWidth;
    if (!cssWidth || Math.abs(sheet.drawn - cssWidth) < 1) return;
    sheet.drawn = cssWidth;
    sheet.task?.cancel();
    const viewport = sheet.page.getViewport({ scale: cssWidth / sheet.width });
    // 휴대폰에서 손가락으로 확대해도 선명하도록 작은 화면은 더 촘촘하게 그립니다.
    const ratio = cssWidth < 600 ? 4 : Math.min(Math.max(window.devicePixelRatio || 1, 2), 3);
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
    sheet.links ??= await links(sheet).catch(() => document.createElement('div'));
    if (sheet.task !== task) return;
    sheet.el.replaceChildren(canvas, text, sheet.links);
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

  // 쪽 번호가 붙은 주소(#page-3)로 바로 들어온 경우
  if (/^#page-\d+$/.test(location.hash)) document.querySelector(location.hash)?.scrollIntoView();
}

document.querySelectorAll('.work-viewer[data-pdf]').forEach(open);
