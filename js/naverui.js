// 네이버 탭: 연결 안내, 월·주·목록, 상세·새 일정·찾기
import * as nv from './naver.js';
import { N, linked, shown, byDay } from './naver.js';
import { st as main, isOff } from './calendar.js';
import { DOW, today, add, addMonths, dow, diff, weekStart, monthStart, monthEnd, ko, short, memoDate, plusMin } from './dates.js';
import { drawWeek, bindSplit, grab, hover, landing, span } from './weekgrid.js';
import { $, $$, esc, icon, pref, savePref, toast, dialog } from './ui.js';

export const st = { day: today() };
const VIEWS = [['month', '월'], ['week', '주'], ['list', '목록']], view = () => pref.nview || 'month', phone = () => matchMedia('(max-width:760px)').matches;
const on = (d) => byDay().day.get(d) || [];
const time = (v) => (v.t0 ? v.t0 : ''), full = (v) => (v.t0 ? `${v.t0}${v.t1 && v.t1 !== v.t0 ? '~' + v.t1 : ''}` : '종일');
const label = nv.label, tick = (v, cls = '') => (!v.can ? '' : `<button type="button" class="tick${cls}" data-tick="${esc(v.k)}" aria-pressed="${v.closed}" aria-busy="${nv.waiting(v.k)}" title="${v.closed ? '완료 취소' : '완료'}" aria-label="${v.closed ? '완료 취소' : '완료'}: ${esc(label(v))}">${icon('check')}</button>`);
/** 완료 켜고 끄기. 화면은 바로 바뀌고, 네이버가 받지 않으면 되돌리고 알린다. */
function toggle(k) {
  const v = byDay().ev.get(k); if (!v?.can) return Promise.resolve(); const to = !v.closed, one = v.rec ? '이 회차만 ' : '';
  return nv.setDone(v, to).then(() => { if ((byDay().ev.get(k)?.closed ?? to) === to) toast(to ? `네이버에 ${one}완료로 저장했습니다.` : `네이버에서 ${one}완료를 취소했습니다.`, '실행취소', () => toggle(k)); }, (e) => toast(`완료 표시를 저장하지 못했습니다. ${e.message}`, '', null, 9000));
}
const chip = (v, d) => `<div class="chip nv${v.closed ? ' done' : ''}" data-k="${esc(v.k)}"${v.lock ? '' : ' draggable="true"'} title="${esc(v.title)}" style="--c:${esc(v.cal.color)}">${tick(v, ' sm')}<button type="button" class="chipmain" data-k="${esc(v.k)}"><i class="nb"></i><span>${v.t0 && d === v.s ? `<b>${time(v)}</b> ` : ''}${esc(label(v))}</span></button></div>`;
const card = (v, date) => `<article class="card nv${v.closed ? ' done' : ''}" data-k="${esc(v.k)}" style="--c:${esc(v.cal.color)}"><i class="nb"></i>${tick(v) || '<span class="tick off"></span>'}<button type="button" class="cardmain" data-k="${esc(v.k)}"><span class="r2">${esc(label(v))}</span><span class="r3">${[date ? memoDate(v.s) : '', v.e !== v.s ? `${short(v.s)} ~ ${short(v.e)}` : '', full(v), v.loc, v.cal.name, v.rec ? '반복' : ''].filter(Boolean).map(esc).join('<i>·</i>')}</span></button></article>`;
const off = (d) => main.hol.get(d);

