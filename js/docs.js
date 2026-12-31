// 의견제출통지서 등록 창과 주간업무보고서 창(쓸 때만 불러온다)
import { S, create, remove, update, canEdit, isFar } from './sync.js';
import * as R from './rules.js';
import * as O from './oa.js';
import * as W from './weekly.js';
import * as D from './order.js';
import { today, add, short, dday, valid } from './dates.js';
import { $, $$, esc, icon, dialog, toast, pref, savePref, keepHost } from './ui.js';
import { nextWork, tag } from './calendar.js';
import { myTag, relogin, openDetail, undoable } from './editor.js';

// ---------- 의견제출통지서 ----------
export async function notices(files) { keepHost(true); try { for (const f of files) await one(f); } finally { keepHost(false); } }
async function one(file) {
  toast(`${file.name} 읽는 중…`, '', null, 60000);
  let p, err = '';
  try {
    const lines = await O.readPdf(file, (m) => toast(m, '', null, 90000)); p = O.parseNotice(lines, file.name);
    if (O.recordText(p.kind)) return record(file, p);
    if (!p.kind) err = '의견제출통지서가 아닌 것 같습니다. 값을 확인해 주세요.'; else if (lines.ocr) err = p.clash ? `제출기일이 서로 다르게 읽혀(${p.clash.map(short).join(', ')}) 비워 두었습니다. 통지서를 보고 넣어 주세요.` : '글자 정보가 없는 PDF라 그림에서 글자를 인식했습니다. 제출기일과 출원번호를 통지서와 맞춰 보세요.' + (p.read ? ` 문서에서는 출원번호가 ${p.read}로 읽혀 파일 이름의 번호를 썼습니다.` : ''); else if (p.kind === '거절결정서') err = '거절결정서입니다. 제출기일 대신 재심사·심판 청구기일을 직접 넣어 주세요.'; }
  catch (e) { toast(/password/i.test(e.name + e.message) ? '암호가 걸린 PDF는 열 수 없습니다.' : `PDF를 읽지 못했습니다: ${e.message}`, '', null, 9000); return; }
  return form(file, p, err);
}
function form(file, p, err) {
  toast(`${file.name}을 읽었습니다`, '', null, 2500);
  const views = [...S.view.values()].filter((v) => v.cal === S.set.work), { sure, maybe, all } = O.findCase(p, views, S.memos);
  const clean = (v) => R.setDue(v.body, '').replace(/\[(?:SP|SD)\d{2}-\d{3}[^\]]*\]/g, '').replace(/[-/]우선심사(?:신청)?$/, '').trim();
  const cases = [...sure.map((v) => ({ v, body: clean(v), why: '출원번호 일치' })), ...maybe.map((v) => ({ v, body: clean(v), why: '명칭이 같음' }))].filter((c, i, a) => a.findIndex((x) => x.body === c.body) === i).slice(0, 6);
  const tags = [p.right !== '특허' && p.right, p.final && '최후', p.partial && '부분'].filter(Boolean);
  const f = { body: cases[0]?.body || O.newBody(p), tags, oa: nextWork(today()), due: p.due, on: { OA검토: true, 기일: true }, memo: O.noticeMemo(p, all.map((v) => S.memos.get(v.k)).join('\n')) };
  const dup = (type) => all.find((v) => v.type === type && !v.closed);
  for (const t of ['OA검토', '기일']) if (dup(t)) f.on[t] = false;
  const title = (t) => R.composeTitle({ staff: myTag(), typeTag: t, tags: f.tags, body: f.body });
  return new Promise((done) => {
    if (err && p.missing.length && p.kind) err += ` 찾지 못한 값: ${p.missing.join(', ')}.`;
    const d = dialog(`<form method="dialog"><header><h2>의견제출통지서 등록</h2><button type="button" class="iconbtn" data-close aria-label="닫기">${icon('x')}</button></header><div class="scroll">
      ${err ? `<p class="note">${esc(err)}</p>` : p.missing.length ? `<p class="note">찾지 못한 값이 있습니다: ${p.missing.join(', ')}. 통지서를 보고 채워 주세요.</p>` : ''}
      <p class="sub">${esc(file.name)}${p.sent ? ` · 발송 ${short(p.sent)}` : ''}${p.applicant ? ` · ${esc(p.applicant)}` : ''}</p>
      <h3 style="margin-top:12px">사건</h3>${cases.length ? `<ul class="roll">${cases.map((c, i) => `<li><label><input type="radio" name="case" value="${i}" ${i ? '' : 'checked'}><span>${tag(c.v)} ${esc(c.body)} <small>${c.why}</small></span></label></li>`).join('')}<li><label><input type="radio" name="case" value="new"><span>캘린더에 없는 새 사건</span></label></li></ul>` : '<p class="sub">캘린더에서 같은 출원번호나 명칭을 찾지 못했습니다. 아래 내용을 사무소 표기에 맞게 고쳐 주세요.</p>'}
      <label class="fld"><span>내용 (사건번호_고객사(담당자)_건명)</span><textarea id="nBody" rows="2">${esc(f.body)}</textarea></label>
      <div class="chips" style="margin-top:10px">${['디자인', '최후', '부분', '재심사'].map((t) => `<button type="button" data-g="${t}">${esc(R.tagName(t))}</button>`).join('')}</div>
      ${['OA검토', '기일'].map((t) => `<div class="pair"><div class="row"><label class="check"><input type="checkbox" data-on="${t}" ${f.on[t] ? 'checked' : ''}><b>[${esc(R.tagName(t))}]</b> ${t === '기일' ? '제출기일' : '검토할 날'}</label><input type="date" data-d="${t}" value="${t === '기일' ? f.due : f.oa}" aria-label="${t} 날짜"></div>${dup(t) ? `<p class="warn">이미 열린 [${t}] 일정이 ${short(dup(t).s)}에 있어 꺼 두었습니다. <button type="button" class="textbtn" data-see="${esc(dup(t).k)}">보기</button></p>` : ''}<output data-o="${t}"></output></div>`).join('')}
      <label class="fld"><span>두 일정에 함께 넣을 메모</span><textarea id="nMemo" rows="9">${esc(f.memo)}</textarea></label></div>
      <footer><span class="grow sub" id="nInfo"></span><button class="primary" id="nGo"></button></footer></form>`, 'edit', true);
    const paint = () => {
      for (const b of $$('[data-g]', d)) b.setAttribute('aria-pressed', f.tags.includes(b.dataset.g));
      for (const o of $$('[data-o]', d)) o.textContent = title(o.dataset.o);
      const n = Object.values(f.on).filter(Boolean).length; $('#nGo', d).textContent = `${n}건 등록`; $('#nGo', d).disabled = !n;
      $('#nInfo', d).textContent = valid(f.due) ? `제출기일 ${short(f.due)} · ${dday(f.due)} · 연장 한도 ${short(O.extendLimit({ due: f.due }))}` : '제출기일을 넣어 주세요';
    };
    d.addEventListener('input', (e) => {
      d.dataset.dirty = 1; const t = e.target, x = t.dataset;
      if (t.name === 'case') { f.body = t.value === 'new' ? O.newBody(p) : cases[+t.value].body; $('#nBody', d).value = f.body; }
      if (t.id === 'nBody') f.body = t.value.replace(/\n/g, ' ');
      if (t.id === 'nMemo') f.memo = t.value;
      if (x.on) f.on[x.on] = t.checked;
      if (x.d === 'OA검토') f.oa = t.value;
      if (x.d === '기일') { f.due = t.value; if (valid(t.value)) { f.memo = f.memo.replace(/^제출기일 :.*$/m, O.noticeMemo({ laws: [], due: t.value }).split('\n').pop()); $('#nMemo', d).value = f.memo; } }
      paint();
    });
    d.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b?.dataset.g) { f.tags = f.tags.includes(b.dataset.g) ? f.tags.filter((t) => t !== b.dataset.g) : [...f.tags, b.dataset.g]; paint(); } if (b?.dataset.see) openDetail(b.dataset.see); });
    $('form', d).addEventListener('submit', (e) => {
      e.preventDefault();
      if (!f.body.trim()) return toast('내용을 적어 주세요.');
      if ((f.on['기일'] && !valid(f.due)) || (f.on['OA검토'] && !valid(f.oa))) return toast('날짜를 확인해 주세요.');
      const made = [];
      for (const t of ['OA검토', '기일']) if (f.on[t]) { const s = t === '기일' ? f.due : f.oa; made.push(create(S.set.work, { summary: title(t), s, e: s, color: R.colorFor(t, 'open') }, f.memo)); }
      d.close(); relogin(); toast(`${Object.keys(f.on).filter((t) => f.on[t]).map((t) => `[${t}]`).join('와 ')} 일정을 등록했습니다`, '실행취소', () => made.forEach((k) => remove(k)), 8000);
    });
    d.addEventListener('close', () => done()); paint();
  });
}

