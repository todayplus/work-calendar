// 일정 상세·작성·일괄 넘기기·검색·목록·설정 대화상자
import { S, create, update, remove, unremove, canEdit, canTick, calOf, saveSettings, changeCalendars, failedOps, pendingOps, resolveOp, connect, sync, resetLocal, fetchCalendars, winFrom, needFar, reach } from './sync.js';
import * as auth from './auth.js';
import { APP_VERSION } from './config.js';
import * as R from './rules.js';
import { today, add, ko, short, dday, diff, plusMin, valid, monthEnd, addMonths } from './dates.js';
import { $, $$, esc, icon, dialog, toast, pref, savePref, ls, tryClose, keepHost, hostOn, popped } from './ui.js';
import { card, tag, nextWork, st as calSt, render as renderCal, rolls, overdue, onDay } from './calendar.js';

// 저장을 누르는 순간 로그인이 끊겨 있으면 그 클릭으로 다시 잇는다(저장은 기기에 먼저 된다).
export const relogin = () => { if (!S.demo && !hostOn() && auth.connected() && !auth.token() && navigator.onLine !== false) connect().then(sync).catch(() => {}); };
export const undoable = (msg, backs) => { relogin(); toast(msg, '실행취소', () => { for (const [k, b] of backs) if (b) update(k, b.patch, b.memo); }); };
export const myTag = () => S.set.staff || (calOf(S.set.work)?.name.match(/^([가-힣]{3})/) || [])[1] || (S.demo ? '홍길동' : '');
const nm = (v) => (v.client && v.client !== v.name ? v.client + ' ' : '') + v.name;
const cut = (s, n = 26) => (s.length > n ? s.slice(0, n) + '…' : s);

export function toggleDone(k) {
  const v = S.view.get(k); if (!v || !canTick(v.cal)) return;
  const to = v.closed ? 'open' : v.type === '등록' && v.cal === S.set.work ? 'reg' : 'done';
  const back = update(k, { summary: R.setStatus(v.summary, to) });
  undoable(`${to === 'open' ? '진행으로 되돌렸습니다' : '완료했습니다'}: ${cut(nm(v))}`, [[k, back]]);
}
export function moveTo(ks, date) {
  const backs = []; let fixed = 0;
  for (const k of ks) { const v = S.view.get(k); if (!v || v.s === date) continue; if (v.type === '기일') fixed++; backs.push([k, update(k, { s: date, e: add(date, diff(v.s, v.e)) })]); }
  if (backs.length) undoable(`${backs.length}건을 ${short(date)}로 옮겼습니다${fixed ? '. [기일]은 제출기일이니 날짜를 확인하세요' : ''}`, backs);
}

