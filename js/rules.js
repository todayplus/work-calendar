// 제목 태그와 메모 형식 규칙 — 화면이나 저장소와 무관한 순수 함수만 둔다(tests/rules.test.mjs).
// 제목: [상태][담당자][유형][세부…]사건번호_고객사(담당자)_건명[이전번호](~기한)
import { memoDate, valid, make, add, today, dow, tail } from './dates.js';

// ---------- 유형 ----------
export const TYPES = [
  { id: '기일', tags: ['기일', '의/보', '의/보작성', '자진보정'] },
  { id: '등록', tags: ['등록'] },
  { id: 'OA검토', tags: ['OA검토', 'OA'] },
  { id: '출원', tags: ['출원', 'PCT개국진입'] },
  { id: '초안', tags: ['초안', '초안수정'] },
  { id: '우선심사', tags: ['우선심사', '일괄심사'] },
  { id: '선행조사', tags: ['선행조사', '선행조사보고서'] },
  { id: '검토', tags: ['검토'] },
  { id: '기타', tags: ['작성', '확인', '공지예외주장증명서류', '심사순위확인', '기술수요조사서'] },
  { id: '미팅', tags: [] },
  { id: '휴가', tags: [] },
];
export const typeIndex = Object.fromEntries(TYPES.map((t, i) => [t.id, i]));
const BASE2TYPE = {};
for (const t of TYPES) for (const g of t.tags) BASE2TYPE[g] = t.id;

// 새 일정에서 고르는 유형 태그(기본)
const BASE_TYPES = ['검토', '초안', '출원', '우선심사', '일괄심사', 'OA검토', '기일', '등록', '자진보정', '선행조사보고서', '확인', '작성', '심사순위확인', '공지예외주장증명서류', '기술수요조사서'];
// 세부 태그(기본): 이 순서대로 붙인다.
const BASE_GROUPS = [
  { label: '출원 종류', tags: ['본출원', '임시', '분할', 'PCT', '국내진입', '디자인', '상표', '공동'] },
  { label: '해외', tags: ['US', 'EP', 'CN', 'JP', 'VN', 'SA', 'FOA'] },
  { label: 'OA 성격', tags: ['최후', '부분', '재심사'] },
  { label: '진행 방식', tags: ['외주'] },
  { label: '내 태그', tags: [] },
];

