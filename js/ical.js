// iCalendar(.ics) 읽기·만들기·고치기·반복 펼치기. 시각은 모두 한국 시각의 'YYYY-MM-DD'와 'HH:MM' 글자로 바꿔 쓴다.
import { add, addMonths, dow, make as ymd, monthEnd, weekStart, diff, valid } from './dates.js';

const unesc = (s) => s.replace(/\\([\\;,nN])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c));
const escT = (s) => s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([;,])/g, '\\$1');
const PROP = /^([\w-]+)((?:;[\w-]+=(?:"[^"]*"|[^";:,]*)(?:,(?:"[^"]*"|[^";:,]*))*)*):([\s\S]*)$/;
const lines = (ics) => ics.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n').filter(Boolean);
const prop = (l) => { const m = l.match(PROP); if (!m) return null; const p = {}; for (const x of m[2].matchAll(/;([\w-]+)=("[^"]*"|[^;]*)/g)) p[x[1].toUpperCase()] = x[2].replace(/^"|"$/g, ''); return { n: m[1].toUpperCase(), p, v: m[3] }; };
const enc = new TextEncoder();
const fold = (l) => { let out = '', n = 0; for (const c of l) { const b = enc.encode(c).length; if (n + b > 74) { out += '\r\n '; n = 1; } out += c; n += b; } return out; };
const join = (a) => a.map(fold).join('\r\n') + '\r\n';

// ---------- 시각 ----------
const SEOUL = /^(Asia\/Seoul|Korea Standard Time|ROK)$/i, fmts = {};
const at = (x) => Date.UTC(+x.d.slice(0, 4), +x.d.slice(5, 7) - 1, +x.d.slice(8, 10), +(x.t || '0').slice(0, 2), +(x.t || '0:0').split(':')[1]);
const iso = (ms) => { const s = new Date(ms).toISOString(); return { d: s.slice(0, 10), t: s.slice(11, 16) }; };
function offset(ms, tz) { // 그 시간대가 UTC보다 얼마나 앞서는지
  const f = (fmts[tz] ||= new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }));
  const p = Object.fromEntries(f.formatToParts(ms).map((x) => [x.type, x.value])); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - ms;
}
/** 한국 시각으로. 시간대를 모르면 한국 시각으로 본다. */
function kst(x) {
  if (!x.t || !x.z || SEOUL.test(x.z)) return { d: x.d, t: x.t };
  let ms = at(x); if (x.z !== 'UTC') try { const o = offset(ms - offset(ms, x.z), x.z); ms -= o; } catch { return { d: x.d, t: x.t }; }
  return iso(ms + 9 * 3600e3);
}
const when = (v, p = {}) => { const m = v.match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)\d{0,2}(Z)?)?/); return m ? { d: ymd(+m[1], +m[2], +m[3]), t: m[4] ? `${m[4]}:${m[5]}` : '', z: m[6] ? 'UTC' : p.TZID || '' } : null; };
const span = (v) => { const m = v.match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/); return m ? (((+m[2] || 0) * 7 + (+m[3] || 0)) * 1440 + (+m[4] || 0) * 60 + (+m[5] || 0)) * (m[1] ? -1 : 1) : 0; };
const plus = (x, min) => { if (!x.t) return { ...x, d: add(x.d, Math.round(min / 1440)) }; return { ...iso(at(x) + min * 60e3), z: x.z }; };