// ---------- 상세 ----------
const link = (t) => esc(t).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
export function openDetail(k) {
  const d = dialog('', 'detail');
  let date = today(), editing = false;
  const draw = () => {
    const v = S.view.get(k); if (!v) return d.close();
    const memo = S.memos.get(k) || '', can = canEdit(v.cal), own = v.cal === S.set.work, steps = own && can ? R.nextSteps(v) : [];
    const kin = !own || !v.code ? [] : [...S.view.values()].filter((x) => x.k !== k && x.work && (x.code === v.code || x.refs.includes(v.code) || v.refs.includes(x.code))).sort((a, b) => a.s.localeCompare(b.s));
    d.innerHTML = `<header>${tag(v)}<span class="sp">${v.tags.filter((x, i, a) => x && x !== v.badge && a.indexOf(x) === i).map(R.tagName).map(esc).join(' · ')}</span>${v.link ? `<a class="iconbtn" href="${esc(v.link)}" target="_blank" rel="noopener" title="구글 캘린더에서 열기" aria-label="구글 캘린더에서 열기">${icon('out')}</a>` : ''}<button type="button" class="iconbtn" data-close aria-label="닫기">${icon('x')}</button></header>
    <div class="scroll">
      <h2>${esc(v.work ? v.name : v.title)}</h2>
      <p class="sub">${[v.client !== v.name && v.client, v.code, v.app].filter(Boolean).map(esc).join(' · ')}</p>
      <p class="when">${v.s.slice(0, 4) !== today().slice(0, 4) ? `${v.s.slice(0, 4)}년 ` : ''}${ko(v.s)}${v.e !== v.s ? ' ~ ' + ko(v.e) : ''}${v.t0 ? ` ${v.t0}~${v.t1}` : ''}${v.loc ? ` · ${esc(v.loc)}` : ''}${v.due && v.type !== '기일' ? ` · 기한 ${ko(v.due)} <b class="due${!v.closed && diff(today(), v.due) <= 7 ? ' hot' : ''}">${dday(v.due)}</b>` : v.type === '기일' && !v.closed ? ` <b class="due${diff(today(), v.s) <= 7 ? ' hot' : ''}">${dday(v.s)}</b>` : ''}</p>
      ${canTick(v.cal) ? `<div class="seg" role="group" aria-label="상태">${Object.entries(R.STATUS).filter(([s]) => (own && v.work) || s === 'open' || s === 'done').map(([s, x]) => `<button type="button" data-st="${s}" aria-pressed="${v.status === s}">${x.label}</button>`).join('')}</div>` : ''}
      ${can ? `<div class="row move"><span>날짜 옮기기</span><button type="button" data-mv="${today()}">오늘</button><button type="button" data-mv="${add(today(), 1)}">내일</button><button type="button" data-mv="${nextWork(today())}">다음 근무일</button><button type="button" data-mv="${add(v.s, 7)}">1주 뒤</button><input type="date" data-mvd value="${v.s}" aria-label="날짜 고르기"></div>` : ''}
      ${own && v.work ? `<div class="row" style="margin-top:8px"><button type="button" data-order>${icon('doc')}업무 지시서 PDF</button></div>` : ''}
      ${can && own ? `<section class="log"><h3>경과 기록</h3><div class="chips">${(R.PHRASES[v.type] || []).map((p) => `<button type="button" data-ph="${esc(p)}">${esc(p)}</button>`).join('')}</div>
        <div class="row"><input type="date" id="logD" value="${date}" aria-label="경과 날짜"><input id="logT" placeholder="예: 초안송부" aria-label="경과 내용"></div>
        <div class="row end"><button type="button" data-log="">메모에 기록</button>${v.closed ? '' : `<button type="button" class="primary" data-log="done">기록하고 완료</button>`}</div></section>` : ''}
      ${steps.length ? `<section><h3>다음 단계 일정 만들기</h3><div class="row">${steps.map((s, i) => `<button type="button" data-next="${i}">${icon('plus')}${esc(R.tagName(s.label))}</button>`).join('')}</div></section>` : ''}
      <section><h3>메모 ${can && !editing ? '<button type="button" class="textbtn" data-memo>고치기</button>' : ''}</h3>${editing ? `<textarea id="memoT" rows="14">${esc(memo)}</textarea><div class="row end"><button type="button" data-memox>취소</button><button type="button" class="primary" data-memos>메모 저장</button></div>` : `<div class="memo">${memo ? link(memo) : '<span class="empty">메모가 없습니다.</span>'}</div>`}</section>
      ${kin.length ? `<section><h3>같은 사건 일정 ${kin.length}건</h3><ul class="kin">${kin.map((x) => `<li><button type="button" data-kin="${esc(x.k)}"><span>${x.s.slice(2).replace(/-/g, '.')}</span>${tag(x)}<span class="kst">${R.STATUS[x.status].label}</span><span class="kn">${esc(x.code === v.code ? x.tags.join(' · ') || x.name : x.code + ' ' + x.name)}</span></button></li>`).join('')}</ul></section>` : ''}
    </div>
    <footer>${can ? `<button type="button" class="danger" data-del>${icon('trash')}삭제</button><span class="grow"></span><button type="button" data-dup>${icon('copy')}복제</button><button type="button" class="primary" data-edit>${icon('edit')}고치기</button>` : `<span class="grow">${esc(calOf(v.cal)?.name || '')} · 보기 전용</span>`}</footer>`;
  };
  draw();
  d.addEventListener('input', (e) => { if (e.target.id === 'memoT') d.dataset.dirty = 1; if (e.target.id === 'logD') date = e.target.value || date; });
  d.addEventListener('change', (e) => { if ('mvd' in e.target.dataset && valid(e.target.value)) { moveTo([k], e.target.value); draw(); } });
  d.addEventListener('keydown', (e) => { if (e.target.id === 'logT' && e.key === 'Enter' && !e.isComposing) { e.preventDefault(); $('[data-log=""]', d).click(); } });
  d.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const x = b.dataset, v = S.view.get(k); if (!v) return;
    if (x.st) { const back = update(k, { summary: R.setStatus(v.summary, x.st) }); if (back) undoable(`상태: ${R.STATUS[x.st].label}`, [[k, back]]); draw(); }
    else if (x.mv) { moveTo([k], x.mv); draw(); }
    else if (x.ph) { const i = $('#logT', d); i.value = i.value ? `${i.value}, ${x.ph}` : x.ph; i.focus(); const p = i.value.search(/\((?:TO|FROM) \)/); if (p >= 0) { const q = i.value.indexOf(')', p); i.setSelectionRange(q, q); } }
    else if ('log' in x) {
      const t = $('#logT', d).value.trim(); if (!t && !x.log) { $('#logT', d).focus(); return toast('기록할 내용을 적어 주세요.'); }
      const back = update(k, x.log ? { summary: R.setStatus(v.summary, v.type === '등록' ? 'reg' : 'done') } : {}, t ? { append: [R.logLine(date, t)] } : undefined);
      if (back) undoable(x.log ? `완료했습니다: ${cut(nm(v))}` : '메모에 기록했습니다', [[k, back]]); draw();
    } else if ('order' in x) { d.close(); openOrder(k); }
    else if ('memo' in x) { editing = true; draw(); $('#memoT', d).focus(); }
    else if ('memox' in x) { editing = false; delete d.dataset.dirty; draw(); }
    else if ('memos' in x) { const back = update(k, {}, { text: $('#memoT', d).value }); editing = false; delete d.dataset.dirty; if (back) undoable('메모를 저장했습니다', [[k, back]]); draw(); }
    else if (x.next) {
      const s = R.nextSteps(v)[+x.next]; d.close();
      const ref = s.main ? R.setDue(v.body.replace(v.code, '').replace(/^_/, '') + `[${v.code}]`, add(addMonths(v.done || v.s, 12), 0)) : v.body;
      openEdit({ s: s.typeTag === '기일' || s.typeTag === '등록' ? today() : nextWork(today()), typeTag: s.typeTag, tags: s.tags, body: ref, status: s.status || 'open', memo: S.memos.get(k) || '', note: s.main ? '기한은 임시출원 일정의 완료일에서 1년 뒤로 계산했습니다. 출원번호통지서의 출원일로 확인하세요.' : s.typeTag === '기일' ? '날짜에 통지서의 제출기일을 넣으세요.' : '' });
    } else if (x.kin) { d.close(); openDetail(x.kin); }
    else if ('edit' in x) { d.close(); openEdit({ k }); }
    else if ('dup' in x) { d.close(); openEdit({ ...v, k: '', memo: S.memos.get(k) || '', status: 'open' }); }
    else if ('del' in x) { d.close(); const op = remove(k); relogin(); toast(`삭제했습니다: ${cut(v.work ? nm(v) : v.title)}`, '실행취소', () => unremove(op)); }
  });
}