function panel(d) {
  const a = on(d), h = off(d);
  return `<div class="dayhead"><h2>${ko(d)}${d === today() ? ' <small>오늘</small>' : ''}</h2><p>${h ? `<span class="hol">${esc(h.name)}</span> ` : ''}일정 ${a.length}건</p><div class="row"><button type="button" data-add="${d}">${icon('plus')}추가</button></div></div><div class="cards">${a.map((v) => card(v)).join('') || '<p class="empty">일정이 없습니다.</p>'}</div>`;
}
const num = (d, long) => `<b>${long ? short(d) : +d.slice(8)}</b>${off(d) ? `<span class="hol">${esc(off(d).name)}</span>` : ''}`;
const cls = (d) => `cell d${dow(d)}${d === today() ? ' today' : ''}${d === st.day ? ' sel' : ''}${off(d)?.off ? ' holiday' : ''}`;
function month(root) {
  const m = monthStart(st.day), from = weekStart(m, pref.first), end = monthEnd(m), weeks = Math.ceil((diff(from, end) + 1) / 7), small = root.clientWidth < 640;
  const avail = (phone() ? Math.round(root.parentElement.clientHeight * 0.64) : root.clientHeight) - 26, h = Math.max(small ? 58 : 92, Math.floor(avail / weeks)), fit = Math.max(1, Math.floor((h - 27) / (small ? 15 : 21)));
  let html = DOW.map((_, i) => (i + pref.first) % 7).map((i) => `<div class="dn d${i}">${DOW[i]}</div>`).join('');
  for (let i = 0; i < weeks * 7; i++) { const d = add(from, i), a = on(d), n = a.length > fit ? fit - 1 : a.length; html += `<div class="${cls(d)}${d < m || d > end ? ' off' : ''}" data-d="${d}" tabindex="0" aria-label="${ko(d)} 일정 ${a.length}건"><div class="num">${num(d)}</div>${a.slice(0, n).map((v) => chip(v, d)).join('')}${a.length > n ? `<button type="button" class="more" data-more="${d}">+${a.length - n}</button>` : ''}</div>`; }
  root.innerHTML = `<div class="month" style="--h:${h}px">${html}</div>`;
}
function week(root) {
  const from = weekStart(st.day, pref.first);
  const head = (d) => `${num(d, 1)}<button type="button" class="mini" data-add="${d}" aria-label="${ko(d)}에 추가">${icon('plus')}</button>`;
  if (!phone()) return drawWeek(root, { key: 'wkNaver', from, list: on, chip, head, cls: (d) => cls(d).replace(/^cell /, ''), jump: aim, slot: (v) => ({ cls: ` nv${v.closed ? ' done' : ''}`, drag: !v.lock, style: `--c:${esc(v.cal.color)};`, html: `${tick(v, ' sm')}<button type="button" class="slotmain" data-k="${esc(v.k)}"><b>${v.t0}</b> <span>${esc(label(v))}</span>${v.loc ? `<small>${esc(v.loc)}</small>` : ''}</button>` }) });
  root.innerHTML = `<div class="week">${Array.from({ length: 7 }, (_, i) => { const d = add(from, i); return `<section class="${cls(d)} col" data-d="${d}"><div class="num">${head(d)}</div>${on(d).map((v) => chip(v, d)).join('')}</section>`; }).join('')}</div>`;
}
let listTo = 60;
function list(root) {
  let html = '';
  for (let i = 0; i < listTo; i++) { const d = add(st.day, i), a = on(d).filter((v) => v.s === d || !i); if (a.length) html += `<section><h3 class="${isOff(d) ? 'hol' : ''}">${ko(d)}${d === today() ? ' · 오늘' : ''} <small>${a.length}건</small></h3>${a.map((v) => card(v)).join('')}</section>`; }
  root.innerHTML = `<div class="list">${html || '<p class="empty">이 기간에 일정이 없습니다.</p>'}<button type="button" class="wide" data-morelist>60일 더 보기</button></div>`;
}
const title = () => { if (view() === 'month') return `${st.day.slice(0, 4)}년 ${+st.day.slice(5, 7)}월`; if (view() === 'list') return `${short(st.day)}부터`; const f = weekStart(st.day, pref.first), e = add(f, 6); return `${+f.slice(5, 7)}월 ${+f.slice(8)}일 ~ ${+e.slice(5, 7)}월 ${+e.slice(8)}일`; };

