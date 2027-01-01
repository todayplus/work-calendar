// 캘린더 탭: 월·주·일·목록
import { S, canEdit, canTick, calOf, isFar, needFar, reach, update } from './sync.js';
import * as auth from './auth.js';
import { TYPES, tagName } from './rules.js';
import { DOW, today, add, addMonths, dow, weekStart, monthStart, monthEnd, ko, short, dday, diff, nowTime, memoDate } from './dates.js';
import { $, $$, esc, icon, pref, savePref, toast } from './ui.js';
import { openDetail, openEdit, openRoll, toggleDone, moveTo, pickNotice, undoable } from './editor.js';
import { drawWeek, bindSplit, grab, hover, landing } from './weekgrid.js';

export const st = { day: today(), byDay: new Map(), hol: new Map() };
const VIEWS = [['month', '월'], ['week', '주'], ['day', '일'], ['list', '목록']];

/** 거르기 조건에 맞는지 */
export const pass = (v) => (!pref.types.length || pref.types.includes(v.type)) && (!pref.right || v.right === pref.right || !v.work) && !(pref.doneMode === 'hide' && v.closed);
const held = new Map(); // 방금 누른 일정은 다른 날로 넘어가기 전까지 제자리에 둔다(+n 안으로 숨지 않게)
const rank = (v) => ((held.get(v.k) ?? v.closed) ? 100 : 0) + (v.type === '기일' ? 0 : v.t0 ? 1 : 2 + v.ti);
export const order = (a, b) => rank(a) - rank(b) || (a.t0 || '').localeCompare(b.t0 || '') || a.title.localeCompare(b.title, 'ko');

export function index() {
  st.byDay = new Map(); st.hol = new Map();
  for (const v of S.view.values()) {
    if (calOf(v.cal)?.holiday) { for (let d = v.s; d <= v.e; d = add(d, 1)) st.hol.set(d, { name: v.title, off: /^공휴일/.test(S.memos.get(v.k) || '공휴일') }); continue; }
    const n = Math.min(60, diff(v.s, v.e));
    for (let i = 0; i <= n; i++) { const d = i ? add(v.s, i) : v.s; let a = st.byDay.get(d); if (!a) st.byDay.set(d, (a = [])); a.push(v); }
  }
  for (const a of st.byDay.values()) a.sort(order);
}
export const onDay = (d) => (st.byDay.get(d) || []).filter(pass);
export const isOff = (d) => dow(d) === 0 || dow(d) === 6 || !!st.hol.get(d)?.off;
export const nextWork = (d) => { do d = add(d, 1); while (isOff(d)); return d; };

const G = { 1: '#7986cb', 2: '#33b679', 3: '#8e24aa', 4: '#e67c73', 5: '#f6bf26', 6: '#f4511e', 7: '#039be5', 8: '#616161', 9: '#3f51b5', 10: '#0b8043', 11: '#d50000' };
// 내가 따로 칠한 색(기일·등록의 규칙 색은 빼고)은 점으로 보여 준다.
const mark = (v) => (v.color && !(v.type === '기일' && v.color === '11') && !(v.type === '등록' && v.color === '9') ? `<i class="mark" style="background:${G[v.color] || '#888'}"></i>` : '');
const own = (v) => v.cal === S.set.work;
// 업무 배지: [특허|초안] [디자인|출원]. 월간 칸에서는 첫 글자만 보인다(css)
const rt = (v) => (own(v) && v.badge ? `<i class="rt r-${v.badge}">${v.badge[0]}<s>${v.badge.slice(1)}</s></i>` : '');
export const tag = (v) => `<em class="tg">${rt(v)}<b class="tag t${own(v) ? v.tc : 'x'}">${esc(own(v) ? v.tl : calOf(v.cal)?.name.replace(/_?일정$/, '') || '일정')}</b></em>`;
export const label = (v) => (pref.raw ? v.title : v.work ? (v.client && v.client !== v.name ? v.client + ' ' : '') + v.name : v.title.replace(/^\[[完완]\]\s*/, ''));
const tick = (v, cls = '') => (canTick(v.cal) ? `<button type="button" class="tick${cls}" data-tick="${esc(v.k)}" aria-pressed="${v.closed}" title="${v.closed ? '완료 취소' : '완료'}" aria-label="${v.closed ? '완료 취소' : '완료'}: ${esc(label(v))}">${icon('check')}</button>` : '');
const chip = (v) => `<div class="chip${v.closed ? ' done' : ''}" data-k="${esc(v.k)}"${canEdit(v.cal) ? ' draggable="true"' : ''} title="${esc(v.title)}">${tick(v, ' sm')}<button type="button" class="chipmain" data-k="${esc(v.k)}">${tag(v)}<span>${esc(label(v))}</span>${mark(v)}</button></div>`;

