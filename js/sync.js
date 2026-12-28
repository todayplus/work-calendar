// 기기 저장본 ↔ 구글 캘린더. 화면은 항상 기기 저장본(S)을 보고, 고친 내용은 대기열(ops)에 쌓은 뒤 구글로 보낸다.
import * as store from './store.js';
import * as auth from './auth.js';
import { TZ } from './config.js';
import { add, today, addMonths, monthStart } from './dates.js';
import { derive, htmlToText, memoInfo, mergeMemo, appendMemo, appendText, textToHtml, setAliases, setTags } from './rules.js';
import { ls } from './ui.js';

export const S = {
  lite: new Map(), view: new Map(), memos: new Map(), ops: [], cals: [], // cals: [{id,name,color,role,holiday}]
  set: { work: '', show: [], alias: '', staff: '' }, tokens: {}, demo: false, busy: false, error: '', last: 0,
};
const subs = new Set();
export const onChange = (f) => subs.add(f);
const emit = (what = 'data') => subs.forEach((f) => f(what));
const chan = typeof BroadcastChannel === 'function' ? new BroadcastChannel('work-calendar') : null;
if (chan) chan.onmessage = () => load().then(() => emit());

const keyOf = (cal, id) => `${cal}|${id}`;
export const calOf = (id) => S.cals.find((c) => c.id === id);
export const canEdit = (cal) => S.demo || ['owner', 'writer'].includes(calOf(cal)?.role);
// 완료 표시: 업무 캘린더와 내 캘린더(계정의 기본 캘린더, 업무 캘린더와 같은 이름으로 시작하는 것)만. 다른 사람 캘린더의 제목은 건드리지 않는다.
export const canTick = (cal) => {
  if (!canEdit(cal)) return false; if (S.demo || cal === S.set.work) return true;
  const c = calOf(cal), me = calOf(S.set.work)?.name.match(/^[^_\s]+_/)?.[0];
  return !c.holiday && c.role === 'owner' && (cal === ls.get('wc:account') || (!!me && c.name.startsWith(me)));
};
export const pendingOps = () => S.ops.filter((o) => !o.err);
export const failedOps = () => S.ops.filter((o) => o.err);

// 늘 받아 두는 기간: 작년 1월 1일 ~ 내년 12월 31일. 그 밖은 '먼 일정'으로, 검색하거나 그 달을 열 때만 구글에서 받아 메모리에 둔다.
export const winFrom = () => `${+today().slice(0, 4) - 1}-01-01`;
export const winTo = () => `${+today().slice(0, 4) + 1}-12-31`;
export const isFar = (l) => l.e < winFrom() || l.s > winTo();
const far = {}; // 캘린더별 { a: 여기부터, b: 여기까지 받음, at: 받은 때 }

// ---------- 불러오기 ----------
export async function load() {
  if (S.demo) return;
  const [ev, memos, ops, kv] = await Promise.all(['events', 'memos', 'ops', 'kv'].map(store.all));
  for (const [k, l] of S.lite) if (isFar(l) && !ev.has(k) && far[l.cal]) { ev.set(k, l); memos.set(k, S.memos.get(k) || ''); } // 불러온 예전 일정은 기기에 저장하지 않으므로 이어 둔다
  S.memos = memos; S.lite = ev;
  S.ops = [...ops.values()].sort((a, b) => (a.n - b.n));
  S.cals = kv.get('cals') || []; S.tokens = kv.get('tokens') || {}; S.last = kv.get('last') || 0;
  Object.assign(S.set, kv.get('set') || {});
  rebuild();
}
export function rebuild() {
  setAliases(S.set.alias); setTags(S.set.tags);
  S.view = new Map(); for (const [k, l] of S.lite) S.view.set(k, derive(l));
}
export async function saveSettings(patch) {
  Object.assign(S.set, patch);
  await store.write({ kv: { put: [['set', S.set]] } }); rebuild(); emit(); chan?.postMessage(1);
}