let aim = true;
export function render() {
  const root = $('#naver'); if (root.hidden) return;
  if (!linked()) { if (!$('.nset', root)) setup(root); return; }
  if (!$('.stage', root)) root.innerHTML = '<div class="bar"></div><p class="nerr" hidden></p><div class="body"><div class="stage"></div><aside class="side"></aside></div>';
  $('.bar', root).innerHTML = `<div class="nav"><button type="button" class="iconbtn" data-go="-1" aria-label="이전">${icon('left')}</button><button type="button" data-go="0">오늘</button><button type="button" class="iconbtn" data-go="1" aria-label="다음">${icon('right')}</button></div>
    <h2><label>${title()}<input type="date" value="${st.day}" aria-label="날짜로 이동"></label></h2>
    <div class="tools"><button type="button" class="iconbtn${N.busy ? ' spin' : ''}" data-sync title="네이버에서 새로 받기${N.at ? ` (마지막 ${new Date(N.at).toLocaleTimeString('ko-KR', { timeStyle: 'short' })})` : ''}" aria-label="네이버에서 새로 받기">${icon('sync')}</button>
    <button type="button" data-cals class="${N.cals.some((c) => !shown(c)) ? 'on' : ''}">캘린더</button>
    <div class="seg" role="group" aria-label="보기">${VIEWS.map(([v, n]) => `<button type="button" data-view="${v}" aria-pressed="${view() === v}">${n}</button>`).join('')}</div></div>`;
  const e = $('.nerr', root); e.hidden = !N.error; e.textContent = N.error ? `${N.error}${N.at ? ' 마지막으로 받은 일정을 보여 드립니다.' : ''}` : '';
  root.dataset.view = view(); const stage = $('.stage', root), body = $('.body', root), side = $('.side', root), y = stage.scrollTop, by = body.scrollTop;
  side.hidden = view() === 'list'; if (!side.hidden) side.innerHTML = panel(st.day);
  ({ month, week, list })[view()](stage); stage.scrollTop = y; body.scrollTop = by;
  if (aim) {
    aim = false; const box = phone() && view() !== 'list' ? body : stage; box.scrollTop = 0; const c = view() === 'week' && !phone() ? null : $(`.cell[data-d="${st.day}"]`, root);
    if (c) { const b = box.getBoundingClientRect(), r = c.getBoundingClientRect(); if (r.bottom > b.bottom) box.scrollTop = view() === 'week' ? r.top - b.top : r.top - b.top - Math.max(0, (b.height - r.height) / 2); }
    const p = nv.cover(add(monthStart(st.day), -7), add(view() === 'list' ? add(st.day, listTo) : monthEnd(st.day), 7)); if (p) { toast('이 기간의 일정을 네이버에서 불러오는 중입니다.'); p.catch(() => {}); }
  }
}
export function go(n) { st.day = !n ? today() : view() === 'month' ? (() => { const d = addMonths(st.day, n); return d.slice(0, 7) === today().slice(0, 7) ? today() : monthStart(d); })() : add(st.day, n * (view() === 'week' ? 7 : 30)); aim = true; render(); }
export function setView(v) { savePref({ nview: v }); aim = true; render(); }
function select(d) { if (st.day.slice(0, 7) !== d.slice(0, 7) && view() === 'month') { st.day = d; return render(); } st.day = d; for (const c of $$('#naver .cell')) c.classList.toggle('sel', c.dataset.d === d); const s = $('#naver .side'); s.innerHTML = panel(d); s.scrollTop = 0; }
/** 탭을 열거나 화면으로 돌아올 때. 1분 안에 받았으면 건너뛴다. */
export const wake = () => { if (linked() && Date.now() - N.at > 60e3 && navigator.onLine !== false) nv.refresh().catch(() => {}); };