// ---------- 작성·수정 ----------
const REM = [['', '알림 없음'], ['default', '캘린더 기본 알림'], ['a1', '하루 전 오전 9시'], ['a731', '7일·3일·1일 전 오전 9시'], ['t10', '10분 전'], ['t60', '1시간 전']];
const REMV = { '': [], default: 'default', a1: [900], a731: [9540, 3780, 900], t10: [10], t60: [60] };
export function openEdit(init = {}) {
  const old = init.k ? S.view.get(init.k) : null, src = old || init;
  const f = {
    typeTag: src.typeTag ?? (src.t0 ? '' : '검토'), tags: [...(src.tags || [])], status: src.status || 'open', body: src.body ?? '', due: '',
    s: src.s || calSt.day, e: src.e || src.s || calSt.day, t0: src.t0 || '', t1: src.t1 || (src.t0 ? plusMin(src.t0, 60) : ''), loc: src.loc || '', color: src.color || '',
    cal: src.cal || S.set.work, memo: old ? S.memos.get(old.k) || '' : init.memo || '', rem: '',
  };
  if (old && !old.work && !old.typeTag) { f.typeTag = ''; }
  const staff = old ? old.staff : myTag(), base = f.s;
  const remKey = () => { const j = JSON.stringify(src.rem ?? []); return Object.keys(REMV).find((q) => JSON.stringify(REMV[q]) === j) ?? 'keep'; };
  f.rem = old ? remKey() : f.t0 ? 'default' : '';
  const cals = S.cals.filter((c) => ['owner', 'writer'].includes(c.role) && (c.id === S.set.work || S.set.show.includes(c.id)));
  const mine = () => f.cal === S.set.work;
  const untouched = () => old && f.typeTag === old.typeTag && f.status === old.status && f.tags.join() === old.tags.join();
  const title = () => {
    if (!mine() || (!f.typeTag && !(old && old.work))) return (f.status !== 'open' ? `[${R.STATUS[f.status].tag}]` : '') + f.body.trim();
    if (untouched()) return R.parseTitle(old.summary).prefix + f.body.trim();
    return R.composeTitle({ ...f, staff });
  };
  const d = dialog(`<form method="dialog"><header><h2>${old ? '일정 고치기' : '새 일정'}</h2>${old ? '' : '<button type="button" class="textbtn" id="ePdf">통지서 PDF로 등록</button>'}<button type="button" class="iconbtn" data-close aria-label="닫기">${icon('x')}</button></header>
  <div class="scroll">
    ${init.note ? `<p class="note">${esc(init.note)}</p>` : ''}
    <div class="only-work"><h3>유형 <button type="button" class="textbtn" id="eMan">태그 추가·수정</button></h3><div class="chips" id="eType"></div>
    <div id="eTags"></div></div>
    <label class="fld combo"><span>내용</span><textarea id="eBody" rows="2" enterkeyhint="done"></textarea><div id="eSug" hidden></div></label>
    <div class="grid2">
      <label class="fld"><span>날짜</span><input type="date" id="eS" required></label>
      <label class="fld" id="eEw"><span>끝나는 날</span><input type="date" id="eE"></label>
      <label class="fld work"><span>기한 (~) 제목에 붙임</span><input type="date" id="eDue"></label>
      <label class="fld"><span>시작 시각 (비우면 종일)</span><input type="time" id="eT0" step="300"></label>
      <label class="fld timed"><span>끝 시각</span><input type="time" id="eT1" step="300"></label>
      <label class="fld"><span>알림</span><select id="eRem">${REM.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}${f.rem === 'keep' ? '<option value="keep">지금 설정 유지</option>' : ''}</select></label>
      ${old ? '' : `<label class="fld"><span>반복</span><select id="eRep"><option value="">안 함</option><option value="WEEKLY">매주</option><option value="MONTHLY">매월</option><option value="YEARLY">매년</option></select></label>`}
      ${old || cals.length < 2 ? '' : `<label class="fld"><span>캘린더</span><select id="eCal">${cals.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></label>`}
      <label class="fld timed"><span>장소</span><input id="eLoc"></label>
    </div>
    ${old?.rec ? '<p class="note">반복 일정입니다. 이 회차만 바뀝니다.</p>' : ''}
    <label class="fld"><span>메모 <button type="button" class="textbtn" id="eHead">사건 머리말 넣기</button><button type="button" class="textbtn" id="eToday">오늘 날짜 줄</button></span><textarea id="eMemo" rows="7"></textarea></label>
  </div>
  <footer><output id="eOut"></output><button class="primary" value="save">저장</button></footer></form>`, 'edit');
  const g = (id) => $('#' + id, d);
  g('eBody').value = f.body; g('eS').value = f.s; g('eE').value = f.e; g('eT0').value = f.t0; g('eT1').value = f.t1; g('eRem').value = f.rem; g('eLoc').value = f.loc; g('eMemo').value = f.memo; g('eDue').value = R.dueOf(f.body, base);
  if (g('eCal')) g('eCal').value = f.cal;
  // 숨긴 태그라도 이 일정에 이미 붙어 있으면 보여 준다
  const chips = () => {
    g('eType').innerHTML = ['', ...R.TYPE_TAGS, ...(f.typeTag && !R.TYPE_TAGS.includes(f.typeTag) ? [f.typeTag] : [])].map((t) => `<button type="button" data-t="${esc(t)}">${t ? esc(R.tagName(t)) : '미팅·통화'}</button>`).join('');
    const listed = new Set(R.DETAILS.flatMap((x) => x.tags)), rest = f.tags.filter((t) => !listed.has(t));
    g('eTags').innerHTML = [...R.DETAILS, ...(rest.length ? [{ label: '그 밖', tags: rest }] : [])].map((x) => `<div class="chips"><span>${x.label}</span>${x.tags.map((t) => `<button type="button" data-g="${esc(t)}">${esc(R.tagName(t))}</button>`).join('')}</div>`).join('');
  };
  chips();
  let remTouched = !!old;
  const paint = () => {
    const work = mine();
    $('.only-work', d).hidden = !work; $('#eTags', d).hidden = !f.typeTag; $('.fld.work', d).hidden = !work || !f.typeTag || f.typeTag === '기일';
    g('eHead').hidden = !(f.typeTag === '기일' || f.typeTag === 'OA검토');
    for (const b of $$('[data-t]', d)) b.setAttribute('aria-pressed', b.dataset.t === f.typeTag);
    for (const b of $$('[data-g]', d)) b.setAttribute('aria-pressed', f.tags.includes(b.dataset.g));
    for (const x of $$('.timed', d)) x.hidden = !f.t0;
    g('eBody').placeholder = work && f.typeTag ? '사건번호_고객사(담당자)_건명' : '예: 가온테크 방문';
    g('eOut').textContent = title() || '제목이 여기에 만들어집니다';
    if (!remTouched) g('eRem').value = f.rem = f.t0 ? 'default' : '';
  };
  // 전에 쓴 사건을 골라 본문·태그·메모를 이어받는다
  const sug = g('eSug'); let hits = [];
  const suggest = () => {
    const q = f.body.toLowerCase().split(/\s+/).filter(Boolean); hits = [];
    if (mine() && f.typeTag && q.length && f.body.length > 1) {
      const seen = new Set();
      for (const v of [...S.view.values()].filter((v) => v.work && v.cal === S.set.work && q.every((w) => v.body.toLowerCase().includes(w))).sort((a, b) => b.s.localeCompare(a.s))) { if (v.body === f.body || seen.has(v.body)) continue; seen.add(v.body); hits.push(v); if (hits.length === 6) break; }
    }
    sug.hidden = !hits.length; sug.innerHTML = hits.map((v, i) => `<button type="button" data-hit="${i}">${tag(v)}<span>${esc(v.body)}</span></button>`).join('');
  };
  d.addEventListener('input', (e) => {
    d.dataset.dirty = 1; const t = e.target;
    if (t.id === 'eBody') { f.body = t.value.replace(/\n/g, ' '); g('eDue').value = R.dueOf(f.body, base); suggest(); }
    if (t.id === 'eDue') { f.body = R.setDue(f.body, valid(t.value) ? t.value : ''); g('eBody').value = f.body; }
    if (t.id === 'eS' && valid(t.value)) { const n = diff(f.s, f.e); f.s = t.value; f.e = add(f.s, Math.max(0, n)); g('eE').value = f.e; }
    if (t.id === 'eE' && valid(t.value)) f.e = t.value < f.s ? f.s : t.value;
    if (t.id === 'eT0') { const len = f.t0 && f.t1 ? (+f.t1.slice(0, 2) * 60 + +f.t1.slice(3)) - (+f.t0.slice(0, 2) * 60 + +f.t0.slice(3)) : 60; f.t0 = t.value; f.t1 = f.t0 ? plusMin(f.t0, len > 0 ? len : 60) : ''; g('eT1').value = f.t1; }
    if (t.id === 'eT1') f.t1 = t.value;
    if (t.id === 'eRem') { f.rem = t.value; remTouched = true; }
    if (t.id === 'eLoc') f.loc = t.value; if (t.id === 'eMemo') f.memo = t.value;
    if (t.id === 'eCal') { f.cal = t.value; if (!mine()) f.typeTag = ''; }
    paint();
  });
  d.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
    if (x.t !== undefined) { f.typeTag = x.t; if (!x.t) f.tags = []; if (x.t === '등록') f.status = 'reg'; else if (f.status === 'reg') f.status = 'open'; d.dataset.dirty = 1; paint(); }
    else if (x.g) { f.tags = f.tags.includes(x.g) ? f.tags.filter((t) => t !== x.g) : [...f.tags, x.g]; d.dataset.dirty = 1; paint(); }
    else if (x.hit) { const v = hits[+x.hit]; f.body = v.body; g('eBody').value = v.body; for (const t of v.tags) if (['디자인', '상표', '공동'].includes(t) && !f.tags.includes(t)) f.tags.push(t); if (!f.memo.trim()) { f.memo = S.memos.get(v.k) || ''; g('eMemo').value = f.memo; } g('eDue').value = R.dueOf(f.body, base); hits = []; sug.hidden = true; paint(); }
    else if (b.id === 'ePdf') { d.close(); pickNotice(); }
    else if (b.id === 'eMan') openTags(() => { chips(); paint(); });
    else if (b.id === 'eHead') { const h = R.MEMO_HEAD[f.tags.includes('디자인') ? '디자인기일' : '기일']; f.memo = h + (f.memo.trim() ? '\n\n' + f.memo : ''); g('eMemo').value = f.memo; g('eMemo').focus(); }
    else if (b.id === 'eToday') { f.memo = R.appendText(f.memo, [R.logLine(today(), '')]) + ' '; const m = g('eMemo'); m.value = f.memo; m.focus(); m.setSelectionRange(f.memo.length, f.memo.length); }
  });
  const save = () => {
    if (!f.body.trim()) { toast('내용을 적어 주세요.'); return g('eBody').focus(); }
    if (!valid(f.s)) { toast('날짜를 확인해 주세요.'); return g('eS').focus(); }
    if (f.t0 && f.s === f.e && f.t1 <= f.t0) { toast('끝 시각이 시작보다 늦어야 합니다.'); return g('eT1').focus(); }
    const prefixType = f.typeTag;
    const p = { summary: title(), s: f.s, e: f.e, t0: f.t0, t1: f.t0 ? f.t1 : '', loc: f.loc.trim() };
    if (f.rem !== 'keep') p.rem = REMV[f.rem];
    // 규칙 색은 유형·상태가 바뀔 때만 맞춘다. 직접 칠한 색은 두기.
    const rule = mine() ? R.colorFor(prefixType, f.status) : '';
    if (!old || (rule !== R.colorFor(old.typeTag, old.status) && old.color === R.colorFor(old.typeTag, old.status))) p.color = rule || (old ? '' : '');
    if (old) { const back = update(old.k, p, f.memo.trimEnd() !== (S.memos.get(old.k) || '').trimEnd() ? { text: f.memo } : undefined); d.close(); if (back) undoable('저장했습니다', [[old.k, back]]); }
    else {
      const k = create(f.cal, p, f.memo, g('eRep')?.value || ''); d.close(); relogin();
      calSt.day = f.s; renderCal(); toast(`${short(f.s)}에 등록했습니다: ${cut(p.summary, 30)}`, '열기', () => S.view.has(k) && openDetail(k));
    }
  };
  $('form', d).addEventListener('submit', (e) => { e.preventDefault(); save(); });
  d.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); save(); }
    if (e.target.id === 'eBody' && e.key === 'Enter' && !e.isComposing && !e.ctrlKey && !e.metaKey) e.preventDefault();
  });
  paint(); g('eBody').focus();
}

