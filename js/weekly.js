// 주간업무보고서: 캘린더 일정을 사무소 양식(지난주 실적 / 이번주 계획·현황)으로 옮긴다. 화면과 무관한 순수 함수.
import { add, diff, dow, weekStart, make, valid } from './dates.js';
import { esc, DAY, tagName } from './rules.js';

export const PAST = ['초안송부', '출원/제출', 'OA검토', 'OA제출', '출장/상담', '검토완료'];
export const NOW = ['검토대기', '검토완료', '초안작성예정', '본출원예정', '출원대기', 'OA검토', '출장/상담'];
const ymd = (d) => (d ? `${d.slice(2, 4)}.${+d.slice(5, 7)}.${+d.slice(8, 10)}` : '');
const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;

/** 기준일(이번주 월요일). 토·일요일에 만들면 다음 월요일. */
export const baseMonday = (t) => (dow(t) === 6 || dow(t) === 0 ? add(weekStart(t, 1), 7) : weekStart(t, 1));

/** 메모에서 날짜로 시작하는 경과 줄만 뽑는다. */
export function logs(memo) {
  const out = [];
  for (const raw of String(memo || '').split('\n')) {
    const m = raw.trim().match(/^(?:20)?(\d{2})\.\s?(\d{1,2})\.\s?(\d{1,2})\.?\s*(?:\([일월화수목금토]\))?[\s_]*(.*)$/);
    if (!m) continue; const d = make('20' + m[1], m[2], m[3]); if (!valid(d) || !m[4]) continue;
    if (out.length && d < out[out.length - 1].d && !DAY.test(raw.trim())) continue; // 메일 본문 속 날짜
    if (/^(출원|우선심사\s*결정)$/.test(m[4])) continue; // 사건 머리말
    out.push({ d, text: m[4].replace(/\s+/g, ' ').slice(0, 44) });
  }
  return out;
}
// 본문 앞의 번호만 관리번호로 보고, 대괄호 안 번호(이전 임시출원)는 참고번호로 뗀다
const CODE = /(?:SP|SD|ST)\d{2}-\d{3}(?:-\d)?|\d{2}OP(?:CT)?\d{4}[A-Z]{2}/g;
const own = (v) => (v.body.replace(/\[[^\]]*\]/g, ' ').match(CODE) || [''])[0];
const refs = (v) => [...new Set((v.body.match(/\[[^\]]*\]/g) || []).join(' ').match(CODE) || [])];
// 그 유형이 끝났음을 보여 주는 경과(없으면 마지막 줄)
const ENDS = { 초안: /초안\s*송부/, 출원: /출원\s*완료/, 우선심사: /(신청|제출)/, OA검토: /송부/, 기일: /(제출|완료)/, 검토: /송부/, 선행조사: /송부/ };
const hist = (l, n = 6) => l.slice(-n).map((x) => x.d.slice(2).replace(/-/g, '') + x.text).join('/');
const rawClient = (v) => {
  const parts = v.body.replace(/^((?:SP|SD|ST)\d{2}-\d{3})\//, '$1_').split('_').map((s) => s.trim()).filter((s) => s && s !== v.code);
  const m = parts[0] && v.code && parts[0].startsWith(v.code) && parts[0].match(/\((.+)\)$/); if (m) return m[1];
  return parts.length > 1 ? parts[0] : v.client ? parts[0] || '' : '';
};
const desc = (v, drop = []) => {
  const t = v.tags.filter((x) => x !== '디자인' && !drop.includes(x)).map((x) => `[${tagName(x)}]`).join('');
  const name = v.name;
  return (v.right === '디자인' ? '[디]' : v.right === '상표' ? '[상]' : '') + t + (name === rawClient(v) ? '' : name);
};
const MEET = /\s*[-_]?\s*((?:\d+월\s*)?(?:IP)?\s*(?:컨설팅\s*회의|컨설팅|내방\s*미팅|내방|방문|미팅|회의|면담|통화|전화|상담|세미나|줌회의).*)$/;
const meeting = (v) => { const t = v.title.replace(/^\[[^\]]*\]\s*/, ''), m = t.match(MEET); return m && m.index > 0 ? [t.slice(0, m.index).trim(), m[1].trim()] : ['', t]; };
const hour = (v) => (v.t0 ? `${+v.t0.slice(0, 2)}시${v.t0.slice(3) !== '00' ? +v.t0.slice(3) + '분' : ''}` : '');

