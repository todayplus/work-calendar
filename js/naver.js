// 네이버 캘린더(CalDAV) ↔ 기기 저장본. 요청은 모두 내 중계 서버(relay/worker.js)를 거친다. 구글 일정과는 섞지 않는다.
import * as store from './store.js';
import { expand, build, patch, parse, retitle, resend } from './ical.js';
import { add, today, diff } from './dates.js';
import { ls } from './ui.js';

const HOST = 'https://caldav.calendar.naver.com', LS = 'wc:naver';
export const N = { cfg: ls.json(LS, {}), cals: [], objs: new Map(), at: 0, from: '', to: '', busy: false, error: '', demo: false }; // cfg: {url,key,hide:[캘린더 주소],ok} objs: 주소→{href,cal,etag,ics}
export const linked = () => N.demo || !!N.cfg.ok;
const saveCfg = (p) => { Object.assign(N.cfg, p); if (!N.demo) ls.set(LS, JSON.stringify(N.cfg)); };
const subs = new Set(); export const onNaver = (f) => subs.add(f); const emit = () => { cache = null; subs.forEach((f) => f()); };

// ---------- 연결 정보 ----------
const b64 = (s) => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export function appKey() { // 중계 서버와 앱만 아는 연결 키. 한 번 만들면 바꾸지 않는다(만드는 도중에 창을 닫아도 같은 키)
  if (!N.cfg.key) saveCfg({ key: b64(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))) }); return N.cfg.key;
}
export const linkCode = () => 'naver.' + b64(JSON.stringify([N.cfg.url, N.cfg.key]));
export function readCode(t) { try { const [url, key] = JSON.parse(atob(t.trim().replace(/^naver\./, '').replace(/-/g, '+').replace(/_/g, '/'))); if (/^https:\/\//.test(url) && key.length >= 20) return { url, key }; } catch { /* 코드가 아님 */ } return null; }
export function cleanUrl(t) { try { const u = new URL(/^https?:/.test(t.trim()) ? t.trim() : 'https://' + t.trim()); return u.protocol === 'https:' || u.hostname === 'localhost' ? u.origin + '/' : ''; } catch { return ''; } }

// ---------- 중계 서버에 묻기 ----------
const WHY = { key: '연결 키가 중계 서버에 넣은 APP_KEY와 다릅니다.', origin: '중계 서버가 이 주소에서 연 앱을 받지 않습니다.', naver: '중계 서버가 네이버에 연결하지 못했습니다. 잠시 뒤 다시 해 주세요.' };
const err = (msg, code, status) => Object.assign(new Error(msg), { code, status });
function lacking(t) { // 중계 서버가 알려 준 빠진 이름
  const a = t.trim().split(/\s+/).filter((x) => /^(NAVER_ID|NAVER_PW|APP_KEY)(:short)?$/.test(x)), no = a.filter((x) => !x.endsWith(':short'));
  if (a.length && !no.length) return 'APP_KEY가 너무 짧습니다. 위 2번의 연결 키 복사로 얻은 값을 넣고 다시 배포해 주세요.';
  return `중계 서버가 ${no.join(', ') || 'NAVER_ID, NAVER_PW, APP_KEY'} 값을 받지 못했습니다. Cloudflare의 Settings → Variables and Secrets(Build 쪽이 아닌 곳)에 넣고 Deploy까지 눌렀는지 확인해 주세요.`;
}
async function ask(m, path, x = {}) {
  let r; try { r = await fetch(N.cfg.url, { method: 'POST', headers: { Authorization: 'Bearer ' + N.cfg.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ m, path, ...x }), signal: AbortSignal.timeout(30000), cache: 'no-store' }); } catch { throw err(navigator.onLine === false ? '인터넷에 연결되어 있지 않습니다.' : '중계 서버에 연결하지 못했습니다. 주소를 확인해 주세요.', 'net'); }
  const why = r.headers.get('x-relay'); if (!why) throw err('이 주소는 업무캘린더 중계 서버가 아닙니다.', 'relay'); if (why === 'setup') throw err(lacking(await r.text()), 'relay'); if (why !== 'ok') throw err(WHY[why] || `중계 서버가 요청을 받지 않았습니다(${why}).`, 'relay');
  if (r.status === 401) throw err('네이버가 로그인을 받지 않았습니다. 아이디와 애플리케이션 비밀번호를 확인하고, 맞다면 네이버 보안설정의 해외 로그인 차단을 확인해 주세요.', 'auth', 401);
  return { status: r.status, text: await r.text() };
}
const XML = '<?xml version="1.0" encoding="utf-8"?>\n', NS = 'xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav" xmlns:CS="http://calendarserver.org/ns/" xmlns:A="http://apple.com/ns/ical/"';
const props = (x) => `${XML}<D:propfind ${NS}><D:prop>${x}</D:prop></D:propfind>`, xesc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const one = (el, n) => el.getElementsByTagNameNS('*', n)[0], txt = (el, n) => one(el, n)?.textContent.trim() || '';
const pathOf = (h) => { try { const u = new URL(h, HOST); return u.origin === HOST ? u.pathname : ''; } catch { return ''; } };
function answers(r, what) {
  if (r.status !== 207) throw err(`네이버가 ${what} 요청에 ${r.status}로 답했습니다.`, 'http', r.status);
  const d = new DOMParser().parseFromString(r.text, 'application/xml'); if (one(d, 'parsererror')) throw err('네이버의 대답을 읽지 못했습니다.', 'xml');
  return [...d.getElementsByTagNameNS('*', 'response')].map((el) => ({ el, href: pathOf([...el.children].find((c) => c.localName === 'href')?.textContent.trim() || '') })).filter((x) => x.href);
}
async function discover() {
  let home = '', me = '';
  for (const p of ['/', '/principals/', '/principals/users/{id}/']) {
    try { for (const { el } of answers(await ask('PROPFIND', p, { depth: 0, body: props('<D:current-user-principal/><C:calendar-home-set/>') }), '계정')) { const h = one(el, 'calendar-home-set'), u = one(el, 'current-user-principal'); if (h) home ||= pathOf(txt(h, 'href')); if (u) me ||= pathOf(txt(u, 'href')); } } catch (e) { if (e.code !== 'http' && e.code !== 'xml') throw e; }
    if (home) break;
  }
  if (!home && me) try { for (const { el } of answers(await ask('PROPFIND', me, { depth: 0, body: props('<C:calendar-home-set/>') }), '계정')) home ||= pathOf(txt(one(el, 'calendar-home-set') || el, 'href')); } catch (e) { if (e.code !== 'http') throw e; }
  return [...new Set([home, '/caldav/{id}/calendar/'].filter(Boolean))];
}
const COL = ['#1f9d55', '#2f6fdb', '#c2571a', '#8a4bc4', '#b3365f', '#0b7f8c', '#7a6a1c'];
async function calendars() {
  let bad; const list = [];
  for (const h of N.home ? [N.home] : await discover()) {
    try {
      for (const { el, href } of answers(await ask('PROPFIND', h, { depth: 1, body: props('<D:resourcetype/><D:displayname/><CS:getctag/><C:supported-calendar-component-set/><A:calendar-color/><D:current-user-privilege-set/>') }), '캘린더 목록')) {
        const type = one(el, 'resourcetype'); if (!type || !one(type, 'calendar')) continue;
        const comps = [...el.getElementsByTagNameNS('*', 'comp')].map((c) => (c.getAttribute('name') || '').toUpperCase()); if (comps.length && !comps.includes('VEVENT')) continue;
        const priv = one(el, 'current-user-privilege-set'), name = txt(el, 'displayname') || '네이버 캘린더', color = txt(el, 'calendar-color').match(/^#[0-9a-f]{6}/i)?.[0];
        list.push({ href: href.endsWith('/') ? href : href + '/', name: name.replace(/^\[기본\]\s*/, ''), color: color || COL[list.length % COL.length], ctag: txt(el, 'getctag'), ro: !!priv && !['all', 'write', 'write-content'].some((x) => one(priv, x)) });
      }
      if (list.length) { N.home = h; return list; }
    } catch (e) { if (e.code !== 'http' && e.code !== 'xml') throw e; bad = e; }
  }
  N.home = ''; throw bad || err('네이버 계정에서 캘린더를 찾지 못했습니다.', 'none');
}

// ---------- 받기 ----------
const u = (d) => add(d, -1).replace(/-/g, '') + 'T150000Z'; // 한국 시각 0시
async function getMany(cal, hrefs) {
  const got = new Map();
  for (let i = 0; i < hrefs.length; i += 50) for (const { el, href } of answers(await ask('REPORT', cal, { depth: 1, body: `${XML}<C:calendar-multiget ${NS}><D:prop><D:getetag/><C:calendar-data/></D:prop>${hrefs.slice(i, i + 50).map((h) => `<D:href>${xesc(h)}</D:href>`).join('')}</C:calendar-multiget>` }), '일정')) { const ics = one(el, 'calendar-data')?.textContent || ''; if (/BEGIN:VEVENT/.test(ics)) got.set(href, { href, cal, etag: txt(el, 'getetag'), ics }); }
  return got;
}
// 받는 사이에 이 기기에서 고친 일정은 먼저 받은 옛 내용으로 되돌리지 않는다
let seq = 0; const wrote = new Map(), mine = (h) => { wrote.set(h, ++seq); };
async function pull(cal) {
  const s0 = seq, free = (h) => (wrote.get(h) || 0) <= s0;
  const q = (range) => ask('REPORT', cal.href, { depth: 1, body: `${XML}<C:calendar-query ${NS}><D:prop><D:getetag/></D:prop><C:filter><C:comp-filter name="VCALENDAR"><C:comp-filter name="VEVENT">${range}</C:comp-filter></C:comp-filter></C:filter></C:calendar-query>` });
  const res = answers(await q(`<C:time-range start="${u(N.from)}" end="${u(add(N.to, 1))}"/>`), '일정 목록').filter((x) => x.href !== cal.href);
  const seen = new Set(res.map((x) => x.href)), want = res.filter(({ el, href }) => { const o = N.objs.get(href), tag = txt(el, 'getetag'); return !o || !tag || o.etag !== tag; }).map((x) => x.href);
  const got = await getMany(cal.href, want);
  for (const [h, o] of N.objs) if (o.cal === cal.href && !seen.has(h) && free(h)) N.objs.delete(h);
  for (const [h, o] of got) if (free(h)) N.objs.set(h, o);
}
const base = () => { const y = +today().slice(0, 4); return [`${y - 1}-01-01`, `${y + 2}-12-31`]; };
const keep = () => { if (!N.demo) store.write({ kv: { put: [['naver', { cals: N.cals, objs: [...N.objs.values()], at: N.at, range: [N.from, N.to], home: N.home }]] } }).catch(() => {}); };
export async function loadNaver() {
  [N.from, N.to] = base(); if (N.demo || !N.cfg.ok) return;
  const k = (await store.all('kv')).get('naver'); if (!k) return;
  N.cals = k.cals; N.objs = new Map(k.objs.map((o) => [o.href, o])); N.at = k.at; N.home = k.home; if (k.range[0] !== N.from || k.range[1] !== N.to) N.cals.forEach((c) => { c.done = ''; });
}
export const shown = (c) => !(N.cfg.hide || []).includes(c.href);
export const calBy = (h) => N.cals.find((c) => c.href === h);
let run = null;
/** 새로 받기. force: 바뀐 표시(ctag)가 같아도 다시 확인 */
export function refresh(force = false) {
  if (N.demo || !N.cfg.url || !N.cfg.key) return Promise.resolve(); if (run) return run.then(() => (force ? refresh(true) : undefined));
  N.busy = true; emit();
  run = (async () => {
    try {
      const old = new Map(N.cals.map((c) => [c.href, c.done])); let bad = null; N.cals = (await calendars()).map((c) => ({ ...c, done: old.get(c.href) || '' }));
      for (const c of N.cals) { if (!shown(c)) continue; const mark = `${c.ctag}|${N.from}|${N.to}`; if (!force && c.ctag && c.done === mark) continue; try { await pull(c); c.done = mark; } catch (e) { if (['net', 'relay', 'auth'].includes(e.code)) throw e; bad = err(`${c.name}: ${e.message}`, e.code); } }
      for (const [h, o] of N.objs) if (!calBy(o.cal)) N.objs.delete(h);
      N.at = Date.now(); N.error = bad ? bad.message : ''; keep();
    } catch (e) { N.error = e.message; N.busy = false; run = null; emit(); throw e; }
    N.busy = false; run = null; emit();
  })();
  return run;
}
/** 보려는 기간이 받아 둔 기간 밖이면 넓혀서 받는다. */
export function cover(a, b) { if (N.demo || !N.cfg.ok || (a >= N.from && b <= N.to)) return null; if (a < N.from) N.from = a.slice(0, 4) + '-01-01'; if (b > N.to) N.to = b.slice(0, 4) + '-12-31'; return refresh(); }
export async function connect(url, key) {
  const was = { ...N.cfg }; Object.assign(N.cfg, { url, key }); N.home = '';
  try { const l = await calendars(); saveCfg({ ok: true, hide: l.filter((c) => /할\s?일/.test(c.name)).map((c) => c.href) }); [N.from, N.to] = base(); await refresh(true); return N.cals.length; } catch (e) { if (!N.cfg.ok) N.cfg = { ...was, url }; else N.cfg = was; N.error = ''; saveCfg({}); throw e; }
}
export function disconnect() { N.cfg = {}; ls.del(LS); N.cals = []; N.objs.clear(); N.at = 0; N.home = ''; N.error = ''; store.write({ kv: { del: ['naver'] } }).catch(() => {}); emit(); }
export function toggleCal(href) { const h = N.cfg.hide || []; saveCfg({ hide: h.includes(href) ? h.filter((x) => x !== href) : [...h, href] }); emit(); if (shown({ href })) refresh().catch(() => {}); }

// ---------- 화면용 일정 ----------
let cache = null;
/** 날짜별 일정. 각 일정: {k,href,cal,title,s,e,t0,t1,loc,memo,rec,lock} lock: 고칠 수 없는 까닭, can: 완료 단추를 쓸 수 있는지 */
export function byDay() {
  if (cache) return cache; cache = { day: new Map(), ev: new Map() };
  for (const o of N.objs.values()) {
    const c = calBy(o.cal); if (!c || !shown(c)) continue; let l; try { l = expand(o.ics, N.from, N.to); } catch { continue; }
    for (const v of l) {
      Object.assign(v, { closed: want.get(o.href + '|' + v.rid) ?? DONE.test(v.title), can: !c.ro && !v.people, k: o.href + '|' + v.rid, href: o.href, cal: c, lock: c.ro ? '이 캘린더는 보기만 할 수 있습니다.' : v.rec ? '반복 일정의 내용은 네이버 캘린더에서 고쳐 주세요.' : v.people ? '참석자가 있는 일정은 네이버 캘린더에서 고쳐 주세요.' : '' }); cache.ev.set(v.k, v);
      for (let i = 0, n = Math.min(90, diff(v.s, v.e)); i <= n; i++) { const d = add(v.s, i); if (!cache.day.has(d)) cache.day.set(d, []); cache.day.get(d).push(v); }
    }
  }
  for (const a of cache.day.values()) a.sort((x, y) => (x.t0 || '').localeCompare(y.t0 || '') || x.title.localeCompare(y.title, 'ko'));
  return cache;
}

// ---------- 쓰기 ----------
const put = (o) => { mine(o.href); N.objs.set(o.href, o); keep(); emit(); };
const refuse = (s) => err(s === 403 ? '네이버가 이 캘린더에 쓰는 것을 허락하지 않았습니다.' : s === 404 ? '네이버에서 이미 지워진 일정입니다.' : `네이버가 저장을 받지 않았습니다(${s}).`, 'http', s);
/** 고치기 전에 네이버의 지금 내용을 확인한다. 그사이 바뀌었으면 새 내용을 보여 주고 멈춘다. */
async function latest(href) {
  const o = N.objs.get(href), now = (await getMany(o.cal, [href])).get(href);
  if (!now) { N.objs.delete(href); keep(); emit(); throw err('네이버에서 이미 지워진 일정입니다.', 'gone'); }
  if (JSON.stringify(parse(now.ics)) !== JSON.stringify(parse(o.ics))) { // 읽을 때마다 바뀔 수 있는 줄(DTSTAMP)은 견주지 않는다
     put(now); throw err('네이버에서 먼저 바뀐 일정입니다. 새 내용으로 바꿔 놓았으니 확인하고 다시 고쳐 주세요.', 'conflict'); }
  return now;
}
const after = async (href, cal, ics) => { try { const n = (await getMany(cal, [href])).get(href); if (n) return put(n); } catch { /* 다음 새로고침에서 맞춘다 */ } put({ href, cal, etag: '', ics }); refresh(true).catch(() => {}); };
export const newUid = () => crypto.randomUUID();
export async function create(cal, f, uid) {
  const ics = build(f, uid), href = `${cal}${uid}.ics`; if (N.demo) return put({ href, cal, etag: '', ics });
  const r = await ask('PUT', href, { body: ics, fresh: 1 }); // 응답이 끊겨 다시 눌러도 같은 uid라 두 번 생기지 않는다(412 = 이미 있음)
  if (![200, 201, 204, 412].includes(r.status)) throw refuse(r.status); await after(href, cal, ics);
}
export async function update(href, f) {
  if (N.demo) { const o = N.objs.get(href); return put({ ...o, ics: patch(o.ics, f) }); }
  const o = await latest(href), ics = patch(o.ics, f), r = await ask('PUT', href, { body: ics, ...(o.etag ? { match: o.etag } : {}) });
  if (r.status === 412) { await latest(href); throw err('네이버에서 먼저 바뀐 일정입니다. 다시 열어 확인해 주세요.', 'conflict'); } if (![200, 201, 204].includes(r.status)) throw refuse(r.status); await after(href, o.cal, ics);
}
export async function remove(href) {
  if (!N.demo) { const o = await latest(href), r = await ask('DELETE', href, o.etag ? { match: o.etag } : {}); if (r.status === 412) throw err('네이버에서 먼저 바뀐 일정이라 지우지 않았습니다.', 'conflict'); if (![200, 204, 404].includes(r.status)) throw refuse(r.status); }
  mine(href); N.objs.delete(href); keep(); emit();
}
// 완료: 업무 달력처럼 제목 앞에 [完]. 화면은 바로 바뀌고 네이버 저장은 뒤에서 한다. 반복 일정은 그 회차만.
const DONE = /^\s*\[[完완]\]\s*/, want = new Map(), work = new Map(), line = new Map(); // want: 회차→바라는 상태, line: 주소→차례(같은 일정은 한 번에 하나씩 저장)
export const label = (v) => v.title.replace(DONE, '') || v.title, waiting = (k) => want.has(k);
const queue = (href, f) => { const p = (line.get(href) || Promise.resolve()).then(f, f); line.set(href, p.catch(() => {})); return p; };
const sig = (ics, d) => expand(ics, add(d, -400), add(d, 400)).map((v) => [v.s, v.e, v.t0, v.t1, v.title.trim()].join(' ')).sort().join('\n');
/** 한 회차의 제목 바꾸기. 저장한 뒤 다시 읽어 다른 회차까지 그대로인지 보고, 아니면 원래 내용으로 되돌린다. */
async function updateOne(v, title) {
  if (N.demo) { const o = N.objs.get(v.href); return put({ ...o, ics: retitle(o.ics, v, title) }); }
  const o = await latest(v.href), ics = retitle(o.ics, v, title), r = await ask('PUT', v.href, { body: ics, ...(o.etag ? { match: o.etag } : {}) });
  if (r.status === 412) { await latest(v.href); throw err('네이버에서 먼저 바뀐 일정입니다.', 'conflict'); } if (![200, 201, 204].includes(r.status)) throw refuse(r.status);
  let now; try { now = (await getMany(o.cal, [v.href])).get(v.href); } catch { refresh(true).catch(() => {}); throw err('저장된 결과를 확인하지 못했습니다. 새로 받기로 확인해 주세요.', 'unsure'); }
  if (now && sig(now.ics, v.at.d) === sig(ics, v.at.d)) return put(now);
  if (!now || sig(now.ics, v.at.d) !== sig(o.ics, v.at.d)) { // 다른 회차까지 달라졌으면 되돌린다
    const b = await ask('PUT', v.href, { body: resend(o.ics), ...(now ? (now.etag ? { match: now.etag } : {}) : { fresh: 1 }) }).catch(() => ({ status: 0 })), chk = b.status >= 200 && b.status < 300 ? (await getMany(o.cal, [v.href]).catch(() => new Map())).get(v.href) : null;
    if (!chk || sig(chk.ics, v.at.d) !== sig(o.ics, v.at.d)) { if (chk || now) put(chk || now); throw err('네이버가 이 반복 일정을 다르게 저장했고 되돌리지도 못했습니다. 네이버 캘린더에서 이 일정을 확인해 주세요.', 'broken'); } put(chk);
  } else put(now);
  throw err('네이버가 한 회차만 바꾸는 것을 받아 주지 않아 원래대로 두었습니다.', 'one');
}
export function setDone(v, on) {
  const { k, href } = v; want.set(k, on); emit(); if (work.has(k)) return work.get(k); // 저장하는 사이 또 누르면 마지막 상태만 이어서 저장
  const p = queue(href, async () => {
    try {
      for (let miss = 0; want.has(k);) {
        const to = want.get(k), o = N.objs.get(href), x = o && (v.rec ? expand(o.ics, add(v.s, -1), add(v.e, 1)).find((y) => y.rid === v.rid) : { title: parse(o.ics)[0]?.title || '' }); if (!x) throw err('네이버에서 이미 지워졌거나 옮겨진 일정입니다.', 'gone');
        const t = x.title, next = to ? '[完]' + t : t.replace(DONE, '');
        if (DONE.test(t) !== to) try { await (v.rec ? updateOne({ ...x, href }, next) : update(href, { title: next })); } catch (e) { if (e.code === 'conflict' && miss++ < 2) continue; throw e; } // 제목 앞만 바꾸므로 새 내용 위에 다시 해도 안전하다
        if (want.get(k) === to) want.delete(k);
      }
    } finally { want.delete(k); work.delete(k); emit(); }
  });
  work.set(k, p); return p;
}
/** 찾기: 반복 일정은 한 번만(오늘과 가까운 회차) */
export function find(text) {
  const w = text.trim().toLowerCase().split(/\s+/).filter(Boolean); if (!w.length) return []; const by = new Map(), t = today(), far = (v) => Math.abs(diff(t, v.s));
  for (const v of byDay().ev.values()) { const s = `${v.title} ${v.loc} ${v.memo} ${v.cal.name}`.toLowerCase(); if (!w.every((x) => s.includes(x))) continue; const o = by.get(v.href); if (!o || far(v) < far(o)) by.set(v.href, v); }
  return [...by.values()].sort((a, b) => b.s.localeCompare(a.s));
}
export function demo() {
  N.demo = true; [N.from, N.to] = base(); const t = today(), A = '/demo/1/', B = '/demo/2/', C = '/demo/3/'; let i = 0;
  N.cals = [{ href: A, name: '내 캘린더', color: '#1f9d55' }, { href: B, name: '가족', color: '#c2571a' }, { href: C, name: '구독 달력', color: '#2f6fdb', ro: true }];
  const p = (cal, title, n, t0 = '', t1 = '', x = {}, rule = '') => { const id = 'n' + i++, s = add(t, n), ics = build({ title, s, e: add(s, x.days || 0), t0, t1, loc: x.loc || '', memo: x.memo || '' }, id); N.objs.set(cal + id, { href: cal + id, cal, etag: '', ics: rule ? ics.replace('SEQUENCE:0', `RRULE:${rule}\r\nSEQUENCE:0`) : ics }); };
  p(A, '치과 정기 검진', 0, '18:30', '19:30', { loc: '시청역 3번 출구', memo: '지난 엑스레이 가져가기' }); p(A, '등산 모임', 4, '08:00', '13:00', { loc: '북한산 입구' }); p(A, '동창 저녁', -6, '19:00', '21:00'); p(A, '자동차 점검', 9, '10:00', '11:00'); p(A, '도서 반납', 2);
  p(B, '가족 여행', 11, '', '', { days: 2, memo: '숙소 체크인 3시' }); p(B, '수영 강습', -28, '07:00', '08:00', {}, 'FREQ=WEEKLY'); p(B, '결혼기념일', -350, '', '', {}, 'FREQ=YEARLY'); p(C, '전시회 마지막 날', 6);
}