// ---------- 읽기 ----------
const plain = (s) => (/<(br|\/?p|\/?div|\/?b|a\s)[^>]*>/i.test(s) ? s.replace(/<br\s*\/?>|<\/(p|div)>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\n{3,}/g, '\n\n').trim() : s); // 구글에서 넘어온 메모
export function parse(ics) {
  const out = []; let cur = null, depth = 0;
  for (const l of lines(ics)) {
    if (/^BEGIN:VEVENT$/i.test(l)) { cur = { ex: [], rd: [], people: 0 }; depth = 0; continue; }
    if (!cur) continue;
    if (/^BEGIN:/i.test(l)) { depth++; continue; }
    if (/^END:VEVENT$/i.test(l)) { if (cur.a) out.push(cur); cur = null; continue; }
    if (/^END:/i.test(l)) { depth--; continue; }
    if (depth) continue;
    const x = prop(l); if (!x) continue;
    if (x.n === 'SUMMARY') cur.title = unesc(x.v); else if (x.n === 'LOCATION') cur.loc = unesc(x.v); else if (x.n === 'DESCRIPTION') cur.memo = plain(unesc(x.v));
    else if (x.n === 'UID') cur.uid = x.v; else if (x.n === 'STATUS') cur.off = /CANCELLED/i.test(x.v); else if (x.n === 'RRULE') cur.rule = x.v;
    else if (x.n === 'DTSTART') cur.a = when(x.v, x.p); else if (x.n === 'DTEND') cur.b = when(x.v, x.p); else if (x.n === 'DURATION') cur.dur = span(x.v);
    else if (x.n === 'RECURRENCE-ID') cur.rid = when(x.v, x.p); else if (x.n === 'EXDATE') cur.ex.push(...x.v.split(',').map((v) => when(v, x.p)).filter(Boolean)); else if (x.n === 'RDATE') cur.rd.push(...x.v.split(',').map((v) => when(v, x.p)).filter(Boolean));
    else if (x.n === 'ATTENDEE') cur.people++;
  }
  return out;
}