// ---------- 구글 일정 ↔ 저장 모양 ----------
function toLite(cal, g) {
  const allDay = !!g.start?.date;
  const memo = htmlToText(g.description);
  const rem = g.reminders?.useDefault ? 'default' : (g.reminders?.overrides || []).filter((o) => o.method === 'popup').map((o) => o.minutes);
  return {
    memo,
    lite: {
      k: keyOf(cal, g.id), id: g.id, cal, summary: g.summary || '',
      s: allDay ? g.start.date : g.start.dateTime.slice(0, 10), e: allDay ? add(g.end.date, -1) : g.end.dateTime.slice(0, 10),
      t0: allDay ? '' : g.start.dateTime.slice(11, 16), t1: allDay ? '' : g.end.dateTime.slice(11, 16),
      color: g.colorId || '', link: g.htmlLink || '', rec: g.recurringEventId || '', loc: g.location || '', rem, ...memoInfo(memo),
    },
  };
}
function toBody(l, keys) {
  const b = {}; const has = (k) => keys.includes(k);
  if (has('summary')) b.summary = l.summary;
  if (['s', 'e', 't0', 't1'].some(has)) {
    b.start = l.t0 ? { dateTime: `${l.s}T${l.t0}:00`, timeZone: TZ, date: null } : { date: l.s, dateTime: null, timeZone: null };
    b.end = l.t0 ? { dateTime: `${l.e}T${l.t1}:00`, timeZone: TZ, date: null } : { date: add(l.e, 1), dateTime: null, timeZone: null };
  }
  if (has('color')) b.colorId = l.color || null;
  if (has('loc')) b.location = l.loc;
  if (has('rem')) b.reminders = l.rem === 'default' ? { useDefault: true } : { useDefault: false, overrides: l.rem.map((m) => ({ method: 'popup', minutes: m })) };
  return b;
}

// ---------- 화면에서 부르는 동작(바로 반영 → 대기열) ----------
function putLocal(l, memo) {
  if (memo !== undefined) { S.memos.set(l.k, memo); Object.assign(l, memoInfo(memo)); }
  S.lite.set(l.k, l); S.view.set(l.k, derive(l));
}
let seq = 0, timer = 0;
async function queue(op, writes) {
  op.n = Date.now() * 1000 + (seq++ % 1000); op.op = `${op.n}`;
  S.ops.push(op); emit();
  if (!S.demo) await store.write({ ...writes, ops: { put: [[op.op, op]] } }).catch(() => { S.error = '기기에 저장하지 못했습니다'; emit('status'); });
  chan?.postMessage(1);
  clearTimeout(timer); timer = setTimeout(() => sync(), op.type === 'del' ? 6500 : 250);
  return op;
}
const wr = (l) => ({ events: { put: [[l.k, l]] }, memos: { put: [[l.k, S.memos.get(l.k) || '']] } });
const newId = () => 'cal' + [...crypto.getRandomValues(new Uint8Array(16))].map((x) => (x % 32).toString(32)).join('');

export function create(cal, f, memo = '', repeat = '') {
  const id = newId();
  const l = { k: keyOf(cal, id), id, cal, link: '', rec: '', loc: '', rem: [], color: '', t0: '', t1: '', ...f };
  putLocal(l, memo.trimEnd());
  queue({ type: 'new', k: l.k, cal, id, f: { ...l }, memo: memo.trimEnd(), repeat }, wr(l));
  return l.k;
}
/** memo: {append:[줄]} 또는 {text:'전체'}. 되돌리기에 쓸 이전 값을 돌려준다. */
export function update(k, patch, memo) {
  const old = S.lite.get(k); if (!old) return null;
  const set = Object.fromEntries(Object.entries(patch).filter(([p, v]) => JSON.stringify(old[p]) !== JSON.stringify(v)));
  const oldMemo = S.memos.get(k) || '';
  const newMemo = memo ? (memo.append ? appendText(oldMemo, memo.append) : memo.text.trimEnd()) : undefined;
  if (newMemo === oldMemo) memo = undefined;
  if (!Object.keys(set).length && !memo) return null;
  const back = { patch: Object.fromEntries(Object.keys(set).map((p) => [p, old[p]])), memo: memo ? { text: oldMemo } : undefined };
  const l = { ...old, ...set };
  putLocal(l, memo ? newMemo : undefined);
  queue({ type: 'set', k, cal: l.cal, id: l.id, set, memo, base: { summary: old.summary, memo: oldMemo } }, wr(l));
  return back;
}
export function remove(k) {
  const l = S.lite.get(k); if (!l) return null;
  const memo = S.memos.get(k);
  S.lite.delete(k); S.view.delete(k); S.memos.delete(k);
  const op = { type: 'del', k, cal: l.cal, id: l.id, after: Date.now() + 6000, keep: l, keepMemo: memo };
  queue(op, { events: { del: [k] }, memos: { del: [k] } });
  return op;
}
export async function unremove(op) {
  const now = S.ops.find((o) => o.op === op.op), still = now && !now.sent;
  putLocal(op.keep, op.keepMemo);
  if (still) { S.ops = S.ops.filter((o) => o.op !== op.op); emit(); if (!S.demo) await store.write({ ...wr(op.keep), ops: { del: [op.op] } }); chan?.postMessage(1); }
  else queue({ type: 'undel', k: op.k, cal: op.cal, id: op.id }, wr(op.keep));
}

