// 글자 정보가 없는 PDF(특허로 발급본, 스캔본) 읽기 — 쪽을 그림으로 그려 글자를 인식한다. 모두 이 기기 안에서 한다.
import { tidy } from './oa.js';
const at = (n) => new URL(`../vendor/tesseract/${n}`, import.meta.url).href;
let kit = null; // 인식 도구(약 6MB)는 처음 쓸 때 한 번 받아 둔다
const load = () => kit ||= (async () => {
  const m = await import('../vendor/tesseract/tesseract.esm.min.js'), make = m.createWorker || m.default.createWorker, late = new Promise((_, no) => setTimeout(() => no(new Error('글자 인식 도구를 불러오지 못했습니다')), 90000));
  const w = await Promise.race([make('kor', 1, { workerPath: at('worker.min.js'), corePath: at('tesseract-core-simd-lstm.wasm.js'), langPath: at('').replace(/\/$/, ''), workerBlobURL: false, cacheMethod: 'none' }), late]);
  await w.setParameters({ tessedit_pageseg_mode: '4', user_defined_dpi: '300', debug_file: '/dev/null' }); return w;
})().catch((e) => { kit = null; throw e; });
let idle = 0;

async function draw(page) {
  const v0 = page.getViewport({ scale: 1 }), v = page.getViewport({ scale: Math.min(300 / 72, 4200 / Math.max(v0.width, v0.height)) });
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(v.width), height: Math.round(v.height) }), g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); await page.render({ canvasContext: g, viewport: v }).promise;
  const im = g.getImageData(0, 0, c.width, c.height), p = im.data; // 색이 있는 도장·바탕 무늬와 옅은 회색은 지우고 검은 글자만 남긴다
  for (let i = 0; i < p.length; i += 4) { const m = Math.max(p[i], p[i + 1], p[i + 2]), k = m > 165 ? 255 : m; p[i] = p[i + 1] = p[i + 2] = k; }
  const W = c.width, H = c.height, LONG = Math.round(v.scale * 40), wipe = []; // 표의 테두리(40pt 넘게 곧게 이어진 선)를 지운다. 남겨 두면 표 안의 글자를 놓친다
  const runs = (n, m, at4) => { for (let a = 0; a < n; a++) for (let b = 0, s = -1; b <= m; b++) { if (b < m && p[at4(a, b)] < 140) { if (s < 0) s = b; } else if (s >= 0) { if (b - s > LONG) wipe.push([at4, a, s, b]); s = -1; } } };
  runs(H, W, (y, x) => (y * W + x) * 4); runs(W, H, (x, y) => (y * W + x) * 4);
  for (const [at4, a, s, e] of wipe) for (let b = s; b < e; b++) for (let k = -1; k < 2; k++) { const i = at4(Math.max(0, a + k), b); p[i] = p[i + 1] = p[i + 2] = 255; }
  g.putImageData(im, 0, 0); return c;
}
/** 필요한 쪽만 읽는다: 첫 쪽부터 심사관 서명이 나오는 쪽까지, 그리고 마지막 쪽(대표번호). */
export async function ocrPdf(doc, say = () => {}) {
  say('글자 인식을 준비하는 중입니다. 처음 한 번은 조금 걸립니다.'); const w = await load(); clearTimeout(idle);
  try {
    const n = Math.min(doc.numPages, 12), out = [], read = async (i) => { say(`글자를 인식하는 중입니다 (${i}/${n}쪽)`); const c = await draw(await doc.getPage(i)), r = await w.recognize(c); c.width = c.height = 0; const l = tidy(r.data.text.split('\n')); out.push(...l); return l; };
    for (let i = 1; i <= n; i++) { const l = await read(i); if (i === n) break; if (l.some((x) => /^<<\s*안\s*내/.test(x))) { await read(n); break; } }
    return out;
  } finally { idle = setTimeout(() => { kit?.then((x) => x.terminate()); kit = null; }, 120000); } // 2분 쓰지 않으면 메모리를 비운다
}
