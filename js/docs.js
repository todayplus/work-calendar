// 의견제출통지서 등록 창과 주간업무보고서 창(쓸 때만 불러온다)
import { S, create, remove, isFar } from './sync.js';
import * as R from './rules.js';
import * as O from './oa.js';
import * as W from './weekly.js';
import { today, add, short, dday, valid } from './dates.js';
import { $, $$, esc, icon, dialog, toast } from './ui.js';
import { nextWork, tag } from './calendar.js';
import { myTag, relogin, openDetail } from './editor.js';

// ---------- 의견제출통지서 ----------
export async function notices(files) { for (const f of files) await one(f, files.length); }
async function one(file) {
  toast(`${file.name} 읽는 중…`, '', null, 60000);
  let p, err = '';
  try { const lines = await O.readPdf(file); p = O.parseNotice(lines); if (!lines.length) err = '글자가 들어 있지 않은 PDF(스캔본)라 읽지 못했습니다. 값을 직접 넣어 주세요.'; else if (!p.kind) err = '의견제출통지서가 아닌 것 같습니다. 값을 확인해 주세요.'; else if (p.kind === '거절결정서') err = '거절결정서입니다. 제출기일 대신 재심사·심판 청구기일을 직접 넣어 주세요.'; }
  catch (e) { toast(/password/i.test(e.name + e.message) ? '암호가 걸린 PDF는 열 수 없습니다.' : `PDF를 읽지 못했습니다: ${e.message}`, '', null, 9000); return; }
  toast(err || `${file.name}을 읽었습니다`, '', null, err ? 9000 : 2500);
  const views = [...S.view.values()].filter((v) => v.cal === S.set.work), { sure, maybe, all } = O.findCase(p, views, S.memos);
  const clean = (v) => R.setDue(v.body, '').replace(/\[(?:SP|SD)\d{2}-\d{3}[^\]]*\]/g, '').replace(/[-/]우선심사(?:신청)?$/, '').trim();
  const cases = [...sure.map((v) => ({ v, body: clean(v), why: '출원번호 일치' })), ...maybe.map((v) => ({ v, body: clean(v), why: '명칭이 같음' }))].filter((c, i, a) => a.findIndex((x) => x.body === c.body) === i).slice(0, 6);
  const tags = [p.right !== '특허' && p.right, p.final && '최후', p.partial && '부분'].filter(Boolean);
  const f = { body: cases[0]?.body || O.newBody(p), tags, oa: nextWork(today()), due: p.due, on: { OA검토: true, 기일: true }, memo: O.noticeMemo(p, all.map((v) => S.memos.get(v.k)).join('\n')) };
  const dup = (type) => all.find((v) => v.type === type && !v.closed);
  for (const t of ['OA검토', '기일']) if (dup(t)) f.on[t] = false;
  const title = (t) => R.composeTitle({ staff: myTag(), typeTag: t, tags: f.tags, body: f.body });
  return new Promise((done) => {
    const d = dialog(`<form method="dialog"><header><h2>의견제출통지서 등록</h2><button type="button" class="iconbtn" data-close aria-label="닫기">${icon('x')}</button></header><div class="scroll">
      ${err ? `<p class="note">${esc(err)}</p>` : p.missing.length ? `<p class="note">찾지 못한 값이 있습니다: ${p.missing.join(', ')}. 통지서를 보고 채워 주세요.</p>` : ''}
      <p class="sub">${esc(file.name)}${p.sent ? ` · 발송 ${short(p.sent)}` : ''}${p.applicant ? ` · ${esc(p.applicant)}` : ''}</p>
      <h3 style="margin-top:12px">사건</h3>${cases.length ? `<ul class="roll">${cases.map((c, i) => `<li><label><input type="radio" name="case" value="${i}" ${i ? '' : 'checked'}><span>${tag(c.v)} ${esc(c.body)} <small>${c.why}</small></span></label></li>`).join('')}<li><label><input type="radio" name="case" value="new"><span>캘린더에 없는 새 사건</span></label></li></ul>` : '<p class="sub">캘린더에서 같은 출원번호나 명칭을 찾지 못했습니다. 아래 내용을 사무소 표기에 맞게 고쳐 주세요.</p>'}
      <label class="fld"><span>내용 (사건번호_고객사(담당자)_건명)</span><textarea id="nBody" rows="2">${esc(f.body)}</textarea></label>
      <div class="chips" style="margin-top:10px">${['디자인', '최후', '부분', '재심사'].map((t) => `<button type="button" data-g="${t}">${t}</button>`).join('')}</div>
      ${['OA검토', '기일'].map((t) => `<div class="pair"><div class="row"><label class="check"><input type="checkbox" data-on="${t}" ${f.on[t] ? 'checked' : ''}><b>[${t}]</b> ${t === '기일' ? '제출기일' : '검토할 날'}</label><input type="date" data-d="${t}" value="${t === '기일' ? f.due : f.oa}" aria-label="${t} 날짜"></div>${dup(t) ? `<p class="warn">이미 열린 [${t}] 일정이 ${short(dup(t).s)}에 있어 꺼 두었습니다. <button type="button" class="textbtn" data-see="${esc(dup(t).k)}">보기</button></p>` : ''}<output data-o="${t}"></output></div>`).join('')}
      <label class="fld"><span>두 일정에 함께 넣을 메모</span><textarea id="nMemo" rows="9">${esc(f.memo)}</textarea></label></div>
      <footer><span class="grow sub" id="nInfo"></span><button class="primary" id="nGo"></button></footer></form>`, 'edit');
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