// ---------- 사용자가 고친 태그 ----------
// 태그마다 바뀌지 않는 id(기본 태그는 원래 이름)와 제목에 적는 name을 따로 둔다. 코드는 id만 보므로 이름을 바꿔도 집계·보고서가 맞고,
// 예전 이름(old)으로 적힌 제목도 계속 알아본다.
export const TYPE_TAGS = [], DETAILS = []; // 화면에 보일 것(id). setTags가 채운다
let TAGSET, TAG2TYPE, NAME, TYPE_ID, DETAIL_ID, DETAIL_ORDER, KNOWN;
const BASE_IDS = new Set([...BASE_TYPES, ...BASE_GROUPS.flatMap((g) => g.tags)]);
/** cfg: { types: [{id,name,as,color,off,old}], groups: [{label, tags: [{id,name,off,old}]}] } 또는 비움(기본값) */
export function setTags(cfg) {
  const fix = (x) => ({ id: x.id, name: x.name || x.id, off: !!x.off, old: [...(x.old || [])], custom: !BASE_IDS.has(x.id) }), seen = new Set(), once = (x) => x && x.id && !seen.has(x.id) && seen.add(x.id);
  const types = (cfg?.types || []).filter(once).map((x) => ({ ...fix(x), as: BASE2TYPE[x.id] || (typeIndex[x.as] === undefined ? '기타' : x.as), color: Number.isInteger(x.color) ? x.color : null }));
  for (const id of BASE_TYPES) if (!seen.has(id) && seen.add(id)) types.push({ ...fix({ id }), as: BASE2TYPE[id], color: null });
  const groups = BASE_GROUPS.map((g) => ({ label: g.label, tags: (cfg?.groups?.find((x) => x.label === g.label)?.tags || []).filter(once).map(fix) }));
  BASE_GROUPS.forEach((g, n) => { for (const id of g.tags) if (!seen.has(id) && seen.add(id)) groups[n].tags.push(fix({ id })); });
  TAGSET = { types, groups };
  const details = groups.flatMap((g) => g.tags);
  TAG2TYPE = { ...BASE2TYPE }; for (const t of types) TAG2TYPE[t.id] = t.as;
  NAME = new Map([...types, ...details].map((t) => [t.id, t.name]));
  // 글자 → id. 예전 이름을 먼저 넣고 지금 이름으로 덮는다
  const index = (l) => { const m = new Map(); for (const t of l) { m.set(t.id, t.id); for (const o of t.old) if (!m.has(o)) m.set(o, t.id); } for (const t of l) m.set(t.name, t.id); return m; };
  TYPE_ID = index(types); for (const g of Object.keys(BASE2TYPE)) if (!TYPE_ID.has(g)) TYPE_ID.set(g, g); DETAIL_ID = index(details);
  for (const t of types) DETAIL_ID.delete(t.name); for (const t of details) if (TYPE_ID.get(t.name) !== undefined && !types.some((x) => x.name === t.name)) TYPE_ID.delete(t.name);
  DETAIL_ORDER = details.map((t) => t.id); KNOWN = new Set([...TYPE_ID.keys(), ...DETAIL_ID.keys(), '침해', '해외', '미팅']);
  TYPE_TAGS.splice(0, 99, ...types.filter((t) => !t.off).map((t) => t.id));
  DETAILS.splice(0, 99, ...groups.map((g) => ({ label: g.label, tags: g.tags.filter((t) => !t.off).map((t) => t.id) })).filter((g) => g.tags.length));
}
export const tagSet = () => structuredClone(TAGSET);
/** 저장할 모양. 기본값과 같으면 null */
export function packTags(set) {
  const one = (x) => ({ id: x.id, ...(x.name !== x.id && { name: x.name }), ...(x.off && { off: true }), ...(x.old.length && { old: x.old }), ...(x.custom && x.as && { as: x.as }), ...(Number.isInteger(x.color) && { color: x.color }) });
  const cfg = { types: set.types.map(one), groups: set.groups.map((g) => ({ label: g.label, tags: g.tags.map(one) })) };
  const base = { types: BASE_TYPES.map((id) => ({ id })), groups: BASE_GROUPS.map((g) => ({ label: g.label, tags: g.tags.map((id) => ({ id })) })) };
  return JSON.stringify(cfg) === JSON.stringify(base) ? null : cfg;
}
export const tagName = (id) => NAME.get(id) || id;
export const typeOfTag = (id) => TAG2TYPE[id] || (id ? '기타' : '');
/** 태그 이름으로 쓸 수 없으면 까닭을 돌려준다 */
export const badName = (n) => (!n ? '이름을 적어 주세요.' : /[[\]_]|^#/.test(n) ? '[ ] _ 와 맨 앞의 #은 쓸 수 없습니다.' : n.length > 16 ? '16자까지 쓸 수 있습니다.' : statusOf(n) ? '완료·포기·보류를 나타내는 글자라 쓸 수 없습니다.' : CODE.test(n) ? '관리번호와 모양이 같아 쓸 수 없습니다.' : '');
setTags(null);

// ---------- 상태 ----------
export const STATUS = {
  open: { label: '진행', tag: '' },
  done: { label: '완료', tag: '完' },
  reg: { label: '등록결정', tag: '登' },
  drop: { label: '포기', tag: '完-포기' },
  hold: { label: '보류', tag: '보류' },
};
function statusOf(tag) {
  if (/^(完|완)$/.test(tag)) return 'done';
  if (tag === '登') return 'reg';
  if (/^(完|완)-/.test(tag) || tag === '진행X') return 'drop';
  if (tag === '보류') return 'hold';
  return '';
}
const STATUS_RE = /^\s*\[(?:完|완|登|(?:完|완)-[^\]]*|진행X|보류)\]\s*/;
export const setStatus = (title, status) => {
  const rest = title.replace(STATUS_RE, '');
  const tag = STATUS[status].tag;
  return tag ? `[${tag}]${rest}` : rest;
};