// ---------- 상세·편집 ----------
const link = (t) => esc(t).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
const busy = async (b, f) => { b.disabled = true; try { await f(); return true; } catch (e) { toast(e.message, '', null, 9000); return false; } finally { b.disabled = false; } };
export function openDetail(k) {
  const v = byDay().ev.get(k); if (!v) return;
  const d = dialog(`<header><i class="nb" style="--c:${esc(v.cal.color)}"></i><span class="sp">${esc(v.cal.name)}${v.rec ? ' · 반복 일정' : ''}</span><a class="iconbtn" href="https://calendar.naver.com/" target="_blank" rel="noopener" title="네이버 캘린더 열기" aria-label="네이버 캘린더 열기">${icon('out')}</a><button type="button" class="iconbtn" data-close aria-label="닫기">${icon('x')}</button></header>
    <div class="scroll"><h2${v.closed ? ' class="struck"' : ''}>${esc(label(v))}</h2><p class="when">${v.s.slice(0, 4) !== today().slice(0, 4) ? v.s.slice(0, 4) + '년 ' : ''}${ko(v.s)}${v.e !== v.s ? ' ~ ' + ko(v.e) : ''} ${full(v)}${v.loc ? ` · ${esc(v.loc)}` : ''}</p>
    <section><h3>메모</h3><div class="memo">${v.memo ? link(v.memo) : '<span class="empty">메모가 없습니다.</span>'}</div></section></div>
    <footer>${v.lock ? `<span class="grow">${v.lock}</span>${v.can ? `<button type="button" class="primary" data-done>${icon('check')}${v.closed ? '이 회차 완료 취소' : '이 회차 완료'}</button>` : ''}` : `<button type="button" class="danger" data-del>${icon('trash')}삭제</button><span class="grow"></span><button type="button" data-edit>${icon('edit')}고치기</button><button type="button" class="primary" data-done>${icon('check')}${v.closed ? '완료 취소' : '완료'}</button>`}</footer>`, 'detail');
  d.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if ('done' in b.dataset) { d.close(); return toggle(k); }
    if ('edit' in b.dataset) { d.close(); return openEdit({ ...v }); }
    if ('del' in b.dataset) { if (!b.dataset.sure) { b.dataset.sure = 1; b.lastChild.textContent = '한 번 더 누르면 네이버에서 삭제'; setTimeout(() => { if (b.isConnected && !b.disabled) { delete b.dataset.sure; b.lastChild.textContent = '삭제'; } }, 5000); return; } if (await busy(b, () => nv.remove(v.href))) toast('네이버 캘린더에서 삭제했습니다.'); d.close(); }
  });
}
export function openEdit(x = {}) {
  if (!linked()) return toast('먼저 네이버 캘린더를 연결해 주세요.');
  const old = x.href ? x : null, can = N.cals.filter((c) => !c.ro && (shown(c) || c === x.cal)); if (!can.length) return toast('네이버에 쓸 수 있는 캘린더가 없습니다. 캘린더 단추에서 켜 주세요.');
  const s = x.s || st.day, midnight = x.t1 === '24:00', uid = nv.newUid(), t0 = x.t0 || '', v = { title: x.title || '', s, e: midnight ? add(x.e, 1) : x.e || s, t0, t1: midnight ? '00:00' : x.t1 || (t0 ? plusMin(t0, 60) : ''), loc: x.loc || '', memo: x.memo || '' };
  const d = dialog(`<form method="dialog"><header><h2>${old ? '네이버 일정 고치기' : '새 네이버 일정'}</h2><button type="button" class="iconbtn" data-close aria-label="닫기">${icon('x')}</button></header><div class="scroll">
    <label class="fld"><span>제목</span><input name="title" value="${esc(v.title)}" autocomplete="off"></label>
    <div class="grid2"><label class="fld"><span>시작</span><input type="date" name="s" value="${v.s}" required></label><label class="fld"><span>끝</span><input type="date" name="e" value="${v.e}" required></label>
    <label class="fld"><span>시작 시각 (비우면 종일)</span><input type="time" name="t0" value="${v.t0}"></label><label class="fld"><span>끝 시각</span><input type="time" name="t1" value="${v.t1}"></label></div>
    <label class="fld"><span>캘린더</span>${old ? `<input value="${esc(x.cal.name)}" disabled>` : `<select name="cal">${can.map((c) => `<option value="${esc(c.href)}">${esc(c.name)}</option>`).join('')}</select>`}</label>
    <label class="fld"><span>장소</span><input name="loc" value="${esc(v.loc)}" autocomplete="off"></label><label class="fld"><span>메모</span><textarea name="memo" rows="5">${esc(v.memo)}</textarea></label></div>
    <footer><output></output><button class="primary">저장</button></footer></form>`, 'edit');
  const f = $('form', d), el = f.elements; if (!old && pref.ncal && can.some((c) => c.href === pref.ncal)) el.cal.value = pref.ncal; if (!v.title) el.title.focus();
  f.addEventListener('input', () => { d.dataset.dirty = 1; $('output', d).textContent = ''; });
  f.addEventListener('change', (e) => { const n = e.target.name; if (n === 's') { const g = diff(v.s, v.e); v.s = el.s.value || v.s; el.e.value = v.e = add(v.s, g); } if (n === 'e') v.e = el.e.value || v.e; if (n === 't0') { if (!el.t0.value) el.t1.value = ''; else if (!el.t1.value || el.t1.value <= el.t0.value) el.t1.value = plusMin(el.t0.value, 60); } });
  f.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); f.requestSubmit(); } });
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); const say = (m) => { $('output', d).textContent = m; }; const n = { title: el.title.value.trim(), s: el.s.value, e: el.e.value, t0: el.t0.value, t1: el.t1.value || (el.t0.value ? plusMin(el.t0.value, 60) : ''), loc: el.loc.value.trim(), memo: el.memo.value.trim() };
    if (!n.t0) n.t1 = ''; if (!n.title) { el.title.focus(); return say('제목을 적어 주세요.'); } if (n.e < n.s || (n.t0 && n.e === n.s && n.t1 < n.t0)) return say('끝이 시작보다 빠릅니다.');
    const b = $('.primary', d); say('네이버에 저장하는 중입니다.'); b.disabled = true;
    try {
      if (old) { const p = {}; for (const k of ['title', 'loc']) if (n[k] !== v0[k]) p[k] = n[k]; if (n.memo !== v0.memo.trim()) p.memo = n.memo; if (['s', 'e', 't0', 't1'].some((k) => n[k] !== v0[k])) Object.assign(p, { s: n.s, e: n.e, t0: n.t0, t1: n.t1 }); if (Object.keys(p).length) await nv.update(old.href, p); }
      else { savePref({ ncal: el.cal.value }); await nv.create(el.cal.value, n, uid); }
      d.close(); st.day = n.s; aim = true; render(); toast(old ? '네이버 캘린더에서 고쳤습니다.' : '네이버 캘린더에 등록했습니다.');
    } catch (x2) { b.disabled = false; say(x2.message); if (['conflict', 'gone'].includes(x2.code)) { d.close(); toast(x2.message, '', null, 9000); } }
  });
  const v0 = { ...v };
}
export function openSearch() {
  if (!linked()) return toast('먼저 네이버 캘린더를 연결해 주세요.');
  const d = dialog(`<div class="find"><header>${icon('search')}<input id="nq" placeholder="네이버 일정 찾기: 제목, 장소, 메모" aria-label="찾기" autocomplete="off"><button type="button" class="iconbtn" data-close aria-label="닫기">${icon('x')}</button></header></div><div class="scroll" id="nres"></div>`);
  const draw = () => { const q = $('#nq', d).value, l = nv.find(q), wide = N.from <= '2000-01-01'; $('#nres', d).innerHTML = `${q.trim() ? `<p class="sub">${l.length}건 · ${N.from.slice(0, 4)}~${N.to.slice(0, 4)}년</p>${l.slice(0, 200).map((v) => card(v, 1)).join('')}` : '<p class="sub">찾을 말을 적어 주세요.</p>'}${wide || N.demo ? '' : '<button type="button" class="wide" data-allyears>예전 일정까지 모두 찾기</button>'}`; };
  draw(); $('#nq', d).addEventListener('input', draw);
  d.addEventListener('click', async (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.tick) { const p = toggle(b.dataset.tick); draw(); await p; if (d.isConnected) draw(); return; } if (b.dataset.k) return openDetail(b.dataset.k); if ('allyears' in b.dataset) { b.textContent = '네이버에서 불러오는 중입니다.'; if (await busy(b, () => nv.cover('2000-01-01', N.to)) || d.isConnected) draw(); } });
}
function calMenu(btn) {
  $('#nmenu')?.remove(); const m = document.createElement('div'); m.id = 'nmenu'; m.className = 'menu'; m.popover = 'auto';
  m.innerHTML = `<h4>보일 캘린더</h4>${N.cals.map((c) => `<label class="check"><input type="checkbox" value="${esc(c.href)}" ${shown(c) ? 'checked' : ''}><i class="dot" style="background:${esc(c.color)}"></i>${esc(c.name)}${c.ro ? ' <small>보기 전용</small>' : ''}</label>`).join('')}${N.demo ? '' : '<h4>다른 기기에서 쓰기</h4><p class="sub">연결 코드를 복사해 그 기기의 네이버 탭에 붙여 넣습니다. 코드를 가진 사람은 네이버 일정을 볼 수 있으니 본인에게만 보내세요.</p><div class="row"><button type="button" data-code>연결 코드 복사</button><button type="button" class="danger" data-cut>연결 끊기</button></div>'}`;
  document.body.append(m); m.onchange = (e) => nv.toggleCal(e.target.value);
  m.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if ('code' in b.dataset) return copy(nv.linkCode(), '연결 코드를 복사했습니다.'); if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = '한 번 더 누르면 끊기'; return; } m.remove(); nv.disconnect(); toast('이 기기에서 연결을 끊었습니다. 네이버 일정은 그대로입니다.'); };
  m.showPopover(); const r = btn.getBoundingClientRect(); m.style.top = r.bottom + 6 + 'px'; m.style.left = Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8)) + 'px';
}