/** views: derive()를 거친 업무 캘린더 일정, memos: key→메모, mon: 이번주 월요일 */
export function build(views, memos, mon, staff = '') {
  const p0 = add(mon, -7), p1 = add(mon, -1), n1 = add(mon, 6);
  const past = Object.fromEntries(PAST.map((k) => [k, []])), now = Object.fromEntries(NOW.map((k) => [k, []])), check = [], waiting = [];
  const mine = views.filter((v) => !staff || !v.staff || v.staff === staff), openKeys = new Set();
  const key = (v) => v.code || v.refs[0] || v.name.replace(/\s/g, '');
  for (const v of mine) if (v.work && !v.closed) openKeys.add(key(v)), openKeys.add(v.name.replace(/\s/g, ''));
  const row = (v, o) => ({ k: v.k, code: own(v), client: rawClient(v), desc: desc(v), status: '', got: '', due: '', etc: '', sort: v.s, ...o });
  for (const v of mine) {
    const L = logs(memos.get(v.k)), end = (v.closed && v.status !== 'drop' && ENDS[v.type] && L.findLast((x) => ENDS[v.type].test(x.text))) || L[L.length - 1] || null;
    if (!v.work) {
      if (v.type !== '미팅' || !v.t0) continue;
      const [client, what] = meeting(v), base = { k: v.k, code: '', client, desc: what, status: '', got: '', due: ymd(v.s), etc: hour(v), sort: v.s + v.t0 };
      if (v.s >= p0 && v.s <= p1) { if (v.closed) past['출장/상담'].push({ ...base, status: '참석' }); else waiting.push(`${v.title} (${ymd(v.s)}, [完] 없음)`); }
      else if (v.s >= mon && v.s <= n1 && !v.closed) now['출장/상담'].push(base);
      continue;
    }
    if (v.closed) {
      // 완료일은 메모의 마지막 날짜 줄. 줄이 없으면 일정 날짜로 보고 '확인할 것'에 적는다.
      const d = end ? end.d : v.s;
      if (d >= p0 && d <= p1 && v.status !== 'reg') {
        const drop = v.status === 'drop', o = { due: ymd(d), sort: d, code: own(v) || refs(v)[0] || '', etc: end && end.text !== '초안송부' ? end.text : '' };
        const put = (c, status, x) => past[c].push(row(v, { ...o, status: drop ? '포기' : status, ...x }));
        if (v.type === '초안') drop ? put('출원/제출', '') : put('초안송부', '송부');
        else if (v.type === '출원') put('출원/제출', '출원', { desc: desc(v, ['본출원']) });
        else if (v.type === '우선심사' || v.typeTag === '자진보정' || v.typeTag === '공지예외주장증명서류') put('출원/제출', '제출', { desc: `[${tagName(v.typeTag)}]${desc(v)}` });
        else if (v.type === 'OA검토') put('OA검토', '송부');
        else if (v.type === '기일') put('OA제출', '완료');
        else if (v.type === '검토' || v.type === '선행조사') put('검토완료', '송부', L.length ? { got: md(L[0].d).replace('/', '.') } : {});
        else check.push(`${v.title}: [${tagName(v.typeTag)}]는 넣을 구분이 정해져 있지 않아 뺐습니다`);
        if (!end) check.push(`${v.title}: 메모에 날짜 줄이 없어 일정 날짜로 넣었습니다`);
      }
      // 검토의견을 보냈고 다음 일정이 아직 없는 건은 '검토완료'로 남긴다
      if (v.type === '검토' && v.status === 'done' && !openKeys.has(key(v)) && !openKeys.has(v.name.replace(/\s/g, '')) && diff(d, mon) <= 60 && !mine.some((x) => x !== v && x.work && x.s >= v.s && x.type !== '검토' && ((v.code && x.code === v.code) || (x.client === v.client && x.name.replace(/\s/g, '').includes(v.name.replace(/\s/g, ''))))))
        now['검토완료'].push(row(v, { etc: hist(L), got: L.length ? `${+L[0].d.slice(5, 7)}.${+L[0].d.slice(8)}` : '', sort: d }));
      continue;
    }
    if (v.status === 'hold') continue;
    const o = { etc: hist(L), got: L.length ? `${+L[0].d.slice(5, 7)}.${+L[0].d.slice(8)}` : '', sort: L.length ? L[0].d : v.s }, sent = L.some((x) => /초안\s*송부/.test(x.text));
    const later = v.tags.some((t) => ['본출원', '국내진입'].includes(t));
    if (v.type === '기일' || v.type === 'OA검토') now['OA검토'].push(row(v, { due: v.due ? ymd(v.due) : '', etc: hist(L, 4), sort: v.due || v.s, oa: v.type }));
    else if (v.type === '검토' || v.type === '선행조사') now['검토대기'].push(row(v, o));
    else if (v.type === '출원') { now['출원대기'].push(row(v, o)); if (!sent) check.push(`${v.title}: 메모에 '초안송부' 기록이 없는데 [출원]입니다`); }
    else if (v.type === '초안' && later) now['본출원예정'].push(row(v, { ...o, later: true, desc: desc(v, ['본출원']), due: ymd(v.due), got: ymd(v.due), etc: [refs(v).join(','), hist(L)].filter(Boolean).join('/'), sort: v.due || '9' }));
    else if (v.type === '초안') now['초안작성예정'].push(row(v, o));
    else if (v.type === '우선심사') { if (!mine.some((x) => x !== v && !x.closed && x.type === '출원' && x.code && x.code === v.code)) now['출원대기'].push(row(v, { ...o, desc: `[${tagName(v.typeTag)}]${desc(v)}` })); }
    else now[/조사서|작성/.test(v.typeTag) ? '초안작성예정' : '검토대기'].push(row(v, { ...o, desc: `[${tagName(v.typeTag)}]${desc(v)}` }));
  }
  // 같은 사건의 [OA검토]와 [기일]은 기일 한 줄로 합친다
  const seen = new Map();
  for (const r of now['OA검토'].sort((a, b) => (a.oa === '기일' ? 0 : 1) - (b.oa === '기일' ? 0 : 1))) { const k = r.code || r.client + r.desc; if (!seen.has(k)) seen.set(k, r); }
  now['OA검토'] = [...seen.values()];
  for (const g of [past, now]) for (const k in g) g[k].sort((a, b) => a.sort.localeCompare(b.sort) || a.code.localeCompare(b.code));
  const st = { 출원: 0, 제출: 1, 포기: 2 }; past['출원/제출'].sort((a, b) => st[a.status] - st[b.status]);
  return { mon, past, now, check, waiting, staff };
}