// ---------- 제목 풀기 ----------
const CODE = /(?:SP|SD|ST)\d{2}-\d{3}(?:-\d)?(?!\d)|\d{2}OP(?:CT)?\d{4}[A-Z]{2}/;
const CODE_ONLY = new RegExp(`^(?:${CODE.source})(?:\\((.+)\\))?$`);

export function parseTitle(title) {
  let rest = String(title || '').trim();
  const r = { status: 'open', staff: '', typeTag: '', tags: [], body: '', prefix: '' };
  const all = rest;
  for (let n = 0; ; n++) {
    const m = rest.match(/^\s*\[([^\]]*)\]/);
    if (!m || /^#/.test(m[1])) break;
    const t = m[1].trim();
    if (n === 0 && statusOf(t)) r.status = statusOf(t);
    else if (!r.staff && !r.typeTag && !r.tags.length && /^[가-힣]{3}$/.test(t) && !KNOWN.has(t)) r.staff = t;
    else if (!r.typeTag && TYPE_ID.has(t)) r.typeTag = TYPE_ID.get(t);
    else if (KNOWN.has(t) || !CODE.test(t)) r.tags.push(DETAIL_ID.get(t) || t);
    else break;
    rest = rest.slice(m[0].length);
  }
  r.body = rest.trim();
  r.prefix = all.slice(0, all.length - rest.length);
  return r;
}

export function composeTitle({ status = 'open', staff = '', typeTag = '', tags = [], body = '' }) {
  const known = DETAIL_ORDER.filter((t) => tags.includes(t));
  const extra = tags.filter((t) => !DETAIL_ORDER.includes(t));
  const list = [STATUS[status].tag, staff, typeTag && tagName(typeTag), ...known.map(tagName), ...extra].filter(Boolean);
  return list.map((t) => `[${t}]`).join('') + body.trim();
}

const DUE = /\(~\s*(?:(\d{2,4})\.)?\s*(\d{1,2})\.\s*(\d{1,2})\.?\)/g;
export function dueOf(body, baseDate) {
  let hit = '';
  for (const m of body.matchAll(DUE)) {
    const y = m[1] ? (m[1].length === 2 ? '20' + m[1] : m[1]) : baseDate.slice(0, 4);
    const d = make(y, m[2], m[3]);
    if (valid(d)) hit = d;
  }
  return hit;
}
export function setDue(body, date) {
  const clean = body.replace(DUE, '').trimEnd();
  return date ? clean + tail(date) : clean;
}

// 고객사 별칭: 설정에서 '짧은이름=정식이름'으로 넣는다(코드에는 고객사 이름을 두지 않는다).
let ALIAS = {};
export const setAliases = (text) => {
  ALIAS = {};
  for (const l of String(text || '').split('\n')) { const i = l.indexOf('='); if (i > 0) ALIAS[l.slice(0, i).trim()] = l.slice(i + 1).trim(); }
};
function clientOf(part) {
  let c = part;
  const corp = c.match(/^[가-힣]+법인\((.+)\)$/);
  if (corp) c = corp[1];
  c = c.replace(/\([^)]*\)/g, '').replace(/^㈜|^주식회사\s*/, '').replace(/\+.*$/, '')
    .replace(/\s*(대표원장|대표님|대표|부사장님|부사장|상무|전무|이사|부장|팀장|교수)$/, '').replace(/^\d+\.\s*/, '').trim();
  return ALIAS[c] || c;
}