// ---------- 구글 API ----------
class ApiError extends Error { constructor(status, reason, msg) { super(msg); this.status = status; this.reason = reason; } }
async function api(path, { method = 'GET', params, body } = {}) {
  const u = new URL('https://www.googleapis.com/calendar/v3/' + path);
  for (const [k, v] of Object.entries(params || {})) if (v !== undefined) u.searchParams.set(k, v);
  for (let i = 0; ; i++) {
    const t = auth.token(); if (!t) throw new ApiError(401, 'token', '로그인이 필요합니다');
    let r;
    try { r = await fetch(u, { method, headers: { Authorization: 'Bearer ' + t, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(45000) }); }
    catch { throw new ApiError(0, 'network', '인터넷에 연결되지 않았습니다'); }
    if (r.ok) return r.status === 204 ? null : r.json();
    const err = await r.json().catch(() => ({})); const reason = err.error?.errors?.[0]?.reason || '';
    if (r.status === 401) auth.dropToken();
    if ((r.status === 429 || r.status >= 500 || /rateLimit|quota/i.test(reason)) && i < 4) { await new Promise((ok) => setTimeout(ok, 600 * 2 ** i + Math.random() * 400)); continue; }
    throw new ApiError(r.status, reason, err.error?.message || `구글 응답 오류 ${r.status}`);
  }
}
const FIELDS = 'items(id,status,summary,description,start,end,colorId,htmlLink,recurringEventId,location,reminders),nextPageToken,nextSyncToken';
const ev = (cal, id = '') => `calendars/${encodeURIComponent(cal)}/events${id ? '/' + encodeURIComponent(id) : ''}`;

export async function fetchCalendars() {
  const r = await api('users/me/calendarList', { params: { maxResults: 250, fields: 'items(id,summary,summaryOverride,backgroundColor,accessRole,primary)' } });
  S.cals = (r.items || []).map((c) => ({ id: c.id, name: c.summaryOverride || c.summary, color: c.backgroundColor || '', role: c.accessRole, holiday: /#holiday@/.test(c.id) }));
  const me = r.items?.find((c) => c.primary); if (me) ls.set('wc:account', me.id);
  await store.write({ kv: { put: [['cals', S.cals]] } }); emit('status');
}

// 받은 일정 묶음을 저장. 아직 보내지 않은 내 수정은 그 위에 다시 얹는다.
async function ingest(cal, items, { full = false, token, win, mem = null } = {}) { // mem: [부터, 까지) 먼 일정을 메모리에만
  const put = [], mput = [], del = [];
  const seen = new Set();
  for (const g of items) {
    const k = keyOf(cal, g.id); seen.add(k);
    if (g.status === 'cancelled' || !g.start) { if (!S.ops.some((o) => o.k === k && !o.err && o.type === 'undel')) { S.lite.delete(k); S.view.delete(k); S.memos.delete(k); del.push(k); } continue; }
    let { lite, memo } = toLite(cal, g);
    let gone = false;
    for (const o of S.ops) if (o.k === k && !o.err) {
      if (o.type === 'del') gone = true;
      if (o.type === 'set') { Object.assign(lite, o.set); if (o.memo) memo = o.memo.append ? appendText(memo, o.memo.append) : o.memo.text; }
    }
    if (gone) continue;
    if (token && isFar(lite)) { if (far[cal]) putLocal(lite, memo); else { S.lite.delete(k); S.view.delete(k); S.memos.delete(k); } del.push(k); continue; } // 먼 일정은 기기에 쌓지 않는다
    putLocal(lite, memo); put.push([k, lite]); mput.push([k, memo]);
  }
  if (mem) for (const [k, l] of S.lite) if (l.cal === cal && isFar(l) && l.s >= mem[0] && l.e < mem[1] && !seen.has(k) && !S.ops.some((o) => o.k === k)) { S.lite.delete(k); S.view.delete(k); S.memos.delete(k); }
  if (mem) return items.length;
  if (full) for (const [k, l] of S.lite) if (l.cal === cal && !(isFar(l) && far[cal]) && !seen.has(k) && !S.ops.some((o) => o.k === k)) { S.lite.delete(k); S.view.delete(k); S.memos.delete(k); del.push(k); }
  if (token) S.tokens[cal] = { token, win };
  await store.write({ events: { put, del }, memos: { put: mput, del }, kv: { put: [['tokens', S.tokens]] } });
  return items.length;
}
const win = () => { const y = +today().slice(0, 4); return `${y - 1}-${y + 1}`; };
async function pagesOf(cal, params, onPage) {
  const items = []; let r, pageToken;
  do { r = await api(ev(cal), { params: { ...params, pageToken, maxResults: 2500, singleEvents: true, timeZone: TZ, fields: FIELDS } }); items.push(...(r.items || [])); onPage?.(r.items?.length || 0); pageToken = r.nextPageToken; } while (pageToken);
  return { items, token: r.nextSyncToken };
}
const T0 = (d) => `${d}T00:00:00+09:00`, FIRST = '0000-01-01';
const farCals = () => [...new Set([S.set.work, ...S.set.show])].filter((c) => c && !calOf(c)?.holiday);
const gaps = (cal, from, to) => {
  const f = far[cal] && Date.now() - far[cal].at < 6 * 3600e3 ? far[cal] : null, a = f?.a || winFrom(), b = f?.b || winTo(), l = [];
  if (from < a) l.push([from, a]); if (to > b) l.push([add(b, 1), add(to, 1)]);
  return l;
};
/** from('' = 처음부터) ~ to 사이에 아직 안 받은 먼 일정이 있는지 */
export const needFar = (from, to = '') => !S.demo && !!S.set.work && farCals().some((c) => gaps(c, from || FIRST, to).length);
let farRun = Promise.resolve();
/** 먼 일정을 받아 온다. 받지 못한 캘린더 이름을 돌려주고, 연결 문제면 오류를 던진다. */
export function reach(from, to = '', onCount) {
  const job = async () => {
    let n = 0, got = false; const lost = [];
    await Promise.all(farCals().map(async (cal) => {
      for (const [a, b] of gaps(cal, from || FIRST, to)) {
        let r; try { r = await pagesOf(cal, { timeMin: a === FIRST ? undefined : T0(a), timeMax: T0(b) }, (c) => onCount?.(n += c)); }
        catch (e) { if (cal === S.set.work || [0, 401].includes(e.status)) throw e; lost.push(calOf(cal)?.name || cal); return; }
        if (!farCals().includes(cal)) return;
        await ingest(cal, r.items, { mem: [a, b] }); got = true;
        const f = far[cal] && Date.now() - far[cal].at < 6 * 3600e3 ? far[cal] : { a: winFrom(), b: winTo(), at: Date.now() };
        if (a < winFrom()) f.a = a; else f.b = add(b, -1); far[cal] = f;
      }
    })).finally(() => got && emit());
    return lost;
  };
  const p = farRun.then(job); farRun = p.catch(() => {}); return p;
}
async function pull(cal) {
  const w = win(); const st = S.tokens[cal];
  const pages = (params) => pagesOf(cal, params);
  if (st?.token && st.win === w) {
    try { const r = await pages({ syncToken: st.token }); await ingest(cal, r.items, { token: r.token, win: w }); return r.items.length; }
    catch (e) { if (e.status !== 410) throw e; }
  }
  const T = (d) => `${d}T00:00:00+09:00`;
  if (cal === S.set.work && !st) { // 처음 한 번: 이번 달 앞뒤를 먼저 보여 준다
    const m = monthStart(today()); const r = await pages({ timeMin: T(add(m, -7)), timeMax: T(addMonths(m, 2)) });
    await ingest(cal, r.items); emit();
  }
  const [a, b] = w.split('-');
  const r = await pages({ timeMin: T(`${a}-01-01`), timeMax: T(`${+b + 1}-01-01`) });
  await ingest(cal, r.items, { full: true, token: r.token, win: w });
  return r.items.length || 1;
}

// ---------- 대기열 보내기 ----------
const same = (a, b) => a.replace(/\s+/g, '') === b.replace(/\s+/g, '');
const CONFLICT = '구글 캘린더에서 먼저 바뀌어 저장하지 않았습니다';
async function send(o) {
  if (o.type === 'new') {
    const body = { id: o.id, ...toBody(o.f, ['summary', 's', 'color', 'loc', 'rem']), description: textToHtml(o.memo) };
    if (o.repeat) body.recurrence = [`RRULE:FREQ=${o.repeat}`];
    for (const p of ['start', 'end']) for (const q in body[p]) if (body[p][q] === null) delete body[p][q];
    if (!body.colorId) delete body.colorId; if (!body.location) delete body.location;
    try { return await api(ev(o.cal), { method: 'POST', body }); }
    catch (e) { if (e.status === 409) return api(ev(o.cal, o.id)); throw e; } // 앞서 보낸 것이 이미 등록됨
  }
  if (o.type === 'del') { o.sent = true; try { await api(ev(o.cal, o.id), { method: 'DELETE' }); } catch (e) { if (e.status !== 404 && e.status !== 410) throw e; } return null; }
  if (o.type === 'undel') return api(ev(o.cal, o.id), { method: 'PATCH', body: { status: 'confirmed' } });
  const cur = await api(ev(o.cal, o.id));
  if (cur.status === 'cancelled') throw new ApiError(410, 'gone', '구글 캘린더에서 이미 삭제된 일정입니다');
  if (!o.force) {
    if ('summary' in o.set && !same(cur.summary || '', o.base.summary) && !same(cur.summary || '', o.set.summary)) throw new ApiError(409, 'conflict', CONFLICT);
    if (o.memo?.text !== undefined && !same(htmlToText(cur.description), o.base.memo) && !same(htmlToText(cur.description), o.memo.text)) throw new ApiError(409, 'conflict', CONFLICT);
  }
  const body = toBody({ ...toLite(o.cal, cur).lite, ...o.set }, Object.keys(o.set));
  if (o.memo) {
    // 응답이 끊겨 다시 보내는 경우 같은 경과가 두 번 붙지 않게 한다
    const had = o.memo.append && o.tried && htmlToText(cur.description).endsWith(o.memo.append.join('\n'));
    if (!had) body.description = o.memo.append ? appendMemo(cur.description || '', o.memo.append) : mergeMemo(cur.description || '', o.memo.text);
  }
  o.tried = true;
  return api(ev(o.cal, o.id), { method: 'PATCH', body });
}
async function flush() {
  for (;;) {
    const o = S.ops.find((x) => !x.err && (!x.after || x.after <= Date.now()) && !S.ops.some((y) => y !== x && y.k === x.k && y.n < x.n));
    if (!o) return;
    let g;
    try { g = await send(o); }
    catch (e) {
      if (e.status === 0 || e.status === 401 || e.status === 429 || e.status >= 500) { await store.write({ ops: { put: [[o.op, o]] } }); throw e; }
      o.err = e.message; await store.write({ ops: { put: [[o.op, o]] } }); emit(); continue;
    }
    S.ops = S.ops.filter((x) => x.op !== o.op);
    await store.write({ ops: { del: [o.op] } });
    if (o.repeat) { S.lite.delete(o.k); S.view.delete(o.k); S.memos.delete(o.k); await store.write({ events: { del: [o.k] }, memos: { del: [o.k] } }); } // 반복 일정은 회차별로 다시 받는다
    else if (g) await ingest(o.cal, [g]);
    emit();
  }
}
export async function resolveOp(o, how) { // 'force' 내 내용으로, 'drop' 버리기
  if (how === 'force') { delete o.err; o.force = true; await store.write({ ops: { put: [[o.op, o]] } }); return sync(); }
  S.ops = S.ops.filter((x) => x.op !== o.op); await store.write({ ops: { del: [o.op] } });
  if (S.lite.has(o.k) && isFar(S.lite.get(o.k))) await api(ev(o.cal, o.id)).then((g) => ingest(o.cal, [g])).catch(() => {});
  delete S.tokens[o.cal]; // 전체를 다시 받아 구글 쪽 내용으로 되돌린다
  if (o.type === 'new') { S.lite.delete(o.k); S.view.delete(o.k); S.memos.delete(o.k); await store.write({ events: { del: [o.k] }, memos: { del: [o.k] } }); }
  emit(); return sync();
}

// ---------- 동기화 한 바퀴 ----------
let again = false;
export async function sync() {
  if (S.demo) { S.ops = []; return emit('status'); }
  if (S.busy) { again = true; return; }
  if (!auth.connected() || !S.set.work || !auth.token() || navigator.onLine === false) return emit('status');
  const run = async () => {
    S.busy = true; emit('status');
    try {
      do {
        again = false; await flush();
        const cals = [S.set.work, ...S.set.show.filter((c) => c !== S.set.work)];
        let got = await pull(cals[0]); if (got) emit();
        const res = await Promise.allSettled(cals.slice(1).map(pull));
        if (res.some((r) => r.status === 'fulfilled' && r.value)) got = 1;
        const bad = res.find((r) => r.status === 'rejected'); if (bad && [0, 401].includes(bad.reason.status)) throw bad.reason;
        if (got) { emit(); chan?.postMessage(1); }
      } while (again);
      S.error = ''; S.last = Date.now(); store.write({ kv: { put: [['last', S.last]] } });
    } catch (e) { S.error = e.status === 401 || e.status === 0 ? '' : apiMsg(e); }
    S.busy = false; emit('status');
  };
  const wait = S.ops.filter((o) => o.after > Date.now()); if (wait.length) setTimeout(sync, 6500);
  if (navigator.locks) return navigator.locks.request('work-calendar-sync', { ifAvailable: true }, (l) => (l ? run() : undefined));
  return run();
}
const apiMsg = (e) => (/accessNotConfigured|SERVICE_DISABLED/i.test(e.reason + e.message) || /has not been used in project/.test(e.message)
  ? 'Google Cloud 콘솔에서 Google Calendar API를 사용 설정해 주세요' : e.status === 403 ? '이 캘린더를 읽을 권한이 없습니다' : e.message);
export async function connect() { await auth.login(); try { await fetchCalendars(); S.error = ''; } catch (e) { S.error = apiMsg(e); emit('status'); throw new Error(S.error); } }
export async function resetLocal({ keepSettings = true } = {}) {
  for (const c of Object.keys(far)) delete far[c];
  S.lite.clear(); S.view.clear(); S.memos.clear(); S.tokens = {}; if (!keepSettings) { S.ops = []; S.cals = []; S.set = { work: '', show: [], alias: '', staff: '' }; S.last = 0; }
  await store.write({ events: { clear: true }, memos: { clear: true }, ...(keepSettings ? { kv: { put: [['tokens', {}]] } } : { ops: { clear: true }, kv: { clear: true } }) });
  emit(); chan?.postMessage(1);
}
export async function changeCalendars(set) {
  const keep = new Set([set.work, ...set.show]); const del = [];
  for (const [k, l] of S.lite) if (!keep.has(l.cal)) { S.lite.delete(k); S.memos.delete(k); del.push(k); }
  for (const c of Object.keys(S.tokens)) if (!keep.has(c)) delete S.tokens[c];
  for (const c of Object.keys(far)) if (!keep.has(c)) delete far[c];
  await store.write({ events: { del }, memos: { del }, kv: { put: [['tokens', S.tokens]] } });
  await saveSettings(set); return sync();
}