// 무거운 기능은 쓸 때만 불러온다.
const docs = (f, ...a) => import('./docs.js').then((m) => m[f](...a)).catch((e) => toast(navigator.onLine === false ? '이 기능은 처음 한 번 인터넷 연결이 필요합니다.' : `열지 못했습니다: ${e.message}`));
const chooseNotice = (then, doc = document) => { const i = Object.assign(doc.createElement('input'), { type: 'file', accept: 'application/pdf,.pdf', multiple: true }); i.onchange = () => { if (i.files.length) { then?.(); openNotices([...i.files]); } }; i.click(); };
/** 통지서 등록: 마우스를 쓰는 기기에서는 끌어다 놓는 칸을 먼저 연다(놓는 처리는 app.js). 휴대폰은 바로 파일 고르기. */
export function pickNotice() {
  if (popped(true)) return toast('꺼낸 창에 통지서 등록이 열려 있습니다.');
  if (!matchMedia('(hover:hover) and (pointer:fine)').matches) return chooseNotice();
  const d = dialog(`<header><h2>통지서 등록</h2><button type="button" class="iconbtn" data-close aria-label="닫기">${icon('x')}</button></header>
    <div class="scroll"><button type="button" class="dropzone" autofocus>${icon('doc')}<b>통지서 PDF를 여기에 끌어다 놓으세요</b><span>또는 눌러서 파일 고르기</span></button><p class="sub">여러 개를 한 번에 넣을 수 있습니다. 읽은 내용을 확인한 뒤에 등록됩니다. 파일은 이 기기 안에서만 읽습니다. 우선심사결정서·등록결정서를 넣으면 그 사건 메모에 경과로 적습니다.</p></div>`, 'dropdlg', true);
  $('.dropzone', d).onclick = () => chooseNotice(() => { keepHost(true); d.close(); }, d.ownerDocument); // 꺼낸 창에서 누르면 그 창에서 파일을 고른다
}
export const openNotices = (files) => docs('notices', files);
export const openWeekly = () => docs('weekly');
export const openOrder = (k) => docs('order', k);
export const openTags = (after) => import('./tags.js').then((m) => m.openTags(after)).catch((e) => toast(e.message));