/** 일정 한 건(lite)을 화면에서 쓰는 모양으로 푼다. */
export function derive(l) {
  const title = (l.summary || '(제목 없음)').trim();
  const p = parseTitle(title);
  let type = typeOfTag(p.typeTag);
  const tagged = !!(p.staff || p.typeTag);
  if (!type) {
    if (/연차|휴가|반차/.test(title) && title.length < 24) type = '휴가';
    else if (l.t0 || !tagged) type = l.t0 || /미팅|회의|방문|내방|면담|세미나|컨설팅/.test(title) ? '미팅' : '기타';
    else type = '기타';
  }
  const work = tagged || !!p.typeTag;
  const body = p.body.replace(/^((?:SP|SD|ST)\d{2}-\d{3})\//, '$1_');
  const code = (body.match(CODE) || [''])[0];
  let client = '', name = body;
  if (work) {
    const parts = body.split('_').map((s) => s.trim()).filter(Boolean);
    const rest = [];
    for (const s of parts) { const m = s.match(CODE_ONLY); if (!m) rest.push(s); else if (m[1]) rest.unshift(m[1]); }
    if (rest.length > 1) { client = clientOf(rest[0]); name = rest.slice(1).join('_'); } else { name = rest.join('_'); if (/^[^()]+\([^)]*(대표|상무|전무|이사|부장|본부장|팀장|교수|수석|실장|차장|과장)[^)]*\)$/.test(name)) client = clientOf(name); }
    name = name.replace(DUE, '').replace(new RegExp(`\\[(?:${CODE.source})[^\\]]*\\]`, 'g'), '').replace(/\s+/g, ' ').trim() || body;
  }
  const refs = [...body.matchAll(new RegExp(CODE.source, 'g'))].map((m) => m[0]).filter((c) => c !== code);
  const right = !work ? '' : p.tags.includes('상표') || /\[상표\]/.test(title) ? '상표'
    : p.tags.includes('디자인') || /^SD/.test(code) || (type === '검토' && /디자인/.test(name) && !/특허/.test(title)) ? '디자인' : '특허';
  // 배지에 적을 권리. 번호도 없고 제목에도 없는 검토·기타 업무는 아직 정해지지 않은 것으로 보고 비운다(통계는 right를 쓴다)
  const badge = !work || /^(미팅|휴가)$/.test(type) || (/^(검토|기타)$/.test(type) && right === '특허' && !code && !/특허/.test(title)) ? '' : right;
  // 배지 글자와 색: 이름을 바꿨거나 새로 만든 유형은 그 이름으로 보인다
  const def = p.typeTag && TAGSET.types.find((t) => t.id === p.typeTag), tl = def && (def.custom || def.name !== def.id) ? def.name : p.typeTag && type === '기타' ? p.typeTag.slice(0, 4) : l.t0 && type === '미팅' ? l.t0 : type;
  const closed = p.status === 'done' || p.status === 'reg' || p.status === 'drop';
  // 완료일: 메모의 마지막 날짜 줄이 일정일 90일 전 ~ 오늘 사이면 그 날짜, 아니면 일정 날짜
  let done = '';
  if (closed) { done = l.s; const d = l.ml && l.ml.d; if (d && d >= add(l.s, -90) && d <= today()) done = d; }
  return {
    ...l, title, type, ti: typeIndex[type], tl, tc: def?.color ?? typeIndex[type], status: p.status, closed, done, staff: p.staff, typeTag: p.typeTag, tags: p.tags,
    body: p.body, code, refs, client, name, due: type === '기일' ? l.s : dueOf(body, l.s), right, badge, work,
    abroad: p.tags.some((t) => /^(US|EP|CN|JP|VN|SA|FOA|PCT|해외)$/.test(t)) || /OP/.test(code),
    out: p.tags.includes('외주'),
  };
}

// ---------- 색 ----------
export const colorFor = (typeTag, status) => (status === 'reg' || typeTag === '등록' ? '9' : typeTag === '기일' ? '11' : '');