export function card(v, { date = false } = {}) {
  const late = !v.closed && v.type !== '기일' && v.due && v.due < v.s;
  const meta = [date ? (date === 'y' ? memoDate(v.s) : short(v.s)) : '', v.t0 ? `${v.t0}~${v.t1}` : '', v.code, v.tags.filter((t) => t !== v.right).map(tagName).join(' · '), v.loc].filter(Boolean).map(esc).join('<i>·</i>');
  return `<article class="card${v.closed ? ' done' : ''}" data-k="${esc(v.k)}">
    ${tick(v) || '<span class="tick off"></span>'}
    <button type="button" class="cardmain" data-k="${esc(v.k)}">
      <span class="r1">${tag(v)}${v.client && v.client !== v.name && !pref.raw ? `<strong>${esc(v.client)}</strong>` : ''}${mark(v)}${v.due && !v.closed ? `<span class="due${diff(today(), v.due) <= 7 ? ' hot' : ''}">${dday(v.due)}</span>` : ''}</span>
      <span class="r2">${esc(pref.raw ? v.title : v.work ? v.name : v.title)}</span>
      ${meta ? `<span class="r3">${meta}</span>` : ''}
      ${v.ml && own(v) ? `<span class="r3 log">${esc(v.ml.line)}</span>` : ''}
      ${late ? `<span class="r3 warn">기한 ${short(v.due)}보다 일정이 늦습니다</span>` : ''}
    </button></article>`;
}
export const rolls = (list) => list.filter((v) => own(v) && v.work && !v.closed && v.type !== '기일');
export const overdue = () => rolls([...S.view.values()].filter((v) => v.e < today() && !isFar(v)));

function dayPanel(d) {
  const a = onDay(d), left = a.filter((v) => !v.closed).length, r = rolls(a).length;
  const h = st.hol.get(d);
  return `<div class="dayhead"><h2>${ko(d)}${d === today() ? ' <small>오늘</small>' : ''}</h2>
    <p>${h ? `<span class="hol">${esc(h.name)}</span> ` : ''}남은 ${left}건${a.length - left ? ` · 끝난 ${a.length - left}건` : ''}</p>
    <div class="row"><button type="button" data-act="new" data-date="${d}">${icon('plus')}추가</button>${r ? `<button type="button" data-roll="${d}">${icon('fwd')}미완료 ${r}건 넘기기</button>` : ''}</div></div>
    <div class="cards">${a.map((v) => card(v)).join('') || '<p class="empty">일정이 없습니다. 빈 날을 누르면 바로 추가할 수 있습니다.</p>'}</div>`;
}