// ---------- 미완료 넘기기 ----------
export function openRoll(from) {
  const past = from === 'past';
  const list = (past ? overdue() : rolls(onDay(from))).sort((a, b) => a.s.localeCompare(b.s) || a.ti - b.ti);
  const nx = nextWork(past || from < today() ? add(today(), -1) : from);
  const d = dialog(`<form method="dialog"><header><h2>${past ? '밀린 일' : short(from) + ' 미완료'} 넘기기</h2><button type="button" class="iconbtn" data-close aria-label="닫기">${icon('x')}</button></header>
  <div class="scroll"><p class="sub">완료 표시가 없는 업무 일정입니다. [기일]은 제출기일이라 여기서 빼 두었습니다.</p>
  <div class="row"><label class="check"><input type="checkbox" id="rAll" checked> 모두 고르기</label></div>
  <ul class="roll">${list.map((v) => `<li><label><input type="checkbox" name="r" value="${esc(v.k)}" checked><span>${tag(v)} ${past ? `<small>${short(v.s)}</small> ` : ''}${esc(nm(v))}${v.due ? ` <small class="due">${dday(v.due)}</small>` : ''}</span></label></li>`).join('') || '<li class="empty">넘길 일정이 없습니다.</li>'}</ul></div>
  <footer><label class="fld inline"><span>옮길 날</span><input type="date" id="rD" value="${nx}"></label><span class="grow"></span><button class="primary" id="rGo"></button></footer></form>`, 'edit');
  const sel = () => $$('[name=r]:checked', d).map((x) => x.value);
  const paint = () => { const n = sel().length; $('#rGo', d).textContent = `${n}건 옮기기`; $('#rGo', d).disabled = !n; $('#rAll', d).checked = n === list.length; };
  d.addEventListener('change', (e) => { if (e.target.id === 'rAll') $$('[name=r]', d).forEach((x) => (x.checked = e.target.checked)); paint(); });
  $('form', d).addEventListener('submit', (e) => { e.preventDefault(); const t = $('#rD', d).value; if (!valid(t)) return; const ks = sel(); d.close(); moveTo(ks, t); });
  paint();
}

