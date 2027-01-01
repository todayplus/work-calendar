// 주간 보기(PC): 위는 종일 일정, 아래는 30분 간격 시간표. 캘린더 탭과 네이버 탭이 함께 쓴다.
import { today, nowTime, add, diff, ko } from './dates.js';
import { $, $$, esc, pref, savePref } from './ui.js';

const ROW = 26, DAY = 1440, p2 = (n) => String(n).padStart(2, '0'); // ROW: 30분 한 칸의 높이(px)
const min = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5), hm = (m) => `${p2(Math.floor(m / 60))}:${p2(m % 60)}`, px = (m) => (m / 30) * ROW;
const length = (v) => diff(v.s, v.e) * DAY + min(v.t1 || v.t0) - min(v.t0);
/** 시간표에 놓을 일정인지. 하루가 넘게 이어지면 위쪽(종일)에 둔다. */
export const timed = (v) => !!v.t0 && length(v) < DAY;
/** 그날 차지하는 구간(분). 자정을 넘기면 날마다 나눠 그린다. */
function part(v, d) { const a = d === v.s ? min(v.t0) : 0, b = d === v.e ? min(v.t1 || v.t0) : DAY; return d !== v.s && b <= 0 ? null : { v, a, b: Math.min(DAY, Math.max(b, a + 30)) }; }
/** 겹치는 일정끼리만 나란히 놓는다 */
function lanes(list) {
  list.sort((x, y) => x.a - y.a || y.b - x.b); let group = [], end = -1; const close = () => { const n = Math.max(0, ...group.map((x) => x.i + 1)); group.forEach((x) => { x.n = n; }); group = []; };
  for (const x of list) { if (x.a >= end) { close(); end = -1; } const used = new Set(group.filter((y) => y.b > x.a).map((y) => y.i)); x.i = 0; while (used.has(x.i)) x.i++; group.push(x); end = Math.max(end, x.b); }
  close(); return list;
}

/** o: {from, list(d), chip(v,d), slot(v) → {cls, style, html, drag}, head(d), cls(d), jump} jump: 첫 일정이 보이게 시간표를 맞춘다 */
export function drawWeek(root, o) {
  const old = $('.wk', root), keep = old && { top: $('.wktop', old).scrollTop, grid: $('.wkgrid', old).scrollTop }, days = Array.from({ length: 7 }, (_, i) => add(o.from, i)), T = today(), now = min(nowTime());
  const cols = days.map((d) => lanes(o.list(d).filter(timed).map((v) => part(v, d)).filter(Boolean)));
  const hours = Array.from({ length: 48 }, (_, i) => hm(i * 30));
  root.innerHTML = `<div class="wk${pref[o.key] ? ' set' : ''}" style="--row:${ROW}px;--top:${pref[o.key] || 50}%"><div class="wktop"><div class="week"><div class="gut">종일</div>${days.map((d) => `<section class="cell col ${o.cls(d)}" data-d="${d}"><div class="num">${o.head(d)}</div>${o.list(d).filter((v) => !timed(v)).map((v) => o.chip(v, d)).join('')}</section>`).join('')}</div></div>
    <div class="wksplit" role="separator" aria-orientation="horizontal" aria-label="종일 일정과 시간표의 높이 조절" tabindex="0" title="끌어서 높이 조절, 두 번 누르면 자동"></div>
    <div class="wkgrid"><div class="wkt"><div class="gut">${hours.map((t, i) => `<span class="${i % 2 ? 'half' : ''}">${i ? t : ''}</span>`).join('')}</div>${days.map((d, i) => `<div class="tcol ${o.cls(d)}" data-d="${d}">${hours.map((t) => `<button type="button" class="hs" tabindex="-1" data-hour="${t}" data-on="${d}" aria-label="${ko(d)} ${t}에 추가"></button>`).join('')}${cols[i].map((x) => { const s = o.slot(x.v), h = px(x.b - x.a) - 2; return `<div class="slot ws${s.cls}${h < 40 ? ' one' : ''}" data-k="${esc(x.v.k)}" data-a="${x.a}"${s.drag ? ' draggable="true"' : ''} title="${esc(`${x.v.t0}~${x.v.t1} ${x.v.title}`)}" style="${s.style || ''}top:${px(x.a)}px;height:${h}px;left:${(x.i / x.n) * 100}%;width:calc(${100 / x.n}% - 3px)">${s.html}</div>`; }).join('')}${d === T ? `<div class="now" style="top:${px(now)}px"></div>` : ''}</div>`).join('')}</div></div></div>`;
  const g = $('.wkgrid', root), first = Math.min(...cols.flatMap((c, i) => c.filter((x) => x.v.s === days[i]).map((x) => x.a)), 9 * 60);
  if (keep && !o.jump) { $('.wktop', root).scrollTop = keep.top; g.scrollTop = keep.grid; } else g.scrollTop = Math.max(0, px(first) - ROW / 2);
}

