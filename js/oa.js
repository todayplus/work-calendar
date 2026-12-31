// 의견제출통지서 PDF 읽기 — 파일은 이 기기 안에서만 읽고 어디에도 보내지 않는다.
// readPdf()는 필요할 때만 vendor/pdfjs를 불러오고, 나머지는 화면과 무관한 순수 함수다(tests/oa.test.mjs).
import { make, valid, addMonths, memoDate, diff } from './dates.js';

/** pdf.js 글자 조각을 줄 단위로 모은다. */
export function toLines(items) {
  const rows = [];
  for (const it of items) {
    if (!it.str || !it.str.trim()) continue;
    const x = it.transform[4], y = it.transform[5], h = Math.abs(it.transform[3]) || it.height || 10;
    let r = rows.find((q) => Math.abs(q.y - y) < h * 0.45);
    if (!r) rows.push((r = { y, a: [] }));
    r.a.push({ x, w: it.width || 0, h, s: it.str });
  }
  return rows.sort((a, b) => b.y - a.y).map((r) => {
    let out = '', end = null;
    for (const c of r.a.sort((a, b) => a.x - b.x)) { if (end !== null && c.x - end > c.h * 0.22) out += ' '; out += c.s; end = c.x + c.w; }
    return out.replace(/\s+/g, ' ').trim();
  });
}
/** 줄 목록을 돌려준다. 글자 정보가 없으면 그림으로 그려 글자를 인식한다(lines.ocr = true). say: 진행 상황 알림 */
export async function readPdf(file, say) {
  const lib = await import('../vendor/pdfjs/pdf.min.mjs');
  lib.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  const task = lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false });
  try {
    const doc = await task.promise, lines = [];
    for (let i = 1; i <= Math.min(doc.numPages, 60); i++) lines.push(...toLines((await (await doc.getPage(i)).getTextContent()).items));
    if ((lines.join('').match(/[가-힣]/g) || []).length < 20) { const { ocrPdf } = await import('./ocr.js'); return Object.assign(await ocrPdf(doc, say), { ocr: true }); }
    return lines;
  } finally { task.destroy(); }
}

const ymd = (m) => { const d = m ? make(m[1], m[2], m[3]) : ''; return valid(d) ? d : ''; };
const NO = /\b((?:10|20|30|40)-(?:19|20)\d{2}-\d{7})\b/;