// ---------- 검색·목록 ----------
export function openList(title, list) {
  const d = dialog(`<header><h2>${esc(title)} <small>${list.length}건</small></h2><button type="button" class="iconbtn" data-close aria-label="닫기">${icon('x')}</button></header><div class="scroll cards">${list.slice(0, 300).map((v) => card(v, { date: true })).join('') || '<p class="empty">해당하는 일정이 없습니다.</p>'}${list.length > 300 ? '<p class="empty">앞의 300건만 보여 줍니다.</p>' : ''}</div>`, 'detail');
  d.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b?.dataset.k) { d.close(); openDetail(b.dataset.k); } if (b?.dataset.tick) { toggleDone(b.dataset.tick); d.close(); } });
}
const SPANS = [['last', '작년부터'], ['3', '3년'], ['5', '5년'], ['all', '전체'], ['pick', '직접 지정']];
export function openSearch() {
  let kind = pref.span || 'last', from = pref.spanFrom || add(addMonths(today(), -36), 0), to = pref.spanTo || today(), max = 100, state = '', count = 0, lost = [];
  const d = dialog(`<header class="find"><input id="q" type="search" placeholder="사건번호, 고객사, 건명, 메모" aria-label="검색어" autocomplete="off"><button type="button" class="iconbtn" data-close aria-label="닫기">${icon('x')}</button></header>
    <div class="span"><div class="seg" role="group" aria-label="검색 기간">${SPANS.map(([k, n]) => `<button type="button" data-span="${k}">${n}</button>`).join('')}</div><div class="row pick"><input type="date" id="qa" value="${from}" aria-label="시작일"><span>~</span><input type="date" id="qb" value="${to}" aria-label="종료일"></div></div>
    <div class="scroll cards" id="qr"></div>`, 'detail');
  const range = () => (kind === 'pick' ? (from <= to ? [from, to] : [to, from]) : [kind === 'all' ? '' : kind === 'last' ? winFrom() : `${today().slice(0, 4) - kind}-01-01`, '']); // 3년 = 3년 전 1월 1일부터
  const dot = (x) => x.split('-').map(Number).join('.'), said = () => { const [a, b] = range(); return a ? `${dot(a)}${b ? ` ~ ${dot(b)}` : '부터'}` : '전체 기간'; };
  const words = () => $('#q', d).value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const note = () => ({ busy: `<p class="note">예전 일정을 구글에서 불러오는 중입니다${count ? ` · ${count.toLocaleString()}건` : ''}. 먼저 찾은 것부터 보입니다.</p>`,
    login: '<p class="note">작년 이전 일정은 구글에 연결해야 찾을 수 있습니다. 지금은 기기에 있는 것만 보입니다. <button type="button" data-far>다시 연결</button></p>',
    off: '<p class="note">인터넷에 연결되지 않아 기기에 있는 일정만 찾았습니다. <button type="button" data-far>다시 시도</button></p>',
    fail: '<p class="note">예전 일정을 다 불러오지 못해 일부만 보입니다. <button type="button" data-far>다시 시도</button></p>' }[state] || (lost.length ? `<p class="note">불러오지 못한 캘린더: ${lost.map(esc).join(', ')}</p>` : ''));
  const draw = () => {
    if (!d.isConnected) return;
    for (const b of $$('[data-span]', d)) b.setAttribute('aria-pressed', b.dataset.span === kind); $('.pick', d).hidden = kind !== 'pick';
    const w = words(), box = $('#qr', d);
    if (!w.length) { box.innerHTML = note() + '<p class="empty">제목과 메모를 함께 찾습니다. 띄어 쓰면 모두 들어 있는 일정만 나옵니다.</p>'; return; }
    const now = today(), hit = [], [a, b] = range();
    for (const v of S.view.values()) {
      if (v.e < a || (b && v.s > b)) continue;
      const t = v.title.toLowerCase(); let score = 0; if (w.every((x) => t.includes(x))) score = 1; else { const m = (S.memos.get(v.k) || '').toLowerCase(); if (!w.every((x) => t.includes(x) || m.includes(x))) continue; } hit.push([score, v]);
    }
    hit.sort((x, y) => y[0] - x[0] || Math.abs(diff(now, x[1].s)) - Math.abs(diff(now, y[1].s)));
    const wider = kind !== 'all' && state !== 'busy' ? '<button type="button" class="wide" data-span="all">전체 기간에서 찾기</button>' : '';
    box.innerHTML = note() + (hit.length ? `<p class="sub">${hit.length.toLocaleString()}건${hit.length > max ? ` 중 ${max}건` : ''} · ${said()}</p>` + hit.slice(0, max).map(([, v]) => card(v, { date: 'y' })).join('') + (hit.length > max ? '<button type="button" class="wide" data-more>100건 더 보기</button>' : wider) : `<p class="empty">${state === 'busy' ? '찾는 중입니다.' : `이 기간에는 찾는 일정이 없습니다. (${said()})`}</p>${wider}`);
  };
  // 고른 기간에 아직 받지 않은 예전 일정이 있으면 구글에서 받아 다시 찾는다.
  let turn = 0;
  const fetchFar = async () => {
    const [a, b] = range(), me = ++turn; lost = []; count = 0;
    if (!needFar(a, b)) { state = ''; return draw(); }
    if (navigator.onLine === false) { state = 'off'; return draw(); }
    if (!auth.token()) { state = 'login'; return draw(); }
    state = 'busy'; draw(); let shown = 0;
    try { const l = await reach(a, b, (n) => { if (me !== turn) return; count = n; if (Date.now() - shown > 400) { shown = Date.now(); const p = $('#qr .note', d); if (p) p.outerHTML = note(); } }); if (me !== turn) return; lost = l; state = ''; }
    catch (e) { if (me !== turn) return; state = e.status === 401 ? 'login' : e.status === 0 ? 'off' : 'fail'; }
    draw();
  };
  let t = 0;
  $('#q', d).addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { max = 100; if (words().length && !state && needFar(...range())) fetchFar(); else draw(); }, 120); });
  d.addEventListener('change', (e) => { if (!/^q[ab]$/.test(e.target.id) || !valid(e.target.value)) return; if (e.target.id === 'qa') from = e.target.value; else to = e.target.value; savePref({ spanFrom: from, spanTo: to }); max = 100; fetchFar(); });
  d.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
    if (x.k) { d.close(); openDetail(x.k); } else if (x.tick) { toggleDone(x.tick); draw(); }
    else if (x.span) { kind = x.span; savePref({ span: kind }); max = 100; fetchFar(); }
    else if ('more' in x) { max += 100; draw(); }
    else if ('far' in x) { if (state === 'login') connect().then(() => { sync(); return fetchFar(); }).catch(() => {}); else fetchFar(); }
  });
  draw(); $('#q', d).focus();
}