// ---------- 연결 안내 ----------
const copy = (t, msg) => navigator.clipboard.writeText(t).then(() => toast(msg), () => { const d = dialog(`<header><h2>복사할 글</h2><button type="button" class="iconbtn" data-close aria-label="닫기">${icon('x')}</button></header><div class="scroll"><textarea rows="4" readonly>${esc(t)}</textarea></div>`); $('textarea', d).select(); });
const DEPLOY = 'https://deploy.workers.cloudflare.com/?url=https://github.com/todayplus/work-calendar/tree/main/relay';
function setup(root) {
  root.innerHTML = `<div class="nset"><div class="nsetin"><h2>네이버 캘린더 연결</h2><p class="sub">네이버는 웹앱이 일정을 바로 읽지 못하게 되어 있어, 본인 Cloudflare 계정(무료)에 작은 중계 서버를 하나 둡니다. 처음 한 번이고 PC에서 하는 편이 쉽습니다.</p>
    <ol><li><h3>네이버 애플리케이션 비밀번호 만들기</h3><p>네이버 <b>내정보 → 보안설정 → 2단계 인증 관리</b>에서 애플리케이션 비밀번호를 만듭니다. 로그인 비밀번호는 쓰지 않습니다.</p><a class="btn" href="https://nid.naver.com/user2/help/myInfoV2?m=viewSecurity" target="_blank" rel="noopener">네이버 보안설정 열기</a></li>
    <li><h3>연결 키 복사하기</h3><p>이 앱과 중계 서버만 아는 열쇠입니다. 다음 단계의 <code>APP_KEY</code> 칸에 넣습니다.</p><button type="button" data-key>${icon('copy')}연결 키 복사</button></li>
    <li><h3>중계 서버 만들기</h3><p>Cloudflare에 로그인하고 GitHub를 연결한 뒤 세 칸을 채우고 배포합니다.</p><ul><li><code>NAVER_ID</code> 네이버 아이디</li><li><code>NAVER_PW</code> 1번에서 만든 애플리케이션 비밀번호</li><li><code>APP_KEY</code> 2번에서 복사한 연결 키</li></ul><a class="btn primary" href="${DEPLOY}" target="_blank" rel="noopener">Cloudflare에서 만들기</a></li>
    <li><h3>주소 붙여 넣기</h3><p>배포가 끝나면 나오는 <code>https://….workers.dev</code> 주소를 넣습니다.</p><form data-f="url" class="row"><input name="v" placeholder="https://naver-relay.….workers.dev" value="${esc(N.cfg.url || '')}" autocomplete="off" inputmode="url" aria-label="중계 서버 주소"><button class="primary">연결 확인</button></form><output></output></li></ol>
    <section><h3>다른 기기에서 이미 연결했다면</h3><p>그 기기의 네이버 탭 <b>캘린더 → 연결 코드 복사</b>로 얻은 코드를 넣으면 위 단계 없이 끝납니다.</p><form data-f="code" class="row"><input name="v" type="password" placeholder="naver.…" autocomplete="off" aria-label="연결 코드"><button>연결</button></form><output></output></section></div></div>`;
}
async function onConnect(f) {
  const out = f.nextElementSibling, b = $('button', f), v = f.elements.v.value; let c;
  if (f.dataset.f === 'code') { c = nv.readCode(v); if (!c) { out.textContent = '연결 코드가 아닙니다. 다시 복사해 주세요.'; return; } } else { const url = nv.cleanUrl(v); if (!url) { out.textContent = 'https://로 시작하는 주소를 넣어 주세요.'; return; } c = { url, key: nv.appKey() }; }
  b.disabled = true; out.textContent = '확인하는 중입니다.';
  try { const n = await nv.connect(c.url, c.key); $('#naver').innerHTML = ''; aim = true; render(); toast(`네이버 캘린더 ${n}개를 연결했습니다.`); } catch (e) { out.textContent = e.message; b.disabled = false; }
}