function month(root) {
  const m = monthStart(st.day), from = weekStart(m, pref.first), end = monthEnd(m);
  const weeks = Math.ceil((diff(from, end) + 1) / 7);
  const head = DOW.map((_, i) => (i + pref.first) % 7).map((i) => `<div class="dn d${i}">${DOW[i]}</div>`).join('');
  const body = $('.grid', root) || root;
  // 휴대폰에서는 .stage 높이가 내용에 따라 늘어나므로 화면(.body) 높이로 잰다. 남는 아래쪽에는 고른 날의 일정이 보인다.
  const avail = (phone() ? Math.round(root.parentElement.clientHeight * 0.64) : root.clientHeight) - 26, h = Math.max(root.clientWidth < 640 ? 58 : 92, Math.floor(avail / weeks));
  const small = root.clientWidth < 640;
  const fit = Math.max(1, Math.floor((h - 27) / (small ? 15 : 21)));
  let html = '';
  for (let i = 0; i < weeks * 7; i++) {
    const d = add(from, i), a = onDay(d), n = a.length > fit ? fit - 1 : a.length, ho = st.hol.get(d);
    const left = a.filter((v) => !v.closed).length;
    html += `<div class="cell d${dow(d)}${d < m || d > end ? ' off' : ''}${d === today() ? ' today' : ''}${d === st.day ? ' sel' : ''}${ho?.off ? ' holiday' : ''}" data-d="${d}" tabindex="0" aria-label="${ko(d)} 남은 일정 ${left}건">
      <div class="num"><b>${+d.slice(8)}</b>${ho ? `<span class="hol">${esc(ho.name)}</span>` : ''}${left > 7 ? `<span class="load" title="남은 일정 ${left}건">${left}</span>` : ''}</div>
      ${a.slice(0, n).map(chip).join('')}${a.length > n ? `<button type="button" class="more" data-more="${d}">+${a.length - n}</button>` : ''}</div>`;
  }
  body.innerHTML = `<div class="month" style="--h:${h}px">${head}${html}</div>`;
}
function week(root) {
  const from = weekStart(st.day, pref.first), cls = (d) => `d${dow(d)}${d === today() ? ' today' : ''}${d === st.day ? ' sel' : ''}${st.hol.get(d)?.off ? ' holiday' : ''}`;
  const head = (d) => { const ho = st.hol.get(d); return `<b>${short(d)}</b>${ho ? `<span class="hol">${esc(ho.name)}</span>` : ''}<span class="cnt">${onDay(d).filter((v) => !v.closed).length || ''}</span><button type="button" class="mini" data-act="new" data-date="${d}" aria-label="${ko(d)}에 추가">${icon('plus')}</button>`; };
  if (!phone()) return drawWeek(root, { key: 'wkCal', from, list: onDay, chip, head, cls, jump: aim, slot: (v) => ({ cls: v.closed ? ' done' : '', drag: canEdit(v.cal), html: `${tick(v, ' sm')}<button type="button" class="slotmain" data-k="${esc(v.k)}"><b>${v.t0}</b> <span>${esc(label(v))}</span>${v.loc ? `<small>${esc(v.loc)}</small>` : ''}</button>` }) });
  root.innerHTML = `<div class="week">${Array.from({ length: 7 }, (_, i) => add(from, i)).map((d) => `<section class="cell col ${cls(d)}" data-d="${d}"><div class="num">${head(d)}</div>${onDay(d).map(chip).join('')}</section>`).join('')}</div>`; // 휴대폰은 폭이 좁아 날짜별 목록으로
}
function day(root) {
  const a = onDay(st.day), timed = a.filter((v) => v.t0), rest = a.filter((v) => !v.t0);
  const hrs = timed.length ? [Math.min(8, ...timed.map((v) => +v.t0.slice(0, 2))), Math.max(19, ...timed.map((v) => +v.t1.slice(0, 2) + 1))] : [8, 19];
  const min = (t) => +t.slice(0, 2) * 60 + +t.slice(3);
  const lanes = []; // 겹치는 미팅은 나란히 놓는다
  for (const v of [...timed].sort((x, y) => x.t0.localeCompare(y.t0))) { let i = lanes.findIndex((e) => e <= min(v.t0)); if (i < 0) i = lanes.length; lanes[i] = min(v.t1); v.lane = i; }
  const now = nowTime(), y = (t) => ((min(t) - hrs[0] * 60) / 60) * 48;
  root.innerHTML = `<div class="day"><div class="dayall">${dayPanel(st.day).replace(/<div class="cards">[\s\S]*$/, '')}<div class="cards">${rest.map((v) => card(v)).join('') || '<p class="empty">종일 일정이 없습니다.</p>'}</div></div>
    <div class="hours" style="height:${(hrs[1] - hrs[0]) * 48}px">${Array.from({ length: hrs[1] - hrs[0] }, (_, i) => `<button type="button" class="hr" data-hour="${String(hrs[0] + i).padStart(2, '0')}:00" aria-label="${hrs[0] + i}시에 추가"><span>${hrs[0] + i}시</span></button>`).join('')}
    ${timed.map((v) => `<div class="slot${v.closed ? ' done' : ''}" style="top:${y(v.t0)}px;height:${Math.max(24, y(v.t1) - y(v.t0) - 2)}px;left:calc(52px + (100% - 56px) * ${v.lane / lanes.length});width:calc((100% - 60px) / ${lanes.length})">${tick(v, ' sm')}<button type="button" class="slotmain" data-k="${esc(v.k)}"><b>${v.t0}</b> <span>${esc(label(v))}</span>${v.loc ? `<small>${esc(v.loc)}</small>` : ''}</button></div>`).join('')}
    ${st.day === today() && +now.slice(0, 2) >= hrs[0] && +now.slice(0, 2) < hrs[1] ? `<div class="now" style="top:${y(now)}px"></div>` : ''}</div></div>`;
}
let listTo = 45;
function list(root) {
  let html = ''; const old = overdue().filter(pass);
  if (old.length && st.day === today()) html += `<section><h3 class="warn">밀린 일 ${old.length}건</h3>${old.sort((a, b) => a.s.localeCompare(b.s)).map((v) => card(v, { date: true })).join('')}</section>`;
  for (let i = 0; i < listTo; i++) { const d = add(st.day, i), a = onDay(d); if (a.length) html += `<section><h3 class="${isOff(d) ? 'hol' : ''}">${ko(d)}${d === today() ? ' · 오늘' : ''} <small>${a.filter((v) => !v.closed).length}건</small></h3>${a.map((v) => card(v)).join('')}</section>`; }
  root.innerHTML = `<div class="list">${html || '<p class="empty">이 기간에 일정이 없습니다.</p>'}<button type="button" class="wide" data-morelist>45일 더 보기</button></div>`;
}