/** 기일이 없는 문서(우선심사결정서, 등록결정서 등): 새 일정을 만들지 않고 그 사건 일정의 메모에 경과 한 줄을 적는다. */
function record(file, p) {
  const text = O.recordText(p.kind), views = [...S.view.values()].filter((v) => v.cal === S.set.work), found = O.findCase(p, views, S.memos);
  let list = [...found.all]; if (!list.length) list = views.filter((v) => found.maybe.some((m) => m.body === v.body)); list.sort((a, b) => b.s.localeCompare(a.s)); // 최근 것부터
  const pick = p.kind === '우선심사결정서' ? list.find((v) => v.type === '우선심사') : null, first = pick || list.find((v) => !v.closed) || list[0], on = new Set(first ? [first.k] : []);
  if (['OA검토', '기일'].includes(first?.type)) for (const v of list) if (!v.closed && ['OA검토', '기일'].includes(v.type)) on.add(v.k);
  const has = (v, line) => (S.memos.get(v.k) || '').split('\n').some((l) => l.trim() === line); toast(`${file.name}을 읽었습니다`, '', null, 2500);
  return new Promise((done) => {
    const d = dialog(`<form method="dialog"><header><h2>${esc(p.kind)} 기록</h2><button type="button" class="iconbtn" data-close aria-label="닫기">${icon('x')}</button></header><div class="scroll">
      <p class="note">${esc(p.kind)}는 제출기일이 없어 일정을 새로 만들지 않고, 고른 일정의 메모 끝에 경과를 적습니다.</p>
      <p class="sub">${esc(file.name)}${p.appNo ? ` · ${esc(p.appNo)}` : ''}</p>
      <div class="grid2"><label class="fld"><span>날짜${p.sent ? ' (발송일)' : ''}</span><input type="date" id="cD" value="${p.sent || today()}"></label><label class="fld"><span>경과</span><input id="cT" value="${esc(text)}" autocomplete="off"></label></div>
      <h3 style="margin-top:14px">적을 일정</h3>${list.length ? `<ul class="roll">${list.slice(0, 12).map((v) => `<li><label><input type="checkbox" value="${esc(v.k)}" ${on.has(v.k) ? 'checked' : ''}><span>${tag(v)} ${esc(v.body)} <small>${short(v.s)}${v.closed ? ' · 완료' : ''}</small></span></label></li>`).join('')}</ul>` : `<p class="warn">캘린더에서 ${p.appNo ? `출원번호 ${esc(p.appNo)}가 적힌` : '같은 사건의'} 일정을 찾지 못했습니다.</p>`}</div>
      <footer><button type="button" class="textbtn" data-oa>의견제출통지서로 등록</button><span class="grow"></span><button class="primary" id="cGo"></button></footer></form>`, 'edit', true);
    let next = null; const line = () => R.logLine($('#cD', d).value, $('#cT', d).value.trim()), picked = () => $$('input[type=checkbox]:checked', d).map((i) => list.find((v) => v.k === i.value));
    const paint = () => { const n = picked().filter((v) => !has(v, line())).length; $('#cGo', d).textContent = n || !picked().length ? `${n}건에 기록` : '이미 적혀 있음'; $('#cGo', d).disabled = !n; };
    d.addEventListener('input', paint); $('[data-oa]', d).onclick = () => { next = () => form(file, p, '제출기일과 거절이유를 직접 넣어 주세요.'); d.close(); };
    $('form', d).addEventListener('submit', (e) => {
      e.preventDefault(); if (!valid($('#cD', d).value) || !$('#cT', d).value.trim()) return toast('날짜와 경과를 적어 주세요.');
      const l = line(), backs = picked().filter((v) => !has(v, l)).map((v) => [v.k, update(v.k, {}, { append: [l] })]); d.close(); undoable(`메모에 적었습니다: ${l}`, backs);
    });
    d.addEventListener('close', () => done(next?.())); paint();
  });
}