// ---------- 저장되지 않은 것 ----------
export function openProblems() {
  const d = dialog('', 'detail');
  const draw = () => {
    const f = failedOps(); if (!f.length) return d.close();
    d.innerHTML = `<header><h2>확인이 필요한 저장 ${f.length}건</h2><button type="button" class="iconbtn" data-close aria-label="닫기">${icon('x')}</button></header><div class="scroll">${f.map((o, i) => `<section><h3>${esc(S.view.get(o.k)?.title || o.keep?.summary || '일정')}</h3><p class="warn">${esc(o.err)}</p>${o.set?.summary ? `<p>내가 바꾼 제목: ${esc(o.set.summary)}</p>` : ''}${o.memo ? `<div class="memo">${esc(o.memo.append ? o.memo.append.join('\n') : o.memo.text)}</div>` : ''}<div class="row"><button type="button" data-f="${i}">내 내용으로 저장</button><button type="button" data-x="${i}">버리고 구글 내용 따르기</button></div></section>`).join('')}</div>`;
  };
  draw();
  d.addEventListener('click', async (e) => { const b = e.target.closest('button'); if (!b) return; const f = failedOps(); if (b.dataset.f) await resolveOp(f[+b.dataset.f], 'force'); if (b.dataset.x) await resolveOp(f[+b.dataset.x], 'drop'); if (b.dataset.f || b.dataset.x) { relogin(); draw(); } });
}