const title = () => (pref.view === 'month' ? `${st.day.slice(0, 4)}년 ${+st.day.slice(5, 7)}월` : pref.view === 'week' ? (() => { const f = weekStart(st.day, pref.first), e = add(f, 6); return `${+f.slice(5, 7)}월 ${+f.slice(8)}일 ~ ${+e.slice(5, 7)}월 ${+e.slice(8)}일`; })() : pref.view === 'day' ? ko(st.day) : `${short(st.day)}부터`);

const phone = () => matchMedia('(max-width:760px)').matches;
let aim = true; // 다음에 그릴 때 고른 날이 보이게 스크롤한다(처음 열 때, 오늘, 날짜 고르기, 보기 바꾸기)
function reveal() {
  const box = phone() && /month|week/.test(pref.view) ? $('#cal .body') : $('#cal .stage'); if (pref.view === 'day' || (pref.view === 'week' && !phone())) return;
  box.scrollTop = 0; const c = $(`#cal .cell[data-d="${st.day}"]`); if (!c) return;
  const b = box.getBoundingClientRect(), r = c.getBoundingClientRect();
  if (r.bottom > b.bottom) box.scrollTop = pref.view === 'week' ? r.top - b.top : r.top - b.top - Math.max(0, (b.height - r.height) / 2);
}

// 작년 이전(또는 내후년 이후)을 열면 그때 구글에서 받는다.
let farMsg = 0;
function loadFar() {
  const [a, b] = pref.view === 'month' ? [add(monthStart(st.day), -7), add(monthEnd(st.day), 7)] : [add(st.day, -7), add(st.day, pref.view === 'list' ? listTo : 7)];
  if (!needFar(a, b)) return; const once = (m) => { if (Date.now() - farMsg > 8000) { farMsg = Date.now(); toast(m); } };
  const m = !auth.token() ? '이 기간의 일정을 보려면 구글에 다시 연결해 주세요.' : navigator.onLine === false ? '이 기간의 일정은 인터넷에 연결되어야 보입니다.' : ''; if (m) return once(m);
  once('예전 일정을 구글에서 불러오는 중입니다.'); reach(a, b).catch((e) => { farMsg = 0; once(`예전 일정을 불러오지 못했습니다: ${e.message}`); });
}