// ---------- 주간업무보고서 ----------
export function weekly() {
  const views = [...S.view.values()].filter((v) => v.cal === S.set.work && !isFar(v)); if (!views.length) return toast('먼저 구글 캘린더를 연결해 주세요.');
  let mon = W.baseMonday(today()), r, prev = null, note = '', frame, touched = false;
  const d = dialog(`<header><h2>주간업무보고서</h2><button type="button" class="iconbtn" data-close aria-label="닫기">${icon('x')}</button></header>
    <div class="bar"><div class="nav"><button type="button" class="iconbtn" data-w="-7" aria-label="이전 주">${icon('left')}</button><b id="wB"></b><button type="button" class="iconbtn" data-w="7" aria-label="다음 주">${icon('right')}</button></div><button type="button" data-prev>지난 보고서와 맞추기</button><span class="grow"></span><button type="button" data-share hidden>공유</button><button type="button" data-print>인쇄·PDF</button><button type="button" class="primary" data-save>HTML 저장</button></div>
    <details id="wC"></details><iframe title="보고서 미리보기" id="wF"></iframe>`, 'wide-dlg');
  frame = $('#wF', d);
  const draw = () => {
    const y = frame.contentWindow?.scrollY || 0, x = frame.contentWindow?.scrollX || 0;
    frame.srcdoc = W.toHtml(r, { toolbar: false, edit: true });
    frame.onload = () => {
      const doc = frame.contentDocument; frame.contentWindow.scrollTo(x, y);
      const at = (el) => { const [g, c, i] = el.closest('tr').dataset.r.split('|'); return [r[g][c], +i]; };
      doc.addEventListener('input', (e) => { const td = e.target.closest?.('[data-f]'); if (td) { const [l, i] = at(td); l[i][td.dataset.f] = td.innerText.trim(); touched = true; } });
      doc.addEventListener('click', (e) => { if (e.target.closest?.('td.x button')) { const [l, i] = at(e.target); l.splice(i, 1); touched = true; draw(); } });
    };
    $('#wB', d).textContent = `기준 ${mon.slice(2).replace(/-/g, '.')}`;
    const items = [note, ...r.waiting.map((w) => `${w}: 지난주 실적에서 뺐습니다`), ...r.check].filter(Boolean);
    $('#wC', d).hidden = !items.length; $('#wC', d).innerHTML = `<summary>확인할 것 ${items.length}건 · 칸을 누르면 고칠 수 있고, ×로 줄을 뺍니다</summary><ul>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;
  };
  const build = () => { r = W.build(views, S.memos, mon, myTag()); touched = false; note = ''; if (prev) { const m = W.merge(r, prev); note = `지난 보고서와 맞췄습니다. 노란 줄 ${m.kept}건은 캘린더에 없어 이어 붙인 항목, 파란 줄 ${m.fresh}건은 지난 보고서에 없던 항목입니다.`; } draw(); };
  const file = () => new File([W.toHtml(r)], W.fileName(mon) + '.html', { type: 'text/html' });
  const share = $('[data-share]', d); try { share.hidden = !navigator.canShare?.({ files: [new File(['x'], 'a.html', { type: 'text/html' })] }) || innerWidth > 760; } catch { /* 공유 미지원 */ }
  d.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
    if (x.w) { if (touched && !d.dataset.sure) { d.dataset.sure = 1; setTimeout(() => delete d.dataset.sure, 4000); return toast('고친 내용이 사라집니다. 한 번 더 누르면 주를 옮깁니다.'); } mon = add(mon, +x.w); build(); }
    if ('prev' in x) { const i = Object.assign(document.createElement('input'), { type: 'file', accept: '.html,text/html' }); i.onchange = async () => { const rows = W.readReport(new DOMParser().parseFromString(await i.files[0].text(), 'text/html')); if (!rows) return toast('주간업무보고서 HTML 파일이 아닙니다.'); prev = rows; build(); toast(note, '', null, 8000); $('#wC', d).open = true; }; i.click(); }
    if ('save' in x) { const u = URL.createObjectURL(file()); Object.assign(document.createElement('a'), { href: u, download: W.fileName(mon) + '.html' }).click(); setTimeout(() => URL.revokeObjectURL(u), 9000); toast(document.documentElement.dataset.demo ? '미리보기 화면에서는 파일이 저장되지 않습니다. 실제 앱에서 저장하세요.' : `${W.fileName(mon)}.html로 저장했습니다`); }
    if ('share' in x) navigator.share({ files: [file()], title: W.fileName(mon) }).catch(() => {});
    if ('print' in x) { const p = Object.assign(document.createElement('iframe'), { style: 'position:fixed;width:0;height:0;border:0' }); p.srcdoc = W.toHtml(r, { toolbar: false }); p.onload = () => { p.contentWindow.focus(); p.contentWindow.print(); setTimeout(() => p.remove(), 60000); }; document.body.append(p); }
  });
  build();
}

// ---------- 업무 지시서 PDF ----------
let kit = null; // PDF 도구와 글꼴(약 10MB)은 처음 쓸 때 한 번 받아 둔다
const loadKit = () => kit ||= (async () => {
  const at = (n) => new URL(`../vendor/pdfmake/${n}`, import.meta.url).href, get = async (n) => { const r = await fetch(at(n)); if (!r.ok) throw new Error(`${n} (${r.status})`); return new Uint8Array(await r.arrayBuffer()); };
  const [m, regular, bold, wasm] = await Promise.all([import('../vendor/pdfmake/pdfmake.mjs'), get('NotoSansKR-Regular.ttf'), get('NotoSansKR-Bold.ttf'), get('harfbuzz-subset.wasm')]);
  return { ...m, regular, bold, subset: await D.subsetter(wasm) };
})().catch((e) => { kit = null; throw e; });

export function order(k) {
  const v = S.view.get(k); if (!v) return;
  const kin = v.code ? [...S.view.values()].filter((x) => x.k !== k && x.cal === v.cal && x.work && (x.code === v.code || x.refs.includes(v.code) || v.refs.includes(x.code))).sort((a, b) => a.s.localeCompare(b.s)) : [];
  const h = D.mergeHistory([S.memos.get(k) || '', ...kin.map((x) => S.memos.get(x.k) || '')]), info = D.caseInfo(v, h), quick = D.orders(v, info), off = new Set();
  const f = { date: today(), to: pref.orderTo ?? '관리팀', from: pref.orderFrom ?? myTag(), by: '', text: '', info, body: pref.orderBody ?? true };
  const FIELDS = [['code', '관리번호'], ['name', '건명'], ['client', '고객사'], ['kind', '구분'], ['app', info.appLabel], ['due', info.dueLabel], ['applicant', '출원인'], ['inventor', '발명자'], ['refs', '이전 번호'], ['memo', '참고']];
  const d = dialog(`<header><h2>업무 지시서 PDF</h2><button type="button" class="iconbtn" data-close aria-label="닫기">${icon('x')}</button></header>
    <div class="ord"><div class="ordform">
      <div class="two"><label class="fld"><span>수신</span><input data-p="to" value="${esc(f.to)}"></label><label class="fld"><span>발신</span><input data-p="from" value="${esc(f.from)}"></label></div>
      <label class="fld"><span>지시사항</span><textarea data-p="text" rows="6" placeholder="아래 문구를 누르거나 직접 적으세요. 비워 두면 사건 경과만 담깁니다."></textarea></label>
      <div class="chips">${quick.map(([n], i) => `<button type="button" data-q="${i}">${esc(n)}</button>`).join('')}</div>
      <label class="fld"><span>처리 기한</span><input type="date" data-p="by"></label>
      <details><summary>사건 정보 고치기</summary>${FIELDS.map(([n, t]) => `<label class="fld"><span>${t}</span><input ${n === 'due' ? 'type="date" ' : ''}data-i="${n}" value="${esc(info[n])}"></label>`).join('')}</details>
      <div class="ordhist"><h3>사건 경과 <small id="oN"></small></h3><div class="row"><label class="check"><input type="checkbox" data-body${f.body ? ' checked' : ''}> 메일·내용까지 넣기</label><span class="grow"></span><button type="button" class="textbtn" data-all="1">모두</button><button type="button" class="textbtn" data-all="">해제</button></div>
      ${h.items.map((i, n) => `<label class="check"><input type="checkbox" data-n="${n}" checked><span><b>${esc(R.logLine(i.d, ''))}</b> ${esc(i.title || '(내용 없음)')}${i.body.length ? ` <small>${i.body.filter(Boolean).length}줄</small>` : ''}</span></label>`).join('') || '<p class="empty">메모에 날짜로 시작하는 경과가 없습니다.</p>'}</div>
    </div><div class="ordview" id="oV" aria-label="미리보기"><p class="empty">미리보기를 준비하는 중입니다. 처음 한 번은 글꼴을 받느라 조금 걸립니다.</p></div></div>
    <footer>${canEdit(v.cal) ? '<button type="button" data-log title="메모에 업무지시(잔디)로 남깁니다">메모에 기록</button>' : ''}<span class="grow"></span><button type="button" data-msg>문구 복사</button><button type="button" data-send hidden>공유</button><button type="button" class="primary" data-make>PDF 저장</button></footer>`, 'wide-dlg');
  const made = () => ({ ...f, items: h.items.filter((_, n) => !off.has(n)) });
  let turn = 0, last = null, t = 0;
  const build = async () => { const o = made(), key = JSON.stringify(o); if (last?.key === key) return last; const r = await D.toPdf(await loadKit(), o); return (last = { key, ...r, file: new File([r.bytes], D.fileName(o) + '.pdf', { type: 'application/pdf' }) }); };
  const paint = async () => {
    const me = ++turn, box = $('#oV', d); $('#oN', d).textContent = h.items.length ? `${h.items.length - off.size}/${h.items.length}건` : '';
    try {
      const r = await build(); if (me !== turn || !d.isConnected) return;
      const lib = await import('../vendor/pdfjs/pdf.min.mjs'); lib.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
      const pdf = await lib.getDocument({ data: r.bytes.slice(), isEvalSupported: false }).promise, list = [], w = Math.min(box.clientWidth - 24, 760), dpr = Math.min(devicePixelRatio || 1, 2);
      for (let i = 1; i <= Math.min(pdf.numPages, 12); i++) { const p = await pdf.getPage(i), s = w / p.getViewport({ scale: 1 }).width, vp = p.getViewport({ scale: s * dpr }), c = Object.assign(document.createElement('canvas'), { width: vp.width, height: vp.height }); c.style.width = w + 'px'; c.setAttribute('role', 'img'); c.setAttribute('aria-label', `${i}쪽`); await p.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise; if (me !== turn || !d.isConnected) return pdf.destroy(); list.push(c); }
      const y = box.scrollTop; box.replaceChildren(...list); if (pdf.numPages > 12) box.append(Object.assign(document.createElement('p'), { className: 'empty', textContent: `나머지 ${pdf.numPages - 12}쪽은 PDF에서 보입니다.` })); box.scrollTop = y; box.dataset.pages = pdf.numPages; pdf.destroy();
    } catch (e) { if (me === turn && d.isConnected) box.innerHTML = `<p class="empty">${navigator.onLine === false ? '처음 한 번은 인터넷 연결이 필요합니다.' : `PDF를 만들지 못했습니다: ${esc(e.message)}`}</p>`; }
  };
  const later = () => { clearTimeout(t); t = setTimeout(paint, 450); };
  const box = $('.ordform', d);
  box.addEventListener('input', (e) => {
    const x = e.target.dataset;
    if (x.p) { if (e.target.type !== 'date' || !e.target.value || valid(e.target.value)) f[x.p] = e.target.value; if (x.p === 'to') savePref({ orderTo: f.to }); if (x.p === 'from') savePref({ orderFrom: f.from }); if (x.p === 'text') d.dataset.dirty = 1; }
    else if (x.i) info[x.i] = e.target.value.trim(); else if (x.n) { if (e.target.checked) off.delete(+x.n); else off.add(+x.n); } else if ('body' in x) { f.body = e.target.checked; savePref({ orderBody: f.body }); }
    later();
  });
  const ready = (b, run) => async () => { b.disabled = true; try { await run(await build()); } catch (e) { if (e.name !== 'AbortError') toast(`PDF를 만들지 못했습니다: ${e.message}`); } finally { b.disabled = false; } };
  try { $('[data-send]', d).hidden = !navigator.canShare?.({ files: [new File(['x'], 'a.pdf', { type: 'application/pdf' })] }); } catch { /* 공유 미지원 */ }
  d.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const x = b.dataset, ta = $('[data-p=text]', d);
    if (x.q) { ta.value = (ta.value.trim() ? ta.value.trimEnd() + '\n' : '') + quick[+x.q][1]; f.text = ta.value; d.dataset.dirty = 1; ta.focus(); later(); }
    else if ('all' in x) { off.clear(); if (!x.all) h.items.forEach((_, n) => off.add(n)); $$('[data-n]', d).forEach((c) => { c.checked = !!x.all; }); later(); }
    else if ('msg' in x) navigator.clipboard.writeText(D.message(made())).then(() => toast('지시 문구를 복사했습니다. 메신저에 붙여 넣으세요.'), () => toast('복사하지 못했습니다.'));
    else if ('make' in x) ready(b, (r) => { const u = URL.createObjectURL(r.file); Object.assign(document.createElement('a'), { href: u, download: r.file.name }).click(); setTimeout(() => URL.revokeObjectURL(u), 9000); delete d.dataset.dirty; toast(document.documentElement.dataset.demo ? '미리보기 화면에서는 파일이 저장되지 않습니다. 실제 앱에서 저장하세요.' : `${r.file.name}로 저장했습니다`, '', null, 6000); })();
    else if ('send' in x) ready(b, async (r) => { await navigator.share({ files: [r.file], title: r.file.name }); delete d.dataset.dirty; })();
    else if ('log' in x) {
      const s = f.text.trim(); if (!s) { ta.focus(); return toast('기록할 지시사항을 적어 주세요.'); }
      const back = update(k, {}, { append: [R.logLine(today(), '업무지시(잔디)'), ...(f.to ? [`@${f.to.replace(/^@/, '')} ${s.split('\n')[0]}`, ...s.split('\n').slice(1)] : s.split('\n')), ...(f.by ? [`처리 기한: ${R.logLine(f.by, '')}`] : [])] });
      if (back) { b.disabled = true; delete d.dataset.dirty; relogin(); toast('메모에 지시 내용을 남겼습니다', '실행취소', () => { update(k, back.patch, back.memo); b.disabled = false; }); }
    }
  });
  paint();
}