/** 가운데 선을 끌어 위쪽 높이를 정한다(탭마다 기억). 정하지 않으면 종일 일정이 있는 만큼, 많아도 절반까지만 쓴다. */
export function bindSplit(root, key) {
  const set = (p) => { const v = p && Math.round(Math.min(85, Math.max(12, p))), w = $('.wk', root); pref[key] = v; w.classList.toggle('set', !!v); w.style.setProperty('--top', (v || 50) + '%'); };
  const share = () => ($('.wktop', root).offsetHeight / $('.wk', root).offsetHeight) * 100;
  root.addEventListener('pointerdown', (e) => {
    const s = e.target.closest('.wksplit'); if (!s) return; e.preventDefault(); s.setPointerCapture(e.pointerId); s.classList.add('on');
    const move = (m) => { const r = s.parentElement.getBoundingClientRect(); set(((m.clientY - r.top) / r.height) * 100); }, up = () => { s.removeEventListener('pointermove', move); s.classList.remove('on'); savePref({}); };
    s.addEventListener('pointermove', move); s.addEventListener('pointerup', up, { once: true }); s.addEventListener('pointercancel', up, { once: true });
  });
  root.addEventListener('dblclick', (e) => { if (e.target.closest('.wksplit')) { set(0); savePref({}); } });
  root.addEventListener('keydown', (e) => { if (e.target.classList.contains('wksplit') && /^Arrow(Up|Down)$/.test(e.key)) { e.preventDefault(); e.stopPropagation(); set(share() + (e.key === 'ArrowUp' ? -5 : 5)); savePref({}); } });
}

// ---------- 끌어 옮기기 ----------
/** 시작·끝을 그대로 저장할 수 있는 꼴로(24:00은 다음 날 00:00) */
export const span = (v) => (v.t1 === '24:00' ? { s: v.s, e: add(v.e, 1), t0: v.t0, t1: '00:00' } : { s: v.s, e: v.e, t0: v.t0, t1: v.t1 });
const fromMin = (d, a, len) => { const at = (m) => [add(d, Math.floor(m / DAY)), hm(((m % DAY) + DAY) % DAY)], [s, t0] = at(a), [e, t1] = at(a + len); return { s, e, t0, t1 }; };
/** 끌기 시작: 시간표의 일정이면 잡은 자리를 기억한다 */
export function grab(e, el) { const ws = el.classList.contains('ws'); return { k: el.dataset.k, from: el.closest('[data-d]').dataset.d, ws, a: ws ? +el.dataset.a : 0, off: ws ? ((e.clientY - el.getBoundingClientRect().top) / ROW) * 30 : 0 }; }
function spot(e, drag) { const c = e.target.closest?.('.tcol'); if (!c) return null; const y = ((e.clientY - c.getBoundingClientRect().top) / ROW) * 30 - drag.off; return { c, d: c.dataset.d, m: Math.max(-DAY, Math.min(DAY - 30, Math.round(y / 30) * 30)) }; }
/** 시간표 위를 지날 때 놓일 자리를 보여 준다 */
export function hover(e, v, drag) {
  const p = spot(e, drag); $$('.ghost').forEach((x) => x.remove()); if (!p || (v.work && !v.t0)) return p; const g = document.createElement('div'), a = Math.max(0, p.m); g.className = 'ghost';
  g.style.cssText = `top:${px(a)}px;height:${px(Math.min(DAY - a, v.t0 ? length(v) || 30 : 60))}px`; g.textContent = hm(a); p.c.append(g); return p;
}
/** 놓은 자리에 맞춘 새 날짜·시각. 종일 업무 일정은 시간을 붙이지 않고 날짜만 옮긴다(null). */
export function landing(e, v, drag) {
  const p = spot(e, drag); if (!p) return null; const r = span(v);
  if (!v.t0) return v.work ? null : fromMin(p.d, p.m, 60);
  const start = diff(v.s, p.d) * DAY + p.m - (diff(v.s, drag.from) * DAY + drag.a) + min(v.t0); return drag.ws ? fromMin(r.s, start, length(r)) : fromMin(p.d, p.m, length(r));
}
