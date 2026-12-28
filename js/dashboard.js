// 대시보드 탭: 기기에 있는 일정만으로 바로 계산한다(별도 조회 없음).
import { S, isFar } from './sync.js';
import { TYPES, tagName } from './rules.js';
import { today, add, addMonths, monthStart, monthEnd, weekStart, short, dday, diff, DOW, dow, memoDate } from './dates.js';
import { $, $$, esc, icon, pref, savePref, toast } from './ui.js';
import { tag, isOff } from './calendar.js';
import { openDetail, openList, openWeekly } from './editor.js';

const RIGHTS = ['특허', '디자인', '상표'];
const PERIODS = [['week', '주'], ['month', '월'], ['quarter', '분기'], ['year', '연']];
let shift = 0, trendType = '', board = {};
export const work = () => [...S.view.values()].filter((v) => v.cal === S.set.work && !isFar(v) && v.work && (!v.staff || v.staff === mine()));
let me = ''; export const setMe = (x) => { me = x; }; const mine = () => me;

export function range(p = pref.period, n = shift) {
  const t = today();
  if (p === 'week') { const a = add(weekStart(t, 1), n * 7); return { a, b: add(a, 6), name: n === 0 ? '이번 주' : `${short(a)}~${short(add(a, 6))}` }; }
  if (p === 'month') { const a = monthStart(addMonths(monthStart(t), n)); return { a, b: monthEnd(a), name: n === 0 ? '이번 달' : `${a.slice(0, 4)}년 ${+a.slice(5, 7)}월` }; }
  if (p === 'quarter') { const q = Math.floor((+t.slice(5, 7) - 1) / 3) * 3, a = addMonths(`${t.slice(0, 4)}-${String(q + 1).padStart(2, '0')}-01`, n * 3); return { a, b: monthEnd(addMonths(a, 2)), name: `${a.slice(0, 4)}년 ${Math.floor(+a.slice(5, 7) / 3) + 1}분기` }; }
  const y = +t.slice(0, 4) + n; return { a: `${y}-01-01`, b: `${y}-12-31`, name: `${y}년` };
}
/** 화면에 나오는 모든 숫자의 원천. 시험에서도 이 함수를 쓴다. */
export function compute(list, r, t = today()) {
  const open = list.filter((v) => !v.closed && v.status !== 'hold');
  const finished = list.filter((v) => (v.status === 'done' || v.status === 'reg') && v.done >= r.a && v.done <= r.b);
  const dl = open.map((v) => ({ v, d: v.type === '기일' ? v.s : v.due })).filter((x) => x.d).sort((a, b) => a.d.localeCompare(b.d));
  return {
    open, finished, today: open.filter((v) => v.s <= t && v.e >= t && v.type !== '기일' || (v.type === '기일' && v.s === t)), past: open.filter((v) => v.e < t),
    soon: dl.filter((x) => diff(t, x.d) <= 14 && x.d >= t).map((x) => x.v), deadlines: dl,
    filed: finished.filter((v) => v.type === '출원'), reg: list.filter((v) => v.status === 'reg' && v.done >= r.a && v.done <= r.b),
    stale: open.filter((v) => v.type !== '기일' && v.ml && diff(v.ml.d, t) >= pref.stale).sort((a, b) => a.ml.d.localeCompare(b.ml.d)),
  };
}
const split = (l) => RIGHTS.map((r) => [r, l.filter((v) => v.right === r).length]).filter(([r, n]) => n || r !== '상표').map(([r, n]) => `<span><i class="sw r-${r}"></i>${r} ${n}</span>`).join('');
const kpi = (id, name, l, warn) => { board[id] = [name, l]; return `<button type="button" class="kpi${warn && l.length ? ' warn' : ''}" data-list="${id}"><span>${name}</span><strong>${l.length}</strong><small>${split(l)}</small></button>`; };

function bars(cols) { // 쌓은 막대. cols: [{label, sub, parts:{특허,디자인,상표}, id, cls}]
  const top = Math.max(1, ...cols.map((c) => RIGHTS.reduce((s, r) => s + (c.parts[r] || 0), 0)));
  return `<div class="bars" style="--n:${cols.length}">${cols.map((c) => { const n = RIGHTS.reduce((s, r) => s + (c.parts[r] || 0), 0); return `<button type="button" class="bcol ${c.cls || ''}" data-list="${c.id}" data-tip="${esc(c.tip)}: ${n}건 (${RIGHTS.filter((r) => c.parts[r]).map((r) => `${r} ${c.parts[r]}`).join(', ') || '없음'})" aria-label="${esc(c.tip)} ${n}건"><span class="bn">${n || ''}</span><span class="bstack" style="--v:${n / top}">${[...RIGHTS].reverse().filter((r) => c.parts[r]).map((r) => `<i class="r-${r}" style="flex:${c.parts[r]}"></i>`).join('')}</span><span class="bl">${c.label}</span></button>`; }).join('')}</div>`;
}
const legend = `<p class="legend">${RIGHTS.slice(0, 2).map((r) => `<span><i class="sw r-${r}"></i>${r}</span>`).join('')}</p>`;
const count = (l) => Object.fromEntries(RIGHTS.map((r) => [r, l.filter((v) => v.right === r).length]));