// ---------- 메모 ----------
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ENT = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unent = (s) => s.replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/gi, (m, d, x, n) => {
  const c = d ? +d : x ? parseInt(x, 16) : 0;
  if (c) return c === 160 ? ' ' : c <= 0x10ffff ? String.fromCodePoint(c) : m;
  return ENT[n?.toLowerCase()] ?? m;
});
const strip = (h) => unent(h.replace(/<[^>]*>/g, '')).replace(/\s+$/, '');
const RICH = /<(p|br|div|li|tr|table|span|a|b|i|u|style|ul|ol)\b/i;

/** 메모 HTML을 줄 단위로 자른다. 원래 HTML 조각을 함께 들고 있어, 고치지 않은 줄은 서식 그대로 다시 쓴다. */
export function blocks(html) {
  const src = String(html || '');
  const style = (src.match(/^\s*(?:<style[\s\S]*?<\/style>\s*)+/i) || [''])[0];
  const body = src.slice(style.length).replace(/<style[\s\S]*?<\/style>/gi, '');
  if (!RICH.test(src)) return { style: '', plain: true, items: body ? body.replace(/\r/g, '').split('\n').map((t) => ({ text: unent(t).trimEnd(), html: t })) : [] };
  const hasBlock = /<(p|br|div|li|tr)\b/i.test(body);
  const flat = hasBlock ? body.replace(/[ \t]*\r?\n[ \t]*/g, ' ') : body.replace(/\r?\n/g, '<br>');
  const tok = flat.split(/(<\/p>|<br\s*\/?>|<\/div>|<\/li>|<\/tr>|<\/h\d>)/i);
  const items = [];
  for (let i = 0; i < tok.length; i += 2) {
    const cur = tok[i], delim = tok[i + 1] || '';
    const text = strip(cur).replace(/^ +/, (m) => (cur.includes('&nbsp;') ? m : ''));
    if (!text && items.length && !/<(p|div|li|tr|h\d)\b/i.test(cur) && !/&nbsp;/.test(cur) && !/^<br/i.test(delim)) { items[items.length - 1].html += cur + delim; continue; }
    if (!cur.trim() && !delim) continue;
    items.push({ text, html: cur + delim });
  }
  return { style, plain: false, items };
}
export const htmlToText = (html) => blocks(html).items.map((b) => b.text).join('\n').replace(/\s+$/, '');

const SIMPLE = /^\s*<p\b[^>]*>(?:(?!<\/?(?:p|div|table|tbody|td|tr|ul|ol|li)\b)[\s\S])*<\/p>\s*$/i;
const para = (line, cls) => `<p${cls ? ' class="Normal "' : ''}>${line.trim() ? esc(line) : '&nbsp;'}</p>`;
export const textToHtml = (text) => (text.trim() ? text.replace(/\s+$/, '').split('\n').map((l) => para(l)).join('') : '');

/** 메모 전체를 고쳤을 때: 앞뒤로 그대로인 줄은 원래 서식을 살리고, 바뀐 가운데만 새로 쓴다. */
export function mergeMemo(html, newText) {
  const b = blocks(html);
  while (b.items.length && !b.items[b.items.length - 1].text) b.items.pop();
  const next = newText.replace(/\r/g, '').replace(/\s+$/, '').split('\n').map((l) => l.trimEnd());
  if (b.plain || !b.items.length) return textToHtml(newText);
  const cls = /class="Normal/.test(html);
  let a = 0; while (a < b.items.length && a < next.length && b.items[a].text === next[a]) a++;
  let z = 0; while (z < b.items.length - a && z < next.length - a && b.items[b.items.length - 1 - z].text === next[next.length - 1 - z]) z++;
  const cut = b.items.slice(a, b.items.length - z);
  if (!cut.every((x) => SIMPLE.test(x.html))) return b.style + next.map((l) => para(l, cls)).join('');
  return b.style + b.items.slice(0, a).map((x) => x.html).join('') + next.slice(a, next.length - z).map((l) => para(l, cls)).join('')
    + b.items.slice(b.items.length - z).map((x) => x.html).join('');
}
/** 메모 끝에 경과를 덧붙인다(앞 내용은 한 글자도 바꾸지 않는다). */
export function appendMemo(html, lines) {
  const b = blocks(html);
  const cls = /class="Normal/.test(html || '');
  const add_ = lines.map((l) => para(l, cls)).join('');
  if (!b.items.some((x) => x.text)) return b.style + add_;
  const base = b.plain ? textToHtml(htmlToText(html)) : html;
  const blank = !b.plain && !b.items[b.items.length - 1].text;
  return base + (blank ? '' : para('', cls)) + add_;
}
export const appendText = (text, lines) => (text.trim() ? text.replace(/\s+$/, '') + '\n\n' : '') + lines.join('\n');

