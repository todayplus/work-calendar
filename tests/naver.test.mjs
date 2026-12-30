import assert from 'node:assert/strict';
import { expand, build, patch, parse, retitle } from '../js/ical.js';
import { add } from '../js/dates.js';
import { server, USER, PW } from './caldav.mock.mjs';
import relay from '../relay/worker.js';
let n = 0; const ok = (name, f) => Promise.resolve().then(f).then(() => { n++; }, (e) => { console.log('✗', name, '\n', e.message); process.exitCode = 1; });
const T = '2026-12-29', M = server(T), get = (c, u) => M.ev.get(`${M.H}${c}/${u}.ics`).ics, ex = (i, a = add(T, -30), b = add(T, 30)) => expand(i, a, b).map((v) => `${v.s}${v.e !== v.s ? '~' + v.e : ''} ${v.t0} ${v.title}`.replace('  ', ' ')).sort();
await ok('시간·종일·여러 날·UTC', () => { assert.deepEqual(ex(get(101, 'dent')), ['2026-12-29 18:30 치과 정기 검진']); assert.deepEqual(ex(get(101, 'trip')), ['2027-01-01~2027-01-03 가족 여행']); assert.deepEqual(ex(get(103, 'sub')), ['2026-12-31 10:00 구독 행사']); const v = expand(get(101, 'dent'), T, T)[0]; assert.equal(v.loc, '서울 시험로 1, 2층'); assert.equal(v.memo, '첫 줄\n둘째 줄'); assert.equal(v.t1, '19:30'); });
await ok('반복: 뺀 회차와 옮긴 회차', () => assert.deepEqual(ex(get(102, 'swim'), add(T, -14), add(T, 14)), ['2026-12-15 07:00 수영 강습', '2026-12-29 07:00 수영 강습', '2027-01-06 09:00 수영 강습(보강)', '2027-01-12 07:00 수영 강습']));
await ok('음력 기념일은 옮긴 날짜로만', () => assert.deepEqual(ex(get(102, 'moon')), ['2026-12-30 음력 생신']));
await ok('자정에 끝나는 일정, 다른 시간대', () => { const w = (a, b) => M.wrap(['UID:x', 'SUMMARY:x', a, b]); const v = expand(w('DTSTART;TZID=Asia/Seoul:20261229T220000', 'DTEND;TZID=Asia/Seoul:20261230T000000'), T, T)[0]; assert.deepEqual([v.e, v.t1], [T, '24:00']); const u = expand(w('DTSTART;TZID=America/New_York:20260701T090000', 'DURATION:PT1H30M'), '2026-07-01', '2026-07-02')[0]; assert.deepEqual([u.s, u.t0, u.t1], ['2026-07-01', '22:00', '23:30']); });
await ok('만들기 → 다시 읽기, 긴 줄 접기', () => { const f = { title: '저녁, 약속; "가"\\나 ' + '긴'.repeat(60), s: T, e: T, t0: '19:00', t1: '20:30', loc: '시험; 식당', memo: '첫\n둘' }, i = build(f, 'u1'); assert.ok(i.split('\r\n').every((l) => Buffer.byteLength(l) <= 75)); const v = expand(i, T, T)[0]; for (const k in f) assert.equal(v[k], f[k], k); assert.deepEqual(ex(build({ title: '종일', s: T, e: add(T, 2), t0: '', t1: '', loc: '', memo: '' }, 'u2')), ['2026-12-29~2026-12-31 종일']); });
await ok('고치기: 알림과 모르는 줄은 그대로', () => { const o = get(101, 'dent'), i = patch(o, { title: '치과 변경' }); assert.ok(i.includes('X-NAVER-STICKER-ID:001') && i.includes('TRIGGER:-PT30M') && i.includes('DESCRIPTION:알림 글') && i.includes('SEQUENCE:1')); const a = parse(o)[0], b = parse(i)[0]; assert.equal(b.title, '치과 변경'); assert.deepEqual([b.a, b.b, b.loc, b.memo], [a.a, a.b, a.loc, a.memo]); const j = patch(i, { s: add(T, 1), e: add(T, 1), t0: '', t1: '', memo: '' }); const v = expand(j, T, add(T, 3))[0]; assert.deepEqual([v.s, v.e, v.t0, v.memo, v.loc], [add(T, 1), add(T, 1), '', '', a.loc]); assert.ok(j.includes('SEQUENCE:2') && j.includes('DESCRIPTION:알림 글')); });
await ok('반복 한 회차만 [完], 되돌리면 예외도 없어진다', () => {
  const w = (...x) => M.wrap(['UID:r', 'SUMMARY:회의', ...x, 'LOCATION:시험실', 'X-NAVER-LUNAR-RULE:1', 'BEGIN:VALARM', 'TRIGGER:-PT10M', 'DESCRIPTION:알림', 'END:VALARM']), f = add(T, -20), t = add(T, 40);
  for (const i of [get(102, 'swim'), w('DTSTART;TZID=Asia/Seoul:20261201T220000', 'DTEND;TZID=Asia/Seoul:20261202T010000', 'RRULE:FREQ=DAILY;COUNT=60'), w('DTSTART;VALUE=DATE:20261201', 'DTEND;VALUE=DATE:20261203', 'RRULE:FREQ=WEEKLY'), w('DTSTART:20261201T230000Z', 'DURATION:PT30M', 'RRULE:FREQ=WEEKLY'), w('DTSTART;TZID=America/New_York:20261201T200000', 'DTEND;TZID=America/New_York:20261201T210000', 'RRULE:FREQ=WEEKLY')]) {
    const a = expand(i, f, t), one = a.find((v) => v.s >= T && v.at.d !== '2027-01-06'), j = retitle(i, one, '[完]' + one.title), b = expand(j, f, t), S = (l) => l.map((v) => [v.s, v.e, v.t0, v.t1, v.title, v.loc].join()).sort();
    assert.deepEqual(S(b), S(a.map((v) => (v.rid === one.rid ? { ...v, title: '[完]' + v.title } : v)))); assert.equal((j.match(/RRULE/g) || []).length, 1); assert.equal((j.match(/LUNAR/g) || []).length, (i.match(/LUNAR/g) || []).length); assert.equal(parse(j).length, parse(i).length + 1);
    const back = retitle(j, b.find((v) => v.rid === one.rid), one.title); assert.equal(back, retitle(j, one, one.title)); assert.deepEqual(parse(back), parse(i));
  }
  const s = get(102, 'swim'), mv = expand(s, f, t).find((v) => v.title.includes('보강')), k = retitle(s, mv, '[完]' + mv.title); assert.equal(parse(k).length, parse(s).length); assert.ok(ex(k).some((x) => x === '2027-01-06 09:00 [完]수영 강습(보강)')); assert.deepEqual(ex(retitle(k, mv, mv.title)), ex(s));
});
// 중계 서버
const env = { NAVER_ID: USER + '@naver.com', NAVER_PW: PW, APP_KEY: 'k'.repeat(24) }, real = globalThis.fetch, hits = [];
globalThis.fetch = async (u, o) => { hits.push(u); const x = new URL(u); assert.equal(x.origin, 'https://caldav.calendar.naver.com'); if (x.pathname === '/moved') return new Response(null, { status: 302, headers: { location: 'https://evil.example/' } }); const r = M.handle(o.method, x.pathname, Object.fromEntries(Object.entries(o.headers).map(([k, v]) => [k.toLowerCase(), v])), o.body); return new Response(r.status === 204 ? null : r.body, { status: r.status, headers: r.headers }); };
const call = (q, { key = env.APP_KEY, origin = 'https://todayplus.github.io', method = 'POST', e = env } = {}) => relay.fetch(new Request('https://x.workers.dev/', { method, headers: { Origin: origin, Authorization: 'Bearer ' + key }, body: method === 'POST' ? JSON.stringify(q) : undefined }), e);
await ok('중계: 정상 요청과 아이디 넣기', async () => { const r = await call({ m: 'PROPFIND', path: '/caldav/{id}/calendar/', depth: 1 }); assert.equal(r.status, 207); assert.equal(r.headers.get('x-relay'), 'ok'); assert.match(await r.text(), /내 캘린더/); assert.equal((await call({}, { method: 'OPTIONS' })).status, 204); });
await ok('중계: 막아야 할 것', async () => {
  const before = hits.length, why = async (...a) => (await call(...a)).headers.get('x-relay'), P = { m: 'PROPFIND', path: '/' };
  assert.equal(await why(P, { key: 'x' }), 'key'); assert.equal(await why(P, { origin: 'https://evil.example' }), 'origin'); assert.equal(await why(P, { e: { ...env, APP_KEY: '' } }), 'setup'); assert.equal(await why(P, { e: { ...env, APP_KEY: 'short' } }), 'setup');
  const lack = async (e) => (await call(P, { e: { ...env, ...e } })).text(); assert.equal(await lack({ NAVER_ID: '', APP_KEY: 'short' }), 'NAVER_ID APP_KEY:short'); assert.equal(await lack({ NAVER_PW: undefined, APP_KEY: undefined }), 'NAVER_PW APP_KEY');
  for (const path of ['//evil.example/x', 'https://evil.example/', 'http://caldav.calendar.naver.com/', '/\\evil.example']) assert.equal(await why({ m: 'PROPFIND', path }), 'path', path);
  assert.equal(await why({ m: 'POST', path: '/' }), 'method'); for (const path of [M.H + '101/', M.H + '101', M.H, '/a/.ics', M.H + '101/x.ics/..']) assert.equal(await why({ m: 'DELETE', path }), 'path', path);
  assert.equal(hits.length, before); assert.equal(await why({ m: 'GET', path: '/moved' }), 'redirect');
  const g = await (await call(null, { method: 'GET' })).text(); assert.ok(!g.includes(USER) && !g.includes(PW));
});
globalThis.fetch = real; console.log(`naver: ${n}개 통과`);
