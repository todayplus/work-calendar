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

let tt = 0, last = null; // last: 꺼낸 창에 떠 있는 알림(창이 닫히면 앱으로 옮긴다)
export function toast(msg, action, fn, ms = 6000) {
  const t = (hostOn() && (host.document.hasFocus() || !document.hasFocus()) && $('#toast', host.document)) || $('#toast'); clearTimeout(tt); last = t.ownerDocument === document ? null : [msg, action, fn, ms]; // 꺼낸 창을 보고 있으면 그 창에 띄운다
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action)}</button>` : ''}`;
  if (action) $('button', t).onclick = () => { hide(); fn(); };
  try { t.hidePopover(); } catch { /* 닫혀 있음 */ }
  t.hidden = false; try { t.showPopover(); } catch { /* 미지원: 그냥 보인다 */ }
  const hide = () => { last = null; try { t.hidePopover(); } catch { /* 무시 */ } t.hidden = true; };
  tt = setTimeout(hide, ms);
}
/** 대화상자 하나를 만들어 띄운다. 닫히면 문서에서 지운다. pop: 앱 밖의 창으로 꺼낼 수 있는 대화상자 */
export function dialog(html, cls = '', pop = false) {
  const d = document.createElement('dialog'); d.className = cls; d.innerHTML = html;
  const out = pop && (hostOn() || (pref.popOut && canPop() && openHost()));
  (out ? host.document : document).body.append(d);
  d.addEventListener('close', () => { d.remove(); shutHost(); });
  d.addEventListener('mousedown', (e) => { if (e.target === d) d.dataset.out = 1; });
  d.addEventListener('click', (e) => { if ((e.target === d && d.dataset.out) || e.target.closest('[data-close]')) tryClose(d); delete d.dataset.out; });
  d.addEventListener('cancel', (e) => { e.preventDefault(); tryClose(d); });
  if (pop) popButtons(d); if (out) { d.setAttribute('open', ''); $('input:not([type=checkbox]),textarea,.dropzone', d)?.focus(); } else d.showModal(); return d;
}
// ---------- 앱 밖의 창 ----------
// 대화상자를 통째로 새 창에 옮긴다(적던 내용과 동작이 그대로 따라간다). 앱 화면은 뒤에서 계속 쓸 수 있다.
let host = null, hold = false, onFiles = null;
export const hostOn = () => !!host && !host.closed, canPop = () => matchMedia('(hover:hover) and (pointer:fine)').matches && innerWidth > 760;
export const popFiles = (f) => { onFiles = f; }; // 꺼낸 창에 파일을 놓았을 때
export const keepHost = (v) => { hold = v; if (!v) shutHost(); }; // 여러 통지서를 잇달아 처리하는 동안 창을 열어 둔다
const inside = () => (hostOn() && $('dialog', host.document)) || null, kill = () => { savePos(); const w = host; host = null; w?.close(); if (last) toast(...last); }, shutHost = () => { if (hostOn() && !hold && !inside()) kill(); };
export const popped = (focus) => { const d = inside(); if (d && focus) host.focus(); return d; }; // 지금 꺼내 둔 대화상자
const savePos = () => { if (hostOn() && host.innerWidth > 200) savePref({ popPos: { x: host.screenX, y: host.screenY, w: host.innerWidth, h: host.innerHeight } }); };
function openHost() {
  const p = pref.popPos || { x: screenX + Math.max(0, outerWidth - 700), y: screenY + 80, w: 660, h: Math.min(860, screen.availHeight - 120) };
  const w = window.open('', '_blank', `popup,width=${p.w},height=${p.h},left=${p.x},top=${p.y}`); if (!w) return false;
  host = w; const h = w.document; h.open(); h.write('<!doctype html><html lang="ko"><head><meta charset="utf-8"></head><body class="pop"></body></html>'); h.close(); h.title = '통지서 등록 - 업무캘린더'; if (document.documentElement.dataset.theme) h.documentElement.dataset.theme = document.documentElement.dataset.theme;
  h.head.append(Object.assign(h.createElement('style'), { textContent: [...document.styleSheets].flatMap((s) => [...s.cssRules]).map((r) => r.cssText).join('\n') })); // 새로 내려받지 않고 지금 쓰는 모양을 그대로 옮긴다
  const ic = $('link[rel=icon]'); if (ic) h.head.append(Object.assign(h.createElement('link'), { rel: 'icon', href: ic.href }));
  const t = $('#toast').cloneNode(true); t.hidden = true; h.body.append(t);
  h.addEventListener('keydown', (e) => { if (e.key === 'Escape') { const d = inside(); if (d) tryClose(d); } });
  h.addEventListener('dragover', (e) => e.preventDefault()); h.addEventListener('drop', (e) => { e.preventDefault(); if (e.dataTransfer?.files.length) onFiles?.([...e.dataTransfer.files], inside()); }); // 놓은 PDF가 이 창에서 그냥 열리지 않게
  w.addEventListener('beforeunload', (e) => { savePos(); if (inside()?.dataset.dirty) e.preventDefault(); });
  w.addEventListener('pagehide', () => { const d = $('dialog', h); if (host === w) { host = null; if (last) toast(...last); } if (d) { document.body.append(d); d.close(); } }); // 창의 X로 닫으면 대화상자도 닫는다
  w.addEventListener('blur', savePos); return true;
}
addEventListener('pagehide', () => { if (hostOn()) host.close(); });
addEventListener('beforeunload', (e) => { if (inside()?.dataset.dirty) e.preventDefault(); });
function popButtons(d) {
  const x = $('header [data-close]', d), out = hostOn(), mk = (n, t, f) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'iconbtn popbtn'; b.title = t; b.setAttribute('aria-label', t); b.innerHTML = icon(n); b.onclick = f; x.before(b); };
  $$('.popbtn', d).forEach((b) => b.remove());
  if (out) { if (host.screen.isExtended) mk('mon', '다른 모니터로 옮기기', () => nextScreen(host)); mk('dock', '앱 안으로 넣기', () => { savePref({ popOut: false }); d.removeAttribute('open'); document.body.append(d); kill(); d.showModal(); popButtons(d); }); }
  else if (canPop()) mk('pop', '다른 창으로 꺼내기(다른 모니터로 옮길 수 있습니다)', () => { if (!openHost()) return toast('브라우저가 새 창을 막았습니다. 주소창의 팝업 차단을 이 사이트만 허용해 주세요.', '', null, 9000); savePref({ popOut: true }); d.removeAttribute('open'); host.document.body.append(d); d.setAttribute('open', ''); popButtons(d); });
}
/** 옆 모니터의 가운데로. 처음 한 번 브라우저가 '창 관리' 권한을 묻는다. 허용하면 다음부터 그 자리에서 바로 열린다. */
async function nextScreen(w) {
  try { const s = await w.getScreenDetails(), i = s.screens.indexOf(s.currentScreen), n = s.screens[(i + 1) % s.screens.length]; w.moveTo(n.availLeft + Math.max(0, (n.availWidth - w.outerWidth) / 2), n.availTop + Math.max(0, (n.availHeight - w.outerHeight) / 2)); setTimeout(savePos, 300); }
  catch { toast('창 관리 권한이 없어 자동으로 옮기지 못했습니다. 창의 제목 줄을 끌어 옮겨 주세요.', '', null, 8000); }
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
  pop: 'M4 8v12h12v-5M10 4h10v9h-10z', dock: 'M4 5h16v14H4zM12 9v6M9 12.5l3 3 3-3', mon: 'M3 5h12v9H3zM9 14v4M6 18h6M17 8h4v9h-4',
  doc: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
  cal: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5', dash: 'M4 20V10M10 20V4M16 20v-8M21 20H3', sync: 'M5 12a7 7 0 0 1 12-5l2 2M19 4v5h-5M19 12a7 7 0 0 1-12 5l-2-2M5 20v-5h5',
};