// ---------- 반복 펼치기 ----------
const DAY = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
/** 규칙에 맞는 날짜를 from(이 날부터)~to 사이에서. start는 시작 시각(원래 시간대) */
export function dates(rule, start, from, to) {
  const r = Object.fromEntries(rule.toUpperCase().split(';').map((x) => x.split('='))), nums = (k) => (r[k] ? r[k].split(',').map(Number) : null);
  const n = Math.max(1, +r.INTERVAL || 1), by = r.BYDAY?.split(',').map((x) => ({ o: +(x.match(/^[+-]?\d+/) || [0])[0], w: DAY[x.slice(-2)] })), md = nums('BYMONTHDAY'), mo = nums('BYMONTH'), pos = nums('BYSETPOS'), s = start.d, f = r.FREQ;
  const until = r.UNTIL && when(r.UNTIL), late = (d) => { if (!until) return false; if (!until.t || !start.t) return d > until.d; const u = kst(until), x = kst({ ...start, d }); return x.d + x.t > u.d + u.t; };
  const inMonth = (m1) => { // 그 달 안에서 규칙에 맞는 날
    const end = monthEnd(m1), len = +end.slice(8), all = Array.from({ length: len }, (_, i) => i + 1), day = (i) => m1.slice(0, 8) + String(i).padStart(2, '0');
    let a = md ? [...new Set(md.map((x) => (x < 0 ? len + 1 + x : x)))].filter((x) => x > 0 && x <= len) : by ? all : [+s.slice(8)].filter((x) => x <= len);
    if (by) a = a.filter((i) => by.some((b) => dow(day(i)) === b.w && (!b.o || (b.o > 0 ? Math.ceil(i / 7) === b.o : Math.ceil((len - i + 1) / 7) === -b.o))));
    return a.sort((x, y) => x - y).map(day);
  };
  const okDay = (d) => (!mo || mo.includes(+d.slice(5, 7))) && (!md || md.includes(+d.slice(8)) || md.includes(+d.slice(8) - +monthEnd(d).slice(8) - 1)) && (!by || by.some((b) => b.w === dow(d)));
  const wk = DAY[r.WKST] ?? 1, w0 = weekStart(s, wk), wd = by ? [...new Set(by.map((b) => b.w))] : [dow(s)];
  const set = (i) => {
    if (f === 'DAILY') { const d = add(s, i * n); return okDay(d) ? [d] : []; }
    if (f === 'WEEKLY') return wd.map((w) => add(w0, i * n * 7 + ((w - wk + 7) % 7))).filter((d) => !mo || mo.includes(+d.slice(5, 7))).sort();
    if (f === 'MONTHLY') { const m1 = addMonths(s.slice(0, 8) + '01', i * n); return !mo || mo.includes(+m1.slice(5, 7)) ? inMonth(m1) : []; }
    const y = +s.slice(0, 4) + i * n; if (y > 9998) return [];
    if (by && !mo && !md) { const out = []; for (const b of by) { const all = []; for (let d = add(`${y}-01-01`, (b.w - dow(`${y}-01-01`) + 7) % 7); d.slice(0, 4) === String(y); d = add(d, 7)) all.push(d); out.push(...(b.o ? [all[b.o > 0 ? b.o - 1 : all.length + b.o]].filter(Boolean) : all)); } return [...new Set(out)].sort(); }
    return (mo || (md ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] : [+s.slice(5, 7)])).slice().sort((a, b) => a - b).flatMap((m) => inMonth(ymd(y, m, 1)));
  };
  if (!['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(f) || r.BYWEEKNO || r.BYYEARDAY) return s >= from && s <= to ? [s] : [];
  const out = []; let left = +r.COUNT || Infinity, i = 0;
  const push = (d) => { left--; if (d >= from && d <= to) out.push(d); }; push(s); // 시작일은 규칙과 달라도 첫 번째로 친다
  if (!r.COUNT && from > s) i = Math.max(0, f === 'DAILY' ? Math.floor(diff(s, from) / n) - 1 : f === 'WEEKLY' ? Math.floor(diff(w0, from) / 7 / n) - 1 : f === 'MONTHLY' ? Math.floor(((+from.slice(0, 4) - +s.slice(0, 4)) * 12 + +from.slice(5, 7) - +s.slice(5, 7)) / n) - 1 : Math.floor((+from.slice(0, 4) - +s.slice(0, 4)) / n) - 1);
  for (let idle = 0; left > 0 && idle < 1500; i++) {
    let a = set(i); if (pos) a = [...new Set(pos.map((p) => a[p > 0 ? p - 1 : a.length + p]).filter(Boolean))].sort();
    idle = a.length ? 0 : idle + 1;
    for (const d of a) { if (d <= s) continue; if (d > to || late(d)) return out; if (left <= 0) break; push(d); }
  }
  return out;
}

const key = (x) => { const k = kst(x); return k.d + (x.t ? k.t : ''); };
/** 한 묶음(.ics)을 화면용 일정으로 펼친다: {title,s,e(마지막 날),t0,t1,loc,memo,rec,people,rid} */
export function expand(ics, from, to) {
  const all = parse(ics), over = new Map(), out = [];
  for (const v of all) if (v.rid) over.set(key(v.rid), v);
  const emit = (v, a, rec, rid) => {
    if (v.off) return;
    const raw = !v.a.t || !v.b || v.b.z === v.a.z, len = v.b ? (raw ? at(v.b) - at(v.a) : at(kst(v.b)) - at(kst(v.a))) / 60e3 : v.dur ?? (v.a.t ? 0 : 1440);
    const b0 = plus(a, Math.max(0, len)), S = kst(a), E = kst(b0);
    let e = E.d, t1 = E.t; if (!a.t) e = E.d > S.d ? add(E.d, -1) : S.d; else if (t1 === '00:00' && e > S.d) { e = add(e, -1); t1 = '24:00'; }
    if (e < from || S.d > to) return;
    out.push({ title: v.title || '(제목 없음)', s: S.d, e, t0: S.t, t1: a.t ? t1 : '', loc: v.loc || '', memo: v.memo || '', rec, people: v.people, rid, at: a });
  };
  const used = new Set();
  for (const v of all) {
    if (v.rid) continue; const rec = !!(v.rule || v.rd.length || over.size); if (!rec) { emit(v, v.a, false, ''); continue; }
    const ex = new Set(v.ex.map(key)), wide = v.b ? Math.max(1, diff(v.a.d, v.b.d) + 1) : 1;
    const list = v.rule ? dates(v.rule, v.a, add(from, -wide - 1), add(to, 1)).map((d) => ({ ...v.a, d })) : [v.a]; list.push(...v.rd.map((x) => ({ ...x, z: x.z || v.a.z })));
    const seen = new Set();
    for (const a of list) { const k = key(a), k2 = k.slice(0, 10); if (seen.has(k)) continue; seen.add(k); if (ex.has(k) || ex.has(k2)) continue; if (over.has(k) || over.has(k2)) { used.add(over.has(k) ? k : k2); continue; } emit(v, a, true, k); }
  }
  for (const [k, v] of over) emit({ ...v, title: v.title || all.find((x) => !x.rid)?.title }, v.a, true, k); // 바뀐 회차(음력 기념일도 이렇게 온다)
  return out;
}

// ---------- 만들기·고치기 ----------
const VTZ = ['BEGIN:VTIMEZONE', 'TZID:Asia/Seoul', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0900', 'TZOFFSETTO:+0900', 'TZNAME:KST', 'END:STANDARD', 'END:VTIMEZONE'];
const cd = (d) => d.replace(/-/g, ''), ct = (t) => t.replace(':', '') + '00', stamp = () => new Date().toISOString().replace(/[-:]|\.\d+/g, '');
const timeLines = (f) => (f.t0 ? [`DTSTART;TZID=Asia/Seoul:${cd(f.s)}T${ct(f.t0)}`, `DTEND;TZID=Asia/Seoul:${cd(f.e)}T${ct(f.t1)}`] : [`DTSTART;VALUE=DATE:${cd(f.s)}`, `DTEND;VALUE=DATE:${cd(add(f.e, 1))}`]);
export function build(f, uid) {
  const t = stamp();
  return join(['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//todayplus//work-calendar//KO', 'CALSCALE:GREGORIAN', ...(f.t0 ? VTZ : []), 'BEGIN:VEVENT', `UID:${uid}`, `DTSTAMP:${t}`, `CREATED:${t}`, `LAST-MODIFIED:${t}`, ...timeLines(f), `SUMMARY:${escT(f.title)}`,
    ...(f.loc ? [`LOCATION:${escT(f.loc)}`] : []), ...(f.memo ? [`DESCRIPTION:${escT(f.memo)}`] : []), 'SEQUENCE:0', 'END:VEVENT', 'END:VCALENDAR']);
}
/** 바뀐 항목만 갈아 끼운다(알림 등 앱이 모르는 줄은 그대로 둔다). f에 있는 것만 고친다. */
export function patch(ics, f, from = -1) { // from: 고칠 VEVENT가 시작하는 줄(없으면 첫 번째)
  const L = lines(ics), i0 = from >= 0 ? from : L.findIndex((l) => /^BEGIN:VEVENT$/i.test(l)); let depth = 0; const drop = new Set(), put = [], seq = { n: 0 };
  const has = (k) => k in f, kill = (n) => (n === 'SUMMARY' && has('title')) || (n === 'LOCATION' && has('loc')) || (['DESCRIPTION', 'X-ALT-DESC'].includes(n) && has('memo')) || (['DTSTART', 'DTEND', 'DURATION'].includes(n) && has('s')) || ['DTSTAMP', 'LAST-MODIFIED', 'SEQUENCE'].includes(n);
  let i1 = -1;
  for (let i = i0 + 1; i < L.length; i++) { if (/^END:VEVENT$/i.test(L[i])) { i1 = i; break; } if (/^BEGIN:/i.test(L[i])) { depth++; continue; } if (/^END:/i.test(L[i])) { depth--; continue; } if (depth) continue; const n = L[i].match(/^[\w-]+/)?.[0].toUpperCase(); if (n === 'SEQUENCE') seq.n = +L[i].split(':')[1] || 0; if (kill(n)) drop.add(i); }
  if (i0 < 0 || i1 < 0) throw new Error('이 일정은 형식을 읽을 수 없어 고칠 수 없습니다.');
  const t = stamp(); put.push(`DTSTAMP:${t}`, `LAST-MODIFIED:${t}`, `SEQUENCE:${seq.n + 1}`);
  if (has('s')) put.push(...timeLines(f)); if (has('title')) put.push(`SUMMARY:${escT(f.title)}`); if (f.loc) put.push(`LOCATION:${escT(f.loc)}`); if (f.memo) put.push(`DESCRIPTION:${escT(f.memo)}`);
  const tz = has('s') && f.t0 && !L.some((l) => /^TZID:Asia\/Seoul$/i.test(l)) ? VTZ : [];
  return join([...L.slice(0, i0), ...tz, L[i0], ...put, ...L.slice(i0 + 1).filter((_, i) => !drop.has(i + i0 + 1))]);
}
const blocks = (L) => { const out = []; let i0 = -1; L.forEach((l, i) => { if (/^BEGIN:VEVENT$/i.test(l)) i0 = i; else if (/^END:VEVENT$/i.test(l) && i0 >= 0) { out.push([i0, i]); i0 = -1; } }); return out.map(([a, b]) => ({ a, b, v: parse(L.slice(a, b + 1).join('\n'))[0] })).filter((x) => x.v); };
/** 반복 일정의 한 회차(rid)만 제목을 바꾼다. 원본은 그대로 두고 그 회차의 예외를 만든다. 원래 제목으로 돌아가 원본과 같아지면 예외를 지운다. */
export function retitle(ics, occ, title) {
  const L = lines(ics), B = blocks(L), own = B.find((x) => x.v.rid && key(x.v.rid) === occ.rid), m = B.find((x) => !x.v.rid);
  if (own) {
    const o = own.v, s = m?.v, len = (v) => (v.b ? at(v.b) - at(v.a) : (v.dur || 0) * 60e3);
    if (s && title === s.title && key(o.a) === occ.rid && len(o) === len(s) && (o.loc || '') === (s.loc || '') && (o.memo || '') === (s.memo || '')) return join([...L.slice(0, own.a), ...L.slice(own.b + 1)]);
    return patch(ics, { title }, own.a);
  }
  if (!m) throw new Error('이 반복 일정은 형식을 읽을 수 없어 고칠 수 없습니다.');
  const move = diff(m.v.a.d, occ.at.d), shift = (l) => { const i = l.lastIndexOf(':'), v = l.slice(i + 1), d = when(v).d; return l.slice(0, i + 1) + cd(add(d, move)) + v.slice(8); };
  const body = []; let depth = 0, start = '', seqn = 0;
  for (const l of L.slice(m.a + 1, m.b)) {
    if (/^BEGIN:/i.test(l)) depth++; const inner = depth > 0; if (/^END:/i.test(l)) depth--; if (inner) { body.push(l); continue; } // 알림은 그대로 옮긴다
    const n = l.match(/^[\w-]+/)?.[0].toUpperCase() || '';
    if (n === 'DTSTART') start = shift(l); else if (n === 'DTEND') body.push(shift(l)); else if (n === 'SEQUENCE') seqn = +l.split(':')[1] || 0;
    else if (!/^(RRULE|RDATE|EXDATE|EXRULE|SUMMARY|DTSTAMP|LAST-MODIFIED|X-.*(LUNAR|RECUR|REPEAT).*)$/.test(n)) body.push(l);
  }
  const t = stamp(), ex = ['BEGIN:VEVENT', start.replace(/^DTSTART/i, 'RECURRENCE-ID'), start, `SUMMARY:${escT(title)}`, `DTSTAMP:${t}`, `LAST-MODIFIED:${t}`, `SEQUENCE:${seqn}`, ...body, 'END:VEVENT'], end = B.at(-1).b;
  return join([...L.slice(0, end + 1), ...ex, ...L.slice(end + 1)]);
}
/** 받은 내용을 그대로 다시 보낼 때: XML을 거치며 바뀐 줄바꿈을 규격(CRLF)대로 */
export const resend = (ics) => join(lines(ics));
export { valid };