// ---------- 설정 ----------
export async function openSettings() {
  const linked = auth.connected() && !S.demo;
  const groups = (w) => S.cals.map((c) => `<li><label class="check"><input type="checkbox" name="show" value="${esc(c.id)}" ${S.set.show.includes(c.id) ? 'checked' : ''} ${c.id === w ? 'disabled' : ''}><i class="dot" style="background:${esc(c.color)}"></i>${esc(c.name)}${['owner', 'writer'].includes(c.role) ? '' : ' <small>보기 전용</small>'}</label></li>`).join('');
  const d = dialog(`<form method="dialog"><header><h2>설정</h2><button type="button" class="iconbtn" data-close aria-label="닫기">${icon('x')}</button></header><div class="scroll set">
  ${S.demo ? '<p class="note">예시 화면입니다. 고친 내용은 저장되지 않습니다.</p>' : `<section><h3>구글 캘린더</h3><p class="sub">${linked ? `연결됨 ${esc(ls.get('wc:account') || '')}${S.last ? ` · 마지막 동기화 ${new Date(S.last).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' })}` : ''}` : '아직 연결하지 않았습니다.'}</p>
  <div class="row">${linked ? '<button type="button" data-a="cals">캘린더 목록 새로 읽기</button><button type="button" data-a="reset">전체 다시 받기</button><button type="button" class="danger" data-a="out">연결 끊기</button>' : '<button type="button" class="primary" data-a="in">구글 캘린더 연결</button>'}</div></section>`}
  ${S.cals.length && !S.demo ? `<section><h3>업무 캘린더</h3><select id="sWork">${S.cals.filter((c) => ['owner', 'writer'].includes(c.role)).map((c) => `<option value="${esc(c.id)}" ${c.id === S.set.work ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
  <label class="fld"><span>제목에 붙는 담당자 이름</span><input id="sStaff" value="${esc(S.set.staff)}" placeholder="${esc(myTag())}"></label><h3>함께 볼 캘린더</h3><ul class="cals">${groups(S.set.work)}</ul></section>` : ''}
  <section><h3>보기</h3><div class="grid2"><label class="fld"><span>제목</span><select data-p="raw"><option value="">고객사·건명만</option><option value="1">태그까지 원문 그대로</option></select></label>
  <label class="fld"><span>한 주의 시작</span><select data-p="first"><option value="0">일요일</option><option value="1">월요일</option></select></label>
  <label class="fld"><span>화면 밝기</span><select data-p="theme"><option value="">기기 설정 따름</option><option value="light">밝게</option><option value="dark">어둡게</option></select></label>
  <label class="fld"><span>'오래 멈춘 일' 기준</span><select data-p="stale"><option value="14">14일</option><option value="30">30일</option><option value="60">60일</option></select></label></div>
  ${S.demo ? '' : `<label class="check"><input type="checkbox" id="sRemind" ${pref.remind ? 'checked' : ''}> 앱이 열려 있을 때 미팅 10분 전과 아침 9시 기일을 알림으로 받기</label>`}</section>
  <section><h3>제목 태그</h3><p class="sub">유형(초안·출원…)과 세부(최후·외주…) 태그를 추가하고 이름·색·순서를 고칩니다.</p><div class="row"><button type="button" data-a="tags">태그 추가·수정</button></div></section>
  <section><h3>고객사 이름 합치기</h3><p class="sub">대시보드에서 같은 고객사로 셉니다. 한 줄에 하나씩 <b>쓴이름=합칠이름</b></p><textarea id="sAlias" rows="4" placeholder="가온=가온테크">${esc(S.set.alias)}</textarea></section>
  ${S.demo ? '' : `<section><h3>다른 기기로 옮기기</h3><div class="row"><button type="button" data-a="exp">설정 파일 저장</button><button type="button" data-a="imp">설정 파일 불러오기</button></div></section>
  <details><summary>구글 클라이언트 ID</summary><label class="fld"><span>비워 두면 기본값을 씁니다</span><input id="sCid" value="${esc(ls.get('wc:clientId') || '')}" placeholder="….apps.googleusercontent.com"></label></details>`}
  <p class="sub">버전 ${APP_VERSION}</p></div><footer><span class="grow"></span><button class="primary">저장</button></footer></form>`, 'edit');
  for (const s of $$('[data-p]', d)) s.value = String(pref[s.dataset.p] === true ? 1 : pref[s.dataset.p] || (s.dataset.p === 'first' ? 0 : ''));
  d.addEventListener('click', async (e) => {
    const a = e.target.closest('button')?.dataset.a; if (!a) return;
    try {
      if (a === 'tags') openTags();
      if (a === 'in') { await connect(); d.close(); openSettings(); }
      if (a === 'cals') { if (!auth.token()) await connect(); else await fetchCalendars(); d.close(); openSettings(); }
      if (a === 'reset') { await resetLocal(); d.close(); if (!auth.token()) await connect(); sync(); toast('구글에서 전체를 다시 받고 있습니다.'); }
      if (a === 'out') {
        if (pendingOps().length && !d.dataset.sure) { d.dataset.sure = 1; return toast(`아직 보내지 않은 수정이 ${pendingOps().length}건 있습니다. 한 번 더 누르면 버리고 끊습니다.`); }
        await auth.logout(); await resetLocal({ keepSettings: false }); d.close(); toast('연결을 끊고 이 기기의 일정을 지웠습니다. 구글 캘린더는 그대로입니다.'); location.reload();
      }
      if (a === 'exp') { const u = URL.createObjectURL(new Blob([JSON.stringify({ app: 'work-calendar', set: S.set, pref }, null, 2)], { type: 'application/json' })); const l = Object.assign(document.createElement('a'), { href: u, download: 'work-calendar-settings.json' }); l.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); }
      if (a === 'imp') { const i = Object.assign(document.createElement('input'), { type: 'file', accept: '.json' }); i.onchange = async () => { try { const j = JSON.parse(await i.files[0].text()); if (j.app !== 'work-calendar') throw 0; savePref(j.pref || {}); applyTheme(); d.close(); await changeCalendars({ work: S.set.work, show: [], ...j.set }); toast('설정을 불러왔습니다.'); } catch { toast('업무캘린더 설정 파일이 아닙니다.'); } }; i.click(); }
    } catch (err) { toast(err.message, '', null, 9000); }
  });
  $('form', d).addEventListener('submit', async (e) => {
    e.preventDefault();
    const p = Object.fromEntries($$('[data-p]', d).map((s) => [s.dataset.p, s.dataset.p === 'raw' ? !!s.value : s.dataset.p === 'theme' ? s.value : +s.value]));
    const rem = $('#sRemind', d); if (rem) { p.remind = rem.checked; if (p.remind && typeof Notification === 'function' && Notification.permission !== 'granted') p.remind = (await Notification.requestPermission()) === 'granted'; }
    savePref(p); applyTheme(); if ($('#sCid', d)) ls.set('wc:clientId', $('#sCid', d).value.trim());
    const set = { alias: $('#sAlias', d).value };
    if ($('#sWork', d)) { set.work = $('#sWork', d).value; set.staff = $('#sStaff', d).value.trim(); set.show = $$('[name=show]:checked', d).map((x) => x.value).filter((x) => x !== set.work); }
    d.close();
    if (S.demo) { S.set.alias = set.alias; renderCal(); return; }
    const moved = set.work && (set.work !== S.set.work || set.show.join() !== S.set.show.join());
    if (moved) { await changeCalendars(set); relogin(); } else await saveSettings(set);
  });
}
let themed = false;
export const applyTheme = () => { const r = document.documentElement; if (pref.theme) { r.dataset.theme = pref.theme; themed = true; } else if (themed) { delete r.dataset.theme; themed = false; } };

/** 처음 연결: 업무 캘린더 고르기 */
export function openSetup() {
  const own = S.cals.filter((c) => c.role === 'owner' && !c.holiday), guess = own.find((c) => ls.get('wc:account') && c.name.endsWith('_일정')) || own[0];
  const d = dialog(`<form method="dialog"><header><h2>업무 캘린더 고르기</h2></header><div class="scroll"><p class="sub">일정을 만들고 고칠 캘린더 하나를 고르세요. 이름이 '홍길동_일정' 꼴이면 담당자 태그 [홍길동]을 자동으로 붙입니다.</p>
  <ul class="cals">${own.map((c) => `<li><label class="check"><input type="radio" name="w" value="${esc(c.id)}" ${c === guess ? 'checked' : ''}><i class="dot" style="background:${esc(c.color)}"></i>${esc(c.name)}</label></li>`).join('')}</ul>
  <h3>함께 볼 캘린더</h3><ul class="cals">${S.cals.filter((c) => !own.includes(c) || c !== guess).map((c) => `<li><label class="check"><input type="checkbox" name="show" value="${esc(c.id)}" ${c.holiday ? 'checked' : ''}><i class="dot" style="background:${esc(c.color)}"></i>${esc(c.name)}</label></li>`).join('')}</ul></div>
  <footer><span class="grow"></span><button class="primary">시작</button></footer></form>`, 'edit');
  $('form', d).addEventListener('submit', (e) => { e.preventDefault(); const work = $('[name=w]:checked', d)?.value; if (!work) return toast('업무 캘린더를 골라 주세요.'); const show = $$('[name=show]:checked', d).map((x) => x.value).filter((x) => x !== work); d.close(); changeCalendars({ work, show }); });
}
export { monthEnd, tryClose };