const LOG = /^(?:20)?(\d{2})\.\s?(\d{1,2})\.\s?(\d{1,2})(?=[\s_(.]|$)/;
// 요일 없이 앞 날짜로 되돌아가는 줄은 붙여 넣은 메일 본문의 문장이다(예: '25.12.22 임시출원했던 …').
export const DAY = /^[\d.\s]+\([일월화수목금토]\)/;
export function memoInfo(text) {
  let ml = null, app = '';
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim(); if (!line) continue;
    const m = line.match(LOG);
    if (m) { const d = make('20' + m[1], m[2], m[3]); if (valid(d) && !(ml && d < ml.d && !DAY.test(line))) ml = { d, line: line.slice(0, 90) }; }
    if (!app) { const a = line.match(/\b(?:10|20|30|40)-20\d{2}-\d{7}\b/); if (a) app = a[0]; }
  }
  return { ml, app };
}
export const logLine = (date, phrase) => `${memoDate(date)} ${phrase}`.trim();

export const PHRASES = {
  검토: ['검토의견송부', '메일접수', '내방 상담', '진행 요청(FROM )', '견적서, 계약서, 필요정보 요청메일 발송'],
  초안: ['초안송부', '외주의뢰(TO )', '외주파일접수(FROM )', '리마인드 송부', '초안컨펌, 출원지시(FROM )'],
  출원: ['출원완료', '견적서, 계약서, 필요정보 요청메일 발송', '계약서, 인적정보 접수', '초안컨펌, 출원지시(FROM )'],
  우선심사: ['우선심사신청 완료', '신청서 송부', '추가자료 접수'],
  OA검토: ['검토보고서 송부', 'OA대응요청', '보정안 컨펌', '리마인드 송부'],
  기일: ['의견서,보정서 제출', '보정안 컨펌', '기일연장 신청', 'OA대응요청'],
  등록: ['등록결정', '등록료 납부 안내'],
  선행조사: ['보고서 송부', '메일접수'],
  기타: ['완료', '메일접수', '메일 발송'],
  미팅: ['미팅 완료', '회의록 송부'],
  휴가: [],
};
export const MEMO_HEAD = {
  기일: '10-2026-\n2026.  출원\n29.2\n  심사관(042-481-)\n제출기일 : ',
  디자인기일: '30-2026-\n2026.  출원\n제 류\n  심사관(042-481-)\n제출기일 : ',
};

// 다음 단계: 같은 본문과 메모를 이어받아 새 일정을 만든다.
export function nextSteps(ev) {
  const keep = (drop) => ev.tags.filter((t) => !drop.includes(t));
  const s = [];
  if (ev.type === '검토' || ev.type === '선행조사') s.push({ label: '초안', typeTag: '초안', tags: keep([]) });
  if (ev.type === '초안') s.push({ label: '출원', typeTag: '출원', tags: keep([]) });
  if (ev.type === '출원') {
    if (ev.tags.includes('임시') && ev.code) s.push({ label: '본출원 초안', typeTag: '초안', tags: ['본출원', ...keep(['임시', '외주'])], main: true });
    s.push({ label: '우선심사', typeTag: '우선심사', tags: keep(['외주']) });
  }
  if (ev.type === '우선심사' || ev.type === '출원') s.push({ label: 'OA검토', typeTag: 'OA검토', tags: keep(['외주', '본출원', '임시', '분할']) });
  if (ev.type === 'OA검토') s.push({ label: '기일', typeTag: '기일', tags: keep([]) });
  if (['우선심사', '기일'].includes(ev.type)) s.push({ label: '등록', typeTag: '등록', tags: keep(['외주', 'FOA']), status: 'reg' });
  return s;
}