export function render() {
  const root = $('#cal'); if (root.hidden) return;
  if (aim && held.size) { held.clear(); index(); }
  if (!$('.stage', root)) root.innerHTML = '<div class="bar"></div><div class="body"><div class="stage"></div><aside class="side"></aside></div>';
  const od = overdue().length, f = pref.types.length + (pref.right ? 1 : 0) + (pref.doneMode === 'hide' ? 1 : 0);
  $('.bar', root).innerHTML = `<div class="nav"><button type="button" class="iconbtn" data-go="-1" aria-label="이전">${icon('left')}</button><button type="button" data-go="0">오늘</button><button type="button" class="iconbtn" data-go="1" aria-label="다음">${icon('right')}</button></div>
    <h2><label>${title()}<input type="date" value="${st.day}" aria-label="날짜로 이동"></label></h2>
    <div class="tools">${od ? `<button type="button" class="warnbtn" data-roll="past">밀린 일 ${od}</button>` : ''}
    <button type="button" data-pdf title="의견제출통지서 PDF로 [OA검토]·[기일] 등록">${icon('doc')}<span>통지서 등록</span></button>
    <button type="button" data-filter class="${f ? 'on' : ''}">${icon('filter')}<span>거르기${f ? ' ' + f : ''}</span></button>
    <div class="seg" role="group" aria-label="보기">${VIEWS.map(([v, n]) => `<button type="button" data-view="${v}" aria-pressed="${pref.view === v}">${n}</button>`).join('')}</div></div>`;
  root.dataset.view = pref.view;
  const stage = $('.stage', root), body = $('.body', root), y = stage.scrollTop, by = body.scrollTop;
  const side = $('.side', root); side.hidden = pref.view === 'day' || pref.view === 'list';
  if (!side.hidden) side.innerHTML = dayPanel(st.day);
  ({ month, week, day, list })[pref.view](stage); stage.scrollTop = y; body.scrollTop = by; if (aim) { aim = false; reveal(); loadFar(); } else if (needFar(st.day, st.day) && auth.token()) loadFar();
}
export function go(n) {
  st.day = !n ? today() : pref.view === 'month' ? (() => { const d = addMonths(st.day, n); return d.slice(0, 7) === today().slice(0, 7) ? today() : monthStart(d); })() : add(st.day, n * (pref.view === 'week' ? 7 : pref.view === 'list' ? 30 : 1));
  aim = true; render();
}
function select(d) {
  if (st.day.slice(0, 7) !== d.slice(0, 7) && pref.view === 'month') { st.day = d; return render(); }
  st.day = d;
  for (const c of $$('#cal .cell')) c.classList.toggle('sel', c.dataset.d === d);
  const s = $('#cal .side'); s.innerHTML = dayPanel(d); s.scrollTop = 0;
}

function filterMenu(btn) {
  $('#fmenu')?.remove();
  const m = document.createElement('div'); m.id = 'fmenu'; m.className = 'menu'; m.popover = 'auto';
  const draw = () => {
    m.innerHTML = `<h4>유형</h4><div class="chips">${TYPES.map((t, i) => `<button type="button" data-ft="${t.id}" aria-pressed="${pref.types.includes(t.id)}"><i class="dot t${i}"></i>${t.id}</button>`).join('')}</div>
    <h4>권리</h4><div class="chips">${['', '특허', '디자인', '상표'].map((r) => `<button type="button" data-fr="${r}" aria-pressed="${pref.right === r}">${r || '전체'}</button>`).join('')}</div>
    <h4>끝난 일정</h4><div class="chips">${[['dim', '흐리게'], ['hide', '숨기기']].map(([v, n]) => `<button type="button" data-fd="${v}" aria-pressed="${pref.doneMode === v}">${n}</button>`).join('')}</div>
    <button type="button" class="wide" data-fclear>모두 보기</button>`;
  };
  draw(); document.body.append(m);
  m.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return; const { ft, fr, fd } = b.dataset;
    if (ft) savePref({ types: pref.types.includes(ft) ? pref.types.filter((x) => x !== ft) : [...pref.types, ft] });
    else if (fr !== undefined) savePref({ right: fr }); else if (fd) savePref({ doneMode: fd }); else savePref({ types: [], right: '', doneMode: 'dim' });
    draw(); render();
  };
  m.showPopover();
  const r = btn.getBoundingClientRect(); m.style.top = r.bottom + 6 + 'px'; m.style.left = Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8)) + 'px';
}

