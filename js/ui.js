import { esc } from './rules.js';
export { esc };
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const ls = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* 저장 불가 */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* 저장 불가 */ } },
  json(k, d = null) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
};
// 화면 취향(기기마다 따로)
export const pref = Object.assign({ view: 'month', raw: false, first: 0, theme: '', doneMode: 'dim', types: [], right: '', remind: false, stale: 30, period: 'month' }, ls.json('wc:pref', {}));
export const savePref = (p) => { Object.assign(pref, p); ls.set('wc:pref', JSON.stringify(pref)); };

let tt = 0;
export function toast(msg, action, fn, ms = 6000) {
  const t = $('#toast'); clearTimeout(tt);
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action)}</button>` : ''}`;
  if (action) $('button', t).onclick = () => { hide(); fn(); };
  try { t.hidePopover(); } catch { /* 닫혀 있음 */ }
  t.hidden = false; try { t.showPopover(); } catch { /* 미지원: 그냥 보인다 */ }
  const hide = () => { try { t.hidePopover(); } catch { /* 무시 */ } t.hidden = true; };
  tt = setTimeout(hide, ms);
}
/** 대화상자 하나를 만들어 띄운다. 닫히면 문서에서 지운다. */
export function dialog(html, cls = '') {
  const d = document.createElement('dialog'); d.className = cls; d.innerHTML = html;
  document.body.append(d);
  d.addEventListener('close', () => d.remove());
  d.addEventListener('mousedown', (e) => { if (e.target === d) d.dataset.out = 1; });
  d.addEventListener('click', (e) => { if ((e.target === d && d.dataset.out) || e.target.closest('[data-close]')) tryClose(d); delete d.dataset.out; });
  d.addEventListener('cancel', (e) => { e.preventDefault(); tryClose(d); });
  d.showModal(); return d;
}
// 적던 내용이 있으면 한 번 더 눌러야 닫힌다.
export function tryClose(d) {
  if (d.dataset.dirty && !d.dataset.warned) { d.dataset.warned = 1; toast('저장하지 않은 내용이 있습니다. 한 번 더 누르면 닫습니다.'); setTimeout(() => delete d.dataset.warned, 4000); return; }
  d.close();
}
export const icon = (n) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[n]}"/></svg>`;
const ICONS = {
  left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7', plus: 'M12 5v14M5 12h14', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5',
  gear: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 4.5v5M8 14.5v5', x: 'M6 6l12 12M18 6L6 18', check: 'M5 13l4.5 4.5L19 7.5', filter: 'M4 6h16M7 12h10M10 18h4',
  fwd: 'M4 6v12l8-6zM13 6v12l8-6z', copy: 'M9 9h10v11H9zM5 15V4h10', out: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6', trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13', edit: 'M4 20h4L19 9l-4-4L4 16z',
  doc: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
  cal: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5', dash: 'M4 20V10M10 20V4M16 20v-8M21 20H3', sync: 'M5 12a7 7 0 0 1 12-5l2 2M19 4v5h-5M19 12a7 7 0 0 1-12 5l-2-2M5 20v-5h5',
};