/** 인식한 글자 다듬기: 띄어 쓴 항목 이름을 붙이고, 자주 틀리는 글자와 군더더기를 고친다. 값(번호·날짜·이름)은 건드리지 않는다. */
const LABELS = ['발송번호', '발송일자', '제출기일', '출원인성명', '출원인명칭', '출원번호', '출원일자', '발명의명칭', '고안의명칭', '디자인의대상이되는물품', '물품의명칭'].map((l) => [new RegExp('^[^가-힣0-9]{0,4}' + [...l].map((c, i) => (l === '출원일자' && i === 3 ? '[자사지]' : c)).join('[\\s_.,·|\'`]{0,5}') + '[\\s_.:,·|]*'), { 출원인성명: '출원인 성명', 출원인명칭: '출원인 명칭', 발명의명칭: '발명의 명칭', 고안의명칭: '고안의 명칭' }[l] || l]);
export function tidy(lines) {
  return lines.map((x) => {
    let l = x.replace(/\s+/g, ' ').trim(); if (!l) return '';
    for (const [re, to] of LABELS) if (re.test(l)) { l = l.replace(re, to + ' '); break; }
    l = l.replace(/^[<«《\s]*<?\s*안\s*내\s*[>»》\s]+$/, '<< 안내 >>').replace(/제\s?(\d+)\s?소(?=[\s제의에]|$)/g, '제$1조').replace(/(\d+)\s?소(?=\s?제\s?\d+\s?항)/g, '$1조').replace(/(^|[^\d-])([1-4]0)(20\d{2}-\d{7})(?!\d)/g, '$1$2-$3').replace(/(제\d+조(?:의\d+)?\s?제\d+)\s?[한함](?![가-힣]*자)/g, '$1항').replace(/\b(\d{4})\.\s?(\d{1,2})\.\s?(\d{1,2})\./g, '$1.$2.$3.');
    const s = l.match(/^[^가-힣]*(\S*(?:심사\S*|추진단|팀|과|국))\s*[_.,|]?\s*심\s?사\s?관\s+([가-힣]{2,4})(?![가-힣])/); return s ? `${s[1]} 심사관 ${s[2]}` : l;
  }).filter(Boolean);
}
/** 문서 종류. 이름은 이 순서로 찾는다(앞쪽 1500자 → 파일 이름). record: 기일이 없어 경과만 적는 문서 */
const KINDS = [['의견제출통지서', /의견제출통[지시]서/], ['거절결정서', /거절결정서/], ['우선심사결정서', /우선심사(?:신청)?(?:에대한)?결정(?:서|통지|안내)/, '우선심사결정'], ['등록결정서', /(?:특허|등록)결정서/, '등록결정'], ['출원번호통지서', /출원번호통[지시]서/, '출원번호통지서 접수'], ['보정요구서', /보정요구서/, '보정요구서 접수']];
export const recordText = (kind) => KINDS.find((k) => k[0] === kind)?.[2] || '';
/** 통지서 줄 목록에서 등록에 필요한 값을 뽑는다. 못 찾은 값은 빈 글자로 두고 missing에 적는다. */
export function parseNotice(lines, file = '') {
  const L = lines.map((l) => l.trim()).filter(Boolean), C = L.map((l) => l.replace(/\s/g, '')), all = C.join('\n'), one = C.join('');
  const r = { kind: '', appNo: '', appDate: '', sent: '', due: '', applicant: '', name: '', final: false, partial: false, laws: [], team: '', examiner: '', tel: '', right: '특허' };
  const head = one.slice(0, 1500), fname = file.normalize('NFC').replace(/\s/g, '');
  r.kind = (KINDS.find((k) => k[1].test(head)) || (/다음과같은거절이유가있어/.test(head) && KINDS[0]) || KINDS.find((k) => k[1].test(fname)) || [''])[0];
  const no = all.match(/출원번호:?((?:10|20|30|40)-\d{4}-\d{7})/) || L.join('\n').match(NO); if (no) r.appNo = no[1];
  if (lines.ocr) { const n = {}; for (const m of all.matchAll(/(?:10|20|30|40)-(?:19|20)\d{2}-\d{7}/g)) n[m[0]] = (n[m[0]] || 0) + 1; const top = r.kind === '의견제출통지서' ? Object.entries(n).sort((a, b) => b[1] - a[1])[0] : null; if (top?.[1] > 1) r.appNo = top[0]; } // 쪽마다 적힌 번호 중 가장 많이 나온 것
  const fno = fname.match(/(?:10|20|30|40)-(?:19|20)\d{2}-\d{7}/)?.[0]; if (fno && (!r.appNo || (lines.ocr && r.appNo !== fno))) { r.read = r.appNo; r.appNo = fno; } // 인식한 번호보다 파일 이름의 번호를 믿고, 다르면 알린다
  r.right = /^30-/.test(r.appNo) ? '디자인' : /^40-/.test(r.appNo) ? '상표' : '특허';
  const D = '(\\d{4})[.\\-년](\\d{1,2})[.\\-월](\\d{1,2})';
  r.sent = ymd(all.match(new RegExp('발송일자:?' + D))); r.due = ymd(all.match(new RegExp('(?:의견서)?제출기일:?' + D))) || ymd(one.match(new RegExp('제출기일\\(' + D)));
  if (lines.ocr && r.due) { // 제출기일은 문서에 여러 번 적힌다. 서로 다르게 읽혔으면 비워 두고 사람이 확인하게 한다
    const d = new Set([...one.matchAll(new RegExp('제출기일[:(]?' + D, 'g'))].map(ymd).filter(Boolean)); if (d.size > 1 || (r.sent && r.due <= r.sent)) { r.due = ''; r.clash = [...d]; }
  }
  r.appDate = ymd(all.match(new RegExp('출원일자:?' + D)));
  // 출원인: '출원인 성명 ○○ (특허고객번호…)'
  const ai = C.findIndex((l) => /^출원인(?:성명|명칭)/.test(l));
  if (ai >= 0) r.applicant = L[ai].replace(/^출\s*원\s*인\s*(?:성\s*명|명\s*칭)\s*:?\s*/, '').replace(/\(\s*특허고객번호.*$/, '').trim();
  // 명칭: 다음 줄로 이어지면 번호로 시작하는 본문 전까지 붙인다
  const ni = C.findIndex((l) => /^(?:발명의명칭|고안의명칭|디자인의대상이되는물품|물품의?명칭|상품류)/.test(l));
  if (ni >= 0) {
    r.name = L[ni].replace(/^(?:발\s*명\s*의\s*명\s*칭|고\s*안\s*의\s*명\s*칭|디\s*자\s*인\s*의\s*대\s*상\s*이\s*되\s*는\s*물\s*품|물\s*품\s*의?\s*명\s*칭)\s*:?\s*/, '');
    for (let i = ni + 1; i < Math.min(ni + 4, L.length); i++) { if (/^(?:<<|지\s*식\s*재|특\s*허\s*청|\d\s*\.|이\s*출원|\[|□|출\s*원|심\s*사|발\s*명|일부심사|제\d+류)/.test(L[i])) break; r.name += ' ' + L[i]; }
    r.name = r.name.trim();
  }
  r.final = /최후거절이유/.test(one);
  // 거절이유: 심사결과 표(없으면 본문)에서 조문을 읽어 29.2 꼴로 적는다
  const a = one.indexOf('[심사결과]'), z = one.indexOf('[구체적인거절이유]'), box = a >= 0 && z > a ? one.slice(a, z) : one.slice(0, one.indexOf('<<안내>>') > 0 ? one.indexOf('<<안내>>') : undefined);
  r.partial = /(?:특허|등록)(?:가|이)?가능한?청구항/.test(box) || (!/청구항전항|청구항전체/.test(box) && covers(box) === false);
  const laws = new Set();
  for (const part of box.split('청구항')) { // 청구항 번호(제3항)와 조문의 항을 섞지 않도록 끊어서 읽는다
    let art = '', hang = '';
    for (const m of part.matchAll(/제(\d+)조(의\d+)?(?:제(\d+)항)?(?:제(\d+)호)?|(?<=[,및·])제(\d+)항(?:제(\d+)호)?|(?<=[,및·])제(\d+)호/g)) {
      if (m[1]) { art = ['63', '47', '66'].includes(m[1]) ? '' : m[1] + (m[2] || ''); hang = m[3] || ''; } else if (m[5]) hang = m[5];
      if (art) laws.add([art, hang, m[4] || m[6] || m[7]].filter(Boolean).join('.'));
    }
  }
  r.laws = [...laws].filter((x) => ![...laws].some((y) => y !== x && y.startsWith(x + '.')));
  if (lines.ocr && !r.laws.some((x) => x.includes('.')) && r.right !== '디자인') { const l = [...one.matchAll(/특허법제(\d+)조(의\d+)?제(\d+)항(?:제(\d+)호)?(?:에따라|의규정에|에의|을|를)/g)].filter((m) => !['63', '47', '66'].includes(m[1])).map((m) => [m[1] + (m[2] || ''), m[3], m[4]].filter(Boolean).join('.')); if (l.length) r.laws = [...new Set(l)]; }
  if (r.right === '디자인') { const w = []; if (/공업상이용/.test(one)) w.push('공업상 이용가능성'); if (/쉽게창작|창작비용이/.test(one)) w.push('창작비용이성'); if (/물품류(?:구분|가)/.test(one)) w.push('물품류 구분'); if (w.length) r.laws = w; }
  // 심사관: 맨 끝 서명('○○심사과 심사관 홍길동')과 안내의 대표번호
  for (let i = L.length - 1; i >= 0 && !r.examiner; i--) { const m = L[i].match(/^(\S*(?:심사\S*|추진단|팀|과))?\s*심\s*사\s*관\s*:?\s*([가-힣]{2,4})$/) || L[i].match(/^(\S*(?:심사\S*|팀|과))\s+심사관\s+([가-힣]{2,4})\b/); if (m) { r.team = m[1] || ''; r.examiner = m[2]; } }
  const t = one.match(/(?:특허청|지식재산처)([가-힣A-Za-z0-9·]{2,24}?(?:과|팀|단|국))[^0-9]{0,6}(042-?\d{3,4}-?\d{4})/) || one.match(/()☎?(042-?\d{3,4}-?\d{4})/);
  if (t) { r.tel = t[2].replace(/^(042)-?(\d{3,4})-?(\d{4})$/, '$1-$2-$3'); if (!r.team) r.team = t[1]; }
  r.missing = [['출원번호', r.appNo], ['제출기일', r.due], ['거절이유 조문', r.laws.length], ['심사관', r.examiner]].filter(([, v]) => !v).map(([k]) => k);
  return r;
}
// 심사 대상 청구항이 모두 거절됐는지: 숫자를 펼쳐 비교. 판단할 수 없으면 null
export function covers(box) {
  const set = (s) => { const o = new Set(); for (const m of s.matchAll(/(\d+)(?:항)?(?:[-~∼]|내지제?)(\d+)|(\d+)/g)) { if (m[1]) for (let i = +m[1]; i <= Math.min(+m[2], +m[1] + 200); i++) o.add(i); else o.add(+m[3]); } return o; };
  const t = box.match(/심사대상청구항:?((?:제?\d+항?(?:[-~∼,및]|내지)?)+)/); if (!t) return null;
  const table = box.split('관련법조항').slice(1).join(''), rej = [...table.matchAll(/청구항((?:제?\d+항?(?:[-~∼,및]|내지)?)+)/g)].map((m) => m[1]).join(',');
  if (!rej) return null;
  const all = set(t[1]), bad = set(rej); return [...all].every((n) => bad.has(n));
}

/** 메모 머리말(기존 [기일]·[OA검토] 메모와 같은 순서) */
export function noticeMemo(p, prev = '') {
  const pri = prev.split('\n').map((l) => l.trim()).find((l) => /^(?:20)?\d{2}\.\d{1,2}\.\d{1,2}\S*\s*우선심사\s*결정/.test(l));
  const pm = pri?.match(/^(?:20)?(\d{2})\.(\d{1,2})\.(\d{1,2})/), priLine = pm ? `20${pm[1]}.${pm[2].padStart(2, '0')}.${pm[3].padStart(2, '0')} 우선심사결정` : '';
  return [p.appNo, p.appDate && p.appDate.replace(/-/g, '.') + ' 출원', priLine, p.final && '최후', p.partial && '부분', ...p.laws,
    p.examiner || p.team ? `${p.team} ${p.examiner} 심사관${p.tel ? `(${p.tel})` : ''}`.trim() : '', `제출기일 : ${p.due ? memoDate(p.due) : ''}`].filter(Boolean).join('\n');
}

const norm = (s) => s.replace(/[\s()[\]/,.·_\-]/g, '').toLowerCase();
/** 같은 사건 찾기: 출원번호가 메모에 있으면 확실, 없으면 명칭이 같은 일정 */
export function findCase(p, views, memos) {
  const sure = [], maybe = [], nm = norm(p.name);
  for (const v of views) {
    if (!v.work) continue;
    if (p.appNo && (v.app === p.appNo || (memos.get(v.k) || '').includes(p.appNo))) sure.push(v);
    else if (nm.length > 5 && norm(v.name).includes(nm)) maybe.push(v);
  }
  const rank = (a, b) => (/^(?:SP|SD)/.test(b.body) - /^(?:SP|SD)/.test(a.body)) || b.s.localeCompare(a.s), seen = new Set();
  const uniq = (l) => l.sort(rank).filter((v) => !seen.has(v.body) && seen.add(v.body));
  return { sure: uniq([...sure]), maybe: uniq([...maybe]), all: sure };
}
export const newBody = (p) => `${p.applicant.replace(/\(주\)|㈜|주식회사|유한회사/g, '').trim() || '고객사'}_${p.name || '건명'}`;
export const extendLimit = (p) => (p.due ? addMonths(p.due, 4) : '');
export const daysLeft = (p, t) => (p.due ? diff(t, p.due) : null);