// ---------- 빠른 입력: "내일 초안 가온테크_자동 급수 장치 ~27.1.13" ----------
export function parseQuick(text, base = today(), bare = false) { // bare: 날짜·시각만 읽고 업무 태그는 찾지 않는다
  let s = ' ' + text.trim() + ' ';
  const r = { date: base, t0: '', typeTag: '', tags: [], body: '', due: '' };
  const take = (re, fn) => { const m = s.match(re); if (m && fn(m) !== false) s = s.replace(m[0], ' '); };
  take(/\s\(?~\s*(?:(\d{2})\.)?(\d{1,2})[./](\d{1,2})\)?\s/, (m) => {
    let d = make(m[1] ? '20' + m[1] : base.slice(0, 4), m[2], m[3]);
    if (!m[1] && d < base) d = make(+base.slice(0, 4) + 1, m[2], m[3]);
    if (!valid(d)) return false; r.due = d;
  });
  take(/\s(오늘|내일|모레|글피)\s/, (m) => { r.date = add(base, { 오늘: 0, 내일: 1, 모레: 2, 글피: 3 }[m[1]]); });
  take(/\s(이번\s?주|다음\s?주|다다음\s?주)?\s?([월화수목금토일])요일\s|\s(이번\s?주|다음\s?주|다다음\s?주)\s?([월화수목금토일])?\s/, (m) => {
    const w = (m[1] || m[3] || '').replace(/\s/g, ''), k = m[2] || m[4] || '월';
    const want = (['일', '월', '화', '수', '목', '금', '토'].indexOf(k) + 6) % 7, cur = (dow(base) + 6) % 7;
    const wk = { 이번주: 0, 다음주: 7, 다다음주: 14 }[w];
    r.date = add(base, wk === undefined ? (want - cur + 7) % 7 : want - cur + wk);
  });
  take(/\s(?:(\d{2,4})[.\-/])?(\d{1,2})[./](\d{1,2})(?:\([일월화수목금토]\))?\s|\s(\d{1,2})월\s?(\d{1,2})일\s/, (m) => {
    const mo = m[2] || m[4], da = m[3] || m[5];
    let d = make(m[1] ? (m[1].length === 2 ? '20' + m[1] : m[1]) : base.slice(0, 4), mo, da);
    if (!m[1] && d < add(base, -60)) d = make(+base.slice(0, 4) + 1, mo, da);
    if (!valid(d)) return false; r.date = d;
  });
  take(/\s(오전|오후)?\s?(\d{1,2})시(?:\s?(\d{1,2})분|\s?(반))?\s|\s(\d{1,2}):(\d{2})\s/, (m) => {
    let h = +(m[2] || m[5]); const mi = m[6] ? +m[6] : m[4] ? 30 : +(m[3] || 0);
    if (m[1] === '오후' && h < 12) h += 12; else if (m[1] === '오전' && h === 12) h = 0; else if (!m[1] && m[2] && h >= 1 && h <= 7) h += 12;
    if (h > 23 || mi > 59) return false;
    r.t0 = `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
  });
  if (!r.t0 && !bare) {
    const word = (t) => new RegExp(`\\s\\[?${tagName(t).replace(/[.*+?^${}()|\\/-]/g, '\\$&')}\\]?\\s`);
    for (const t of [...TYPE_TAGS].sort((a, b) => tagName(b).length - tagName(a).length)) { const re = word(t); if (re.test(s)) { r.typeTag = t; s = s.replace(re, ' '); break; } }
    for (const t of DETAIL_ORDER) { const re = word(t); if (re.test(s)) { r.tags.push(t); s = s.replace(re, ' '); } }
  }
  r.body = s.trim().replace(/\s+/g, ' ');
  if (r.due) r.body = setDue(r.body, r.due);
  return r;
}