export function render() {
  const root = $('#dash'); if (root.hidden) return;
  board = {}; const t = today(), r = range(), all = work(), c = compute(all, r, t);
  const load = Array.from({ length: 14 }, (_, i) => { const d = add(t, i), l = c.open.filter((v) => v.s <= d && v.e >= d); board['d' + i] = [short(d) + ' 남은 일', l]; return { label: `${+d.slice(8)}<br>${DOW[dow(d)]}`, tip: short(d), parts: count(l), id: 'd' + i, cls: isOff(d) ? 'off' : '' }; });
  const trend = Array.from({ length: 12 }, (_, i) => { const a = addMonths(monthStart(t), i - 11), l = all.filter((v) => (v.status === 'done' || v.status === 'reg') && v.done.slice(0, 7) === a.slice(0, 7) && (!trendType || v.type === trendType)); board['m' + i] = [`${a.slice(0, 4)}년 ${+a.slice(5, 7)}월 완료${trendType ? ' · ' + trendType : ''}`, l]; return { label: `${+a.slice(5, 7)}월`, tip: `${a.slice(0, 4)}년 ${+a.slice(5, 7)}월`, parts: count(l), id: 'm' + i }; });
  const types = TYPES.map((x) => x.id).filter((id) => all.some((v) => v.type === id));
  const rights = RIGHTS.filter((x) => x !== '상표' || all.some((v) => v.right === x));
  const cl = new Map(); for (const v of c.open) { const k = v.client || '고객사 미기재'; if (!cl.has(k)) cl.set(k, []); cl.get(k).push(v); }
  const clients = [...cl].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], 'ko')), topC = clients.slice(0, 10), mx = topC[0]?.[1].length || 1;
  const cell = (id, name, l) => { board[id] = [name, l]; return l.length ? `<button type="button" class="num" data-list="${id}">${l.length}</button>` : '<span class="zero">0</span>'; };
  const near = c.deadlines.filter((x) => diff(t, x.d) <= 45); board.near = ['45일 안 기한', near.map((x) => x.v)]; board.stale = [`${pref.stale}일 넘게 경과 없는 일`, c.stale];
  root.innerHTML = `<div class="dwrap">
  <div class="bar"><h2>${r.name} 업무 현황</h2><div class="nav"><button type="button" class="iconbtn" data-sh="-1" aria-label="이전 기간">${icon('left')}</button><button type="button" data-sh="0" ${shift ? '' : 'disabled'}>현재</button><button type="button" class="iconbtn" data-sh="1" aria-label="다음 기간">${icon('right')}</button></div>
    <div class="seg" role="group" aria-label="기간">${PERIODS.map(([v, n]) => `<button type="button" data-pd="${v}" aria-pressed="${pref.period === v}">${n}</button>`).join('')}</div><button type="button" data-week>${icon('doc')}주간업무보고서</button><button type="button" data-copy>${icon('copy')}요약 복사</button></div>
  <div class="kpis">${kpi('today', '오늘 남은 일', c.today)}${kpi('past', '밀린 일', c.past, true)}${kpi('soon', '14일 안 기한', c.soon, true)}${kpi('fin', `${r.name} 완료`, c.finished)}${kpi('filed', `${r.name} 출원`, c.filed)}${kpi('reg', `${r.name} 등록결정`, c.reg)}</div>
  <div class="dgrid">
    <section class="panel"><h3>다가오는 기한 <small>45일 안, 제목의 (~기한)과 [기일]</small></h3><ul class="dls">${near.slice(0, 9).map(({ v, d }) => `<li><button type="button" data-k="${esc(v.k)}"><b class="due${diff(t, d) <= 7 ? ' hot' : ''}">${dday(d, t)}</b><span class="dd">${short(d)}</span>${tag(v)}<span class="dn2">${v.client && v.client !== v.name ? `<strong>${esc(v.client)}</strong> ` : ''}${esc(v.name)}</span>${v.type !== '기일' && v.s > d ? '<em class="warn">일정이 기한보다 늦음</em>' : ''}</button></li>`).join('') || '<li class="empty">45일 안에 기한이 없습니다.</li>'}</ul>${near.length > 9 ? `<button type="button" class="wide" data-list="near">${near.length}건 모두 보기</button>` : ''}</section>
    <section class="panel"><h3>앞으로 2주 업무량 <small>날짜별 남은 일</small></h3>${legend}${bars(load)}</section>
    <section class="panel"><h3>월별 완료 <select id="tt" aria-label="유형"><option value="">전체 유형</option>${types.map((x) => `<option ${x === trendType ? 'selected' : ''}>${x}</option>`).join('')}</select></h3>${legend}${bars(trend)}</section>
    <section class="panel"><h3>유형별 처리 현황 <small>${r.name}</small></h3><div class="scrollx"><table><thead><tr><th>유형</th>${rights.map((x) => `<th>${x}</th>`).join('')}<th>완료</th><th>남은 일</th></tr></thead><tbody>${types.map((id, i) => { const f = c.finished.filter((v) => v.type === id), o = c.open.filter((v) => v.type === id); return `<tr><th scope="row">${id}</th>${rights.map((x) => `<td>${cell(`t${i}${x}`, `${r.name} ${id} 완료 · ${x}`, f.filter((v) => v.right === x))}</td>`).join('')}<td><b>${cell(`t${i}f`, `${r.name} ${id} 완료`, f)}</b></td><td>${cell(`t${i}o`, `${id} 남은 일`, o)}</td></tr>`; }).join('')}</tbody><tfoot><tr><th scope="row">합계</th>${rights.map((x) => `<td>${c.finished.filter((v) => v.right === x).length}</td>`).join('')}<td><b>${c.finished.length}</b></td><td>${c.open.length}</td></tr></tfoot></table></div></section>
    <section class="panel"><h3>오래 멈춘 일 <small>메모 경과가 ${pref.stale}일 넘게 없음</small></h3><ul class="dls">${c.stale.slice(0, 7).map((v) => `<li><button type="button" data-k="${esc(v.k)}"><b class="due">${diff(v.ml.d, t)}일</b>${tag(v)}<span class="dn2">${v.client && v.client !== v.name ? `<strong>${esc(v.client)}</strong> ` : ''}${esc(v.name)}<small>${esc(v.ml.line)}</small></span></button></li>`).join('') || '<li class="empty">멈춘 일이 없습니다.</li>'}</ul>${c.stale.length > 7 ? `<button type="button" class="wide" data-list="stale">${c.stale.length}건 모두 보기</button>` : ''}</section>
    <section class="panel"><h3>고객사별 남은 일 <small>${clients.length}곳 중 많은 순</small></h3><ul class="hb">${topC.map(([n, l], i) => { board['c' + i] = [`${n} 남은 일`, l]; const p = count(l); return `<li><button type="button" data-list="c${i}" data-tip="${esc(n)}: ${RIGHTS.filter((x) => p[x]).map((x) => `${x} ${p[x]}`).join(', ')}"><span>${esc(n)}</span><span class="track"><span style="width:${(l.length / mx) * 100}%">${RIGHTS.filter((x) => p[x]).map((x) => `<i class="r-${x}" style="flex:${p[x]}"></i>`).join('')}</span></span><b>${l.length}</b></button></li>`; }).join('') || '<li class="empty">남은 일이 없습니다.</li>'}</ul></section>
  </div><p class="foot">완료일은 메모의 마지막 날짜 줄로, 없으면 일정 날짜로 셉니다. 포기·보류는 완료와 남은 일에서 뺍니다.</p></div><div id="tip" hidden></div>`;
}
function summary() {
  const r = range(), c = compute(work(), r), L = [`[${r.name} 업무 현황] ${memoDate(r.a)} ~ ${memoDate(r.b)}`, `완료 ${c.finished.length}건 (특허 ${count(c.finished).특허}, 디자인 ${count(c.finished).디자인})`, ''];
  for (const ty of TYPES) { const l = c.finished.filter((v) => v.type === ty.id).sort((a, b) => a.done.localeCompare(b.done)); if (l.length) { L.push(`■ ${ty.id} ${l.length}건`); for (const v of l) L.push(`- ${[v.code, v.client !== v.name && v.client, v.name].filter(Boolean).join('_')} (${short(v.done)})`); L.push(''); } }
  const next = c.open.filter((v) => v.s > today() && v.s <= add(today(), 7)); if (next.length) { L.push(`■ 앞으로 7일 예정 ${next.length}건`); for (const v of next.sort((a, b) => a.s.localeCompare(b.s))) L.push(`- ${short(v.s)} [${tagName(v.typeTag || v.type)}] ${[v.client !== v.name && v.client, v.name].filter(Boolean).join('_')}`); }
  return L.join('\n').trim();
}
export function bind() {
  const root = $('#dash');
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
    if (x.k) openDetail(x.k); else if (x.list) openList(...board[x.list]);
    else if (x.sh) { shift = +x.sh ? shift + +x.sh : 0; render(); } else if (x.pd) { savePref({ period: x.pd }); shift = 0; render(); }
    else if ('week' in x) openWeekly();
    else if ('copy' in x) navigator.clipboard.writeText(summary()).then(() => toast('요약을 복사했습니다. 보고서나 메일에 붙여 넣으세요.'), () => toast('이 화면에서는 복사할 수 없습니다.'));
  });
  root.addEventListener('change', (e) => { if (e.target.id === 'tt') { trendType = e.target.value; render(); } });
  root.addEventListener('pointerover', (e) => { const b = e.target.closest('[data-tip]'), t = $('#tip'); if (!t) return; t.hidden = !b || e.pointerType === 'touch'; if (b) { t.textContent = b.dataset.tip; const r = b.getBoundingClientRect(); t.style.left = Math.max(8, Math.min(innerWidth - t.offsetWidth - 8, r.left + r.width / 2 - t.offsetWidth / 2)) + 'px'; t.style.top = r.top - t.offsetHeight - 6 + 'px'; } });
}