export function bind() {
  const root = $('#cal');
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button,.cell'); if (!b) return; const x = b.dataset;
    if (x.tick) { const v = S.view.get(x.tick); if (v && !held.has(v.k)) held.set(v.k, v.closed); return toggleDone(x.tick); }
    if (x.k) { if (root.dataset.view === 'month' && innerWidth < 760 && b.classList.contains('chipmain')) return select(b.closest('.cell').dataset.d); return openDetail(x.k); }
    if (x.go !== undefined) return go(+x.go);
    if (x.view) { savePref({ view: x.view }); aim = true; return render(); }
    if (x.roll) return openRoll(x.roll);
    if ('pdf' in x) return S.set.work ? pickNotice() : toast('먼저 구글 캘린더를 연결해 주세요.');
    if ('filter' in x) return filterMenu(b);
    if (x.more) return select(x.more);
    if (x.hour) return openEdit({ s: x.on || st.day, t0: x.hour });
    if ('morelist' in x) { listTo += 45; return render(); }
    if (x.d) return select(x.d);
  });
  root.addEventListener('dblclick', (e) => { const c = e.target.closest('.cell'); if (c && !e.target.closest('button')) openEdit({ s: c.dataset.d }); });
  root.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.classList.contains('cell')) select(e.target.dataset.d); });
  root.addEventListener('change', (e) => { if (e.target.type === 'date' && e.target.value) { st.day = e.target.value; aim = true; render(); } });
  // 끌어서 다른 날로
  bindSplit(root, 'wkCal'); let drag = null;
  root.addEventListener('dragstart', (e) => { const c = e.target.closest?.('.chip,.ws'); if (!c) return; drag = grab(e, c); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', c.title); c.classList.add('dragging'); });
  root.addEventListener('dragend', () => { drag = null; $$('.ghost', root).forEach((x) => x.remove()); $$('.dragging,.over', root).forEach((x) => x.classList.remove('dragging', 'over')); });
  root.addEventListener('dragover', (e) => { const dv = drag && S.view.get(drag.k); if (dv && hover(e, dv, drag)) { e.preventDefault(); $$('.over', root).forEach((x) => x.classList.remove('over')); return; } const c = drag && e.target.closest('.cell'); if (!c) return; e.preventDefault(); if (!c.classList.contains('over')) { $$('.over', root).forEach((x) => x.classList.remove('over')); c.classList.add('over'); } });
  root.addEventListener('drop', (e) => {
    const c = drag && e.target.closest('.cell,.tcol'); if (!c) return; e.preventDefault(); const v = S.view.get(drag.k); if (!v) return;
    const to = c.matches('.tcol') ? landing(e, v, drag) : drag.ws ? { s: c.dataset.d, e: c.dataset.d, t0: '', t1: '' } : null; // 시간표 → 위쪽: 종일로
    if (!to) return moveTo([v.k], add(v.s, diff(drag.from, c.dataset.d))); if (['s', 'e', 't0', 't1'].every((k) => to[k] === v[k])) return;
    undoable(`${short(to.s)} ${to.t0 ? `${to.t0}~${to.t1}로` : '종일 일정으로'} 옮겼습니다.`, [[v.k, update(v.k, to)]]);
  });
  // 휴대폰: 달력을 옆으로 밀어 넘기기
  let x0 = null, y0 = 0;
  root.addEventListener('touchstart', (e) => { x0 = e.target.closest('.stage') && pref.view !== 'list' ? e.touches[0].clientX : null; y0 = e.touches[0].clientY; }, { passive: true });
  root.addEventListener('touchend', (e) => { if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null; if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 2) go(dx < 0 ? 1 : -1); }, { passive: true });
  let w = innerWidth, h = innerHeight, t = 0;
  addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => { if (innerWidth !== w || Math.abs(innerHeight - h) > 120) { w = innerWidth; h = innerHeight; render(); } }, 120); });
}