export function bind() {
  const root = $('#naver'); nv.onNaver(() => { if (!linked() && !$('.nset', root)) root.innerHTML = ''; render(); });
  root.addEventListener('submit', (e) => { const f = e.target.closest('[data-f]'); if (f) { e.preventDefault(); onConnect(f); } });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button,.cell'); if (!b) return; const x = b.dataset;
    if ('key' in x) return copy(nv.appKey(), '연결 키를 복사했습니다. APP_KEY 칸에 붙여 넣으세요.');
    if (x.tick) return toggle(x.tick);
    if (x.k) { if (view() === 'month' && innerWidth < 760 && b.classList.contains('chipmain')) return select(b.closest('.cell').dataset.d); return openDetail(x.k); }
    if (x.go !== undefined) return go(+x.go); if (x.view) return setView(x.view); if (x.hour) return openEdit({ s: x.on, t0: x.hour }); if (x.add) return openEdit({ s: x.add }); if (x.more) return select(x.more);
    if ('sync' in x) { if (N.demo) return toast('예시 화면입니다.'); return nv.refresh(true).then(() => toast(N.error || '네이버 일정을 새로 받았습니다.'), (er) => toast(er.message, '', null, 9000)); }
    if ('cals' in x) return calMenu(b); if ('morelist' in x) { listTo += 60; aim = true; const y = $('.stage', root).scrollTop; render(); $('.stage', root).scrollTop = y; return; } if (x.d) return select(x.d);
  });
  root.addEventListener('dblclick', (e) => { const c = e.target.closest('.cell'); if (c && !e.target.closest('button')) openEdit({ s: c.dataset.d }); });
  root.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.classList.contains('cell')) select(e.target.dataset.d); });
  root.addEventListener('change', (e) => { if (e.target.closest('.bar') && e.target.type === 'date' && e.target.value) { st.day = e.target.value; aim = true; render(); } });
  bindSplit(root, 'wkNaver'); let drag = null;
  root.addEventListener('dragstart', (e) => { const c = e.target.closest?.('.chip,.ws'); if (!c) return; drag = grab(e, c); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', c.title); c.classList.add('dragging'); });
  root.addEventListener('dragend', () => { drag = null; $$('.ghost', root).forEach((x) => x.remove()); $$('.dragging,.over', root).forEach((x) => x.classList.remove('dragging', 'over')); });
  root.addEventListener('dragover', (e) => { const dv = drag && byDay().ev.get(drag.k); if (dv && hover(e, dv, drag)) { e.preventDefault(); $$('.over', root).forEach((x) => x.classList.remove('over')); return; } const c = drag && e.target.closest('.cell'); if (!c) return; e.preventDefault(); if (!c.classList.contains('over')) { $$('.over', root).forEach((x) => x.classList.remove('over')); c.classList.add('over'); } });
  root.addEventListener('drop', (e) => {
    const c = drag && e.target.closest('.cell,.tcol'); if (!c) return; e.preventDefault(); const v = byDay().ev.get(drag.k), n = v && diff(drag.from, c.dataset.d); if (!v) return;
    const was = span(v), to = (c.matches('.tcol') ? landing(e, v, drag) : drag.ws ? { s: c.dataset.d, e: c.dataset.d, t0: '', t1: '' } : null) || { ...was, s: add(was.s, n), e: add(was.e, n) }; if (Object.keys(was).every((k) => was[k] === to[k])) return; toast('네이버에 저장하는 중입니다.');
    nv.update(v.href, to).then(() => toast(`${short(to.s)}${to.t0 !== was.t0 ? (to.t0 ? ' ' + to.t0 : ' 종일') : ''}로 옮겼습니다.`, '실행취소', () => nv.update(v.href, was).catch((er) => toast(er.message))), (er) => toast(er.message, '', null, 9000));
  });
  let x0 = null, y0 = 0;
  root.addEventListener('touchstart', (e) => { x0 = e.target.closest('.stage') && view() !== 'list' ? e.touches[0].clientX : null; y0 = e.touches[0].clientY; }, { passive: true });
  root.addEventListener('touchend', (e) => { if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null; if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 2) go(dx < 0 ? 1 : -1); }, { passive: true });
  let t = 0; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(render, 150); });
}