const HEAD = (x) => '<colgroup><col class="c-sec"><col class="c-cat"><col class="c-code"><col class="c-client"><col class="c-desc"><col class="c-status"><col class="c-date"><col class="c-due"><col class="c-etc"></colgroup><thead><tr><th>적요</th><th>구분</th><th>관리번호</th><th>출원인/의뢰인</th><th>업무내용</th><th>진행상황</th><th>수임/지시</th><th>마감/완료</th><th>기타 / 히스토리</th></tr></thead>'.replace('</colgroup>', x ? '<col style="width:28px"></colgroup>' : '</colgroup>');
const KEYS = ['code', 'client', 'desc', 'status', 'got', 'due', 'etc'], CLS = { code: 'ctr', status: 'ctr', got: 'ctr', due: 'ctr', etc: 'etc' };
function section(name, range, g, id, edit) {
  const total = Object.values(g).reduce((s, l) => s + l.length, 0);
  let first = true, html = '';
  for (const [cat, list] of Object.entries(g)) list.forEach((r, i) => {
    html += `<tr${edit ? ` data-r="${id}|${cat}|${i}" class="${r.old ? 'old' : r.isNew ? 'new' : ''}"` : ''}>${first ? `<td class="sec" rowspan="${total}"><div class="sec-title">${name}</div><div class="sec-date">(${range})</div></td>` : ''}${i === 0 ? `<td class="cat" rowspan="${list.length}">${cat}</td>` : ''}${KEYS.map((k) => `<td${CLS[k] ? ` class="${CLS[k]}"` : ''}${edit ? ` contenteditable="plaintext-only" data-f="${k}"` : ''}>${esc(r[k])}</td>`).join('')}${edit ? '<td class="x"><button type="button" title="이 줄 빼기" aria-label="이 줄 빼기">×</button></td>' : ''}</tr>`;
    first = false;
  });
  return `<table class="report-table">${HEAD(edit)}<tbody>${html || `<tr><td class="sec">${name}<br>(${range})</td><td colspan="8" class="ctr">해당 없음</td></tr>`}</tbody></table>`;
}
const CSS = `*{box-sizing:border-box;margin:0;padding:0}body{font-family:-apple-system,BlinkMacSystemFont,"Malgun Gothic","맑은 고딕",sans-serif;background:#e9ecef;color:#212529;font-size:12px;line-height:1.35;padding:24px 16px}
.toolbar{max-width:1400px;margin:0 auto 12px;display:flex;justify-content:flex-end}.toolbar button{background:#1d4ed8;color:#fff;border:1px solid #1e40af;padding:6px 12px;font-size:12px;border-radius:4px;cursor:pointer;font-family:inherit}
.sheet{width:1400px;margin:0 auto;background:#fff;border:1px solid #ced4da;box-shadow:0 4px 15px rgba(0,0,0,.1);padding:30px 35px}.wrap{overflow-x:auto}
.doc-header{display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:12px;border-bottom:2px solid #495057;padding-bottom:6px}.doc-title{font-size:22px;font-weight:900;letter-spacing:-.5px}.doc-meta{font-size:13px;font-weight:bold}
table.report-table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:11px;margin-bottom:16px}.report-table th,.report-table td{border:1px solid #495057;padding:4px 6px;word-break:break-all;vertical-align:middle}.report-table th{background:#f1f3f5;font-weight:bold;text-align:center}
.c-sec{width:85px}.c-cat{width:95px}.c-code{width:85px}.c-client{width:170px}.c-status{width:60px}.c-date{width:75px}.c-due{width:95px}.c-etc{width:220px}
td.sec{text-align:center;font-weight:bold;background:#f1f3f5;line-height:1.4}.sec-title{font-size:12px}.sec-date{white-space:nowrap;letter-spacing:-.3px;font-size:10.5px;color:#4b5563;font-weight:600;margin-top:3px}td.cat{text-align:center;font-weight:bold}td.ctr{text-align:center}td.etc{font-size:10.5px}
@page{size:A4 landscape;margin:10mm 8mm}@media print{body{background:#fff;padding:0}.toolbar{display:none}.sheet{width:100%;border:none;box-shadow:none;padding:0}.report-table th,.report-table td{border-color:#000;color:#000}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}.wrap{overflow:visible}thead{display:table-header-group}}`;
export const fileName = (mon) => `${mon.slice(2).replace(/-/g, '')} 주간업무보고서`;
const EDIT = 'body{padding:0;background:#fff}.sheet{border:0;box-shadow:none;padding:14px;width:1330px}td[data-f]:focus{outline:2px solid #1d4ed8;background:#eef2ff}td.x{border:0!important;width:26px;padding:0!important}td.x button{border:0;background:none;color:#c22c1b;font-size:17px;cursor:pointer;width:26px;height:26px}tr.new td[data-f]{background:#e0f2fe}tr.old td[data-f]{background:#fef9c3}';
/** edit: 앱 안 미리보기용(칸을 눌러 고치고 줄을 뺄 수 있다) */
export function toHtml(r, { toolbar = true, edit = false } = {}) {
  const m = r.mon;
  return `<!DOCTYPE html>
<html lang="ko"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${fileName(m)} - ${esc(r.staff)}</title><style>${CSS}${edit ? EDIT : ''}</style></head><body>
${toolbar ? '<div class="toolbar"><button onclick="window.print()">인쇄 / PDF 저장</button></div>' : ''}<div class="wrap"><div class="sheet"><div class="doc-header"><div class="doc-title">주간 업무 보고서</div><div class="doc-meta">작성자: ${esc(r.staff)} | 기준: ${m.slice(2).replace(/-/g, '.')}</div></div>
${section('지난주 실적', `${md(add(m, -7))} ~ ${md(add(m, -3))}`, r.past, 'past', edit)}${section('이번주 계획/현황', `${md(m)} ~ ${md(add(m, 4))}`, r.now, 'now', edit)}</div></div></body></html>`;
}

const flat = (s) => String(s || '').replace(/[\s()[\]/,.·_\-#]/g, '').toLowerCase();
/** 지난번 보고서(HTML의 표를 읽은 행)와 맞춰 본다: 캘린더에 없는 항목은 이어 붙이고, 새로 생긴 항목은 표시한다. */
export function merge(r, prev) {
  const codes = (x) => `${x.code} ${x.cat === '본출원예정' || x.later ? x.etc : ''}`.match(CODE) || [];
  const same = (a, b) => codes(a).some((c) => codes(b).includes(c)) || (flat(a.desc).length > 4 && (flat(b.desc).includes(flat(a.desc)) || (flat(b.desc).length > 4 && flat(a.desc).includes(flat(b.desc)))));
  const bare = (x) => ({ ...x, desc: x.desc.replace(/^(?:\[(?:디|디자인|상|외주|본출원|임시|분할|우선심사|부분|최후|재심사|확인)\])+/, '') });
  const mine = Object.values(r.now).flat().map((x) => [x, bare(x)]), ended = Object.values(r.past).flat().map(bare);
  for (const [x, b] of mine) x.isNew = !prev.some((p) => same(b, bare(p)));
  let kept = 0;
  for (const p of prev) {
    const b = bare(p);
    if (!r.now[p.cat] || p.cat === '출장/상담' || p.cat === 'OA검토' || mine.some(([, x]) => same(x, b)) || ended.some((x) => same(x, b))) continue;
    r.now[p.cat].push({ ...p, k: '', old: true }); kept++;
  }
  return { kept, fresh: mine.filter(([x]) => x.isNew).length };
}
/** 보고서 HTML에서 '이번주 계획/현황' 표의 행을 읽는다(브라우저의 DOMParser 문서를 받는다). */
export function readReport(doc) {
  const t = doc.querySelectorAll('table.report-table')[1]; if (!t) return null;
  const out = []; let cat = '';
  for (const tr of t.querySelectorAll('tbody tr')) {
    const c = tr.querySelector('td.cat'); if (c) cat = c.textContent.trim();
    const v = [...tr.children].filter((x) => !x.matches('.sec,.cat')).map((x) => x.textContent.trim());
    if (v.length === 7) out.push({ cat, code: v[0], client: v[1], desc: v[2], status: v[3], got: v[4], due: v[5], etc: v[6], sort: '9' });
  }
  return out;
}
