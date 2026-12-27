// 가짜 구글 서버로 전체 흐름을 시험한다. 실제 캘린더에는 접속하지 않는다.
// 실행: PLAYWRIGHT=<playwright 모듈 경로> node tests/e2e.mjs [일정.json]
import assert from 'node:assert/strict';
import http from 'node:http'; import { readFileSync, existsSync } from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const ROOT = path.resolve(import.meta.dirname, '..'), OUT = process.env.OUT || '/tmp';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, r) => { let f = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (f.endsWith('/')) f += 'index.html'; if (!f.startsWith(ROOT) || !existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'text/plain' }); r.end(readFileSync(f)); }).listen(0);
await new Promise((ok) => srv.once('listening', ok)); const URL0 = `http://localhost:${srv.address().port}/`;

const T = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), plus = (n) => new Date(Date.parse(T) + n * 864e5).toISOString().slice(0, 10);
const G = { rev: 1, log: [], ev: new Map(), expire: false, down: false };
const WORK = 'work@x', HOL = 'ko#holiday@x';
const put = (g) => { G.ev.set(g.id, { status: 'confirmed', cal: WORK, htmlLink: 'https://calendar.google.com/x', reminders: { useDefault: false }, ...g, rev: ++G.rev }); };
const VM = '<style type="text/css">\np { margin: 0 } </style><p class="Normal ">26.12.2(수) 메일접수</p><p class="Normal ">&nbsp;</p><p class="Normal "><a href="https://a.b/c">첨부</a></p>';
const all = (d) => ({ start: { date: d }, end: { date: new Date(Date.parse(d) + 864e5).toISOString().slice(0, 10) } });
if (process.argv[2]) for (const e of JSON.parse(readFileSync(process.argv[2])).events) put(e);
put({ id: 'aaaaa1', summary: '[홍길동][초안]SP26-901_가온테크(김하늘 대표)_시험용 급수 장치', description: VM, ...all(T) });
put({ id: 'aaaaa2', summary: '[홍길동][검토]누리바이오_시험용 밀린 일', description: '', ...all(plus(-3)) });
put({ id: 'aaaaa3', summary: '[홍길동][기일]SP26-902_다온_시험용 기일', colorId: '11', ...all(plus(5)) });
put({ id: 'aaaaa4', summary: '시험용 방문', start: { dateTime: T + 'T14:00:00+09:00' }, end: { dateTime: T + 'T15:00:00+09:00' } });
put({ id: 'hhhhh1', cal: HOL, summary: '임시공휴일', description: '공휴일', ...all(plus(2)) });

const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: 'Asia/Seoul', locale: 'ko-KR' });
await ctx.route('https://accounts.google.com/gsi/client', (r) => r.fulfill({ contentType: 'text/javascript', body: `window.__logins=0;window.google={accounts:{oauth2:{initTokenClient:(c)=>({requestAccessToken(){window.__logins++;setTimeout(()=>c.callback({access_token:'tok',expires_in:3600,scope:c.scope}),30)}}),hasGrantedAllScopes:()=>true}}}` }));
await ctx.route('https://www.googleapis.com/calendar/v3/**', async (r) => {
  const q = r.request(), u = new URL(q.url()), p = decodeURIComponent(u.pathname.replace('/calendar/v3/', '')).split('/'), J = (s, x) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(x ?? {}), headers: { 'access-control-allow-origin': '*' } });
  if (G.down) return r.abort(); if (G.expire) return J(401, { error: { message: 'expired' } });
  const body = q.postData() ? JSON.parse(q.postData()) : null; if (q.method() !== 'GET') G.log.push([q.method(), p[3] || '', body]);
  if (p[0] === 'users') return J(200, { items: [{ id: 'me@x', summary: 'me@x', primary: true, accessRole: 'owner' }, { id: WORK, summary: '홍길동_일정', accessRole: 'owner', backgroundColor: '#24c' }, { id: HOL, summary: '대한민국의 휴일', accessRole: 'reader' }] });
  const out = ({ rev, cal, ...g }) => g;
  if (q.method() === 'GET' && !p[3]) {
    const since = u.searchParams.get('syncToken'), l = [...G.ev.values()].filter((e) => e.cal === p[1] && (since ? e.rev > +since : e.status !== 'cancelled')), at = +(u.searchParams.get('pageToken') || 0), page = l.slice(at, at + 100);
    if (since) assert.ok(!u.searchParams.get('timeMin'), 'syncToken과 timeMin을 함께 보내면 안 된다');
    return J(200, { items: page.map(out), ...(at + 100 < l.length ? { nextPageToken: String(at + 100) } : { nextSyncToken: String(G.rev) }) });
  }
  if (q.method() === 'POST') { if (G.ev.has(body.id)) return J(409, { error: { message: 'dup' } }); assert.match(body.id, /^[a-v0-9]{5,}$/); put({ ...body, cal: p[1] }); if (G.dropOnce) { G.dropOnce = false; return r.abort(); } return J(200, out(G.ev.get(body.id))); }
  const e = G.ev.get(p[3]); if (!e) return J(404, { error: { message: 'none' } });
  if (q.method() === 'GET') return J(200, out(e));
  if (q.method() === 'DELETE') { e.status = 'cancelled'; e.rev = ++G.rev; return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); }
  for (const [k, v] of Object.entries(body)) if (k === 'start' || k === 'end') { e[k] = { ...e[k], ...v }; for (const z in e[k]) if (e[k][z] === null) delete e[k][z]; } else if (v === null) delete e[k]; else e[k] = v;
  e.rev = ++G.rev; return J(200, out(e));
});
const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(e.stack)); pg.on('console', (m) => m.type() === 'error' && !/Failed to load|ERR_/.test(m.text()) && errs.push(m.text()));
let n = 0; const step = async (name, f) => { try { await f(); n++; console.log('✓', name); } catch (e) { console.log('✗', name, '\n', e.message); await pg.screenshot({ path: OUT + '/fail.png' }); process.exitCode = 1; } };
const pill = (t) => pg.waitForFunction((x) => document.querySelector('#pill').textContent.includes(x), t, { timeout: 12000 });
const S = (f, a) => pg.evaluate(`import('/js/sync.js').then((m)=>(${f})(m,${JSON.stringify(a ?? null)}))`);
const openEv = async (k) => { await S(`(m,k)=>import('/js/editor.js').then(e=>e.openDetail(k))`, `${WORK}|${k}`); await pg.waitForSelector('dialog.detail[open]'); };
const sum = (id) => G.ev.get(id).summary;

await step('연결하고 업무 캘린더 고르기', async () => { await pg.goto(URL0); await pill('구글 연결'); await pg.click('#pill'); await pg.waitForSelector('text=업무 캘린더 고르기'); await pg.check(`input[name=w][value="${WORK}"]`); await pg.click('dialog button.primary'); await pill('동기화됨'); assert.equal(await S('(m)=>m.S.view.size'), G.ev.size); });
await step('체크 → 제목 맨 앞에 [完]', async () => { await pg.click(`[data-tick="${WORK}|aaaaa1"]`); await pill('동기화됨'); await pg.waitForTimeout(500); assert.equal(sum('aaaaa1'), '[完][홍길동][초안]SP26-901_가온테크(김하늘 대표)_시험용 급수 장치'); const l = G.log.at(-1); assert.deepEqual(Object.keys(l[2]), ['summary']); });
await step('실행취소', async () => { await pg.click('#toast button'); await pg.waitForTimeout(600); assert.ok(!sum('aaaaa1').includes('完')); });
await step('경과 기록하고 완료: 메모 원래 서식 유지', async () => { await openEv('aaaaa1'); await pg.click('[data-ph="초안송부"]'); await pg.screenshot({ path: OUT + '/detail.png' }); await pg.click('[data-log=done]'); await pg.click('dialog [data-close]'); await pg.waitForTimeout(700); const e = G.ev.get('aaaaa1'); assert.ok(e.description.startsWith(VM)); assert.match(e.description, /\d+\.\d+\.\d+\(.\) 초안송부<\/p>$/); assert.match(e.summary, /^\[完\]/); });
await step('다음 단계(출원) 만들기', async () => { await openEv('aaaaa1'); await pg.click('[data-next="0"]'); await pg.waitForSelector('dialog.edit[open]'); assert.equal(await pg.textContent('#eOut'), '[홍길동][출원]SP26-901_가온테크(김하늘 대표)_시험용 급수 장치'); await pg.screenshot({ path: OUT + '/edit.png' }); await pg.click('dialog button.primary'); await pg.waitForTimeout(700); const e = [...G.ev.values()].find((x) => x.summary.startsWith('[홍길동][출원]SP26-901')); assert.ok(e.start.date && e.description.includes('초안송부') && e.reminders.useDefault === false); });
await step('빠른 입력으로 미팅 등록', async () => { await pg.fill('#quickIn', '내일 오후 3시 가온테크 내방'); await pg.press('#quickIn', 'Enter'); await pg.waitForSelector('dialog.edit[open]'); await pg.click('dialog button.primary'); await pg.waitForTimeout(700); const e = [...G.ev.values()].find((x) => x.summary === '가온테크 내방'); assert.equal(e.start.dateTime, plus(1) + 'T15:00:00'); assert.equal(e.end.dateTime, plus(1) + 'T16:00:00'); assert.equal(e.reminders.useDefault, true); });
await step('밀린 일 넘기기([기일] 제외)', async () => { await pg.click('[data-roll=past]'); await pg.waitForSelector('text=밀린 일 넘기기'); await pg.fill('#rD', plus(1)); await pg.click('#rGo'); await pill('동기화됨'); await pg.waitForTimeout(900); assert.deepEqual(G.ev.get('aaaaa2').start, { date: plus(1) }); assert.equal(G.ev.get('aaaaa3').start.date, plus(5)); });
await step('종일 → 시간 일정으로 바꾸기', async () => { await openEv('aaaaa2'); await pg.click('[data-edit]'); await pg.fill('#eT0', '10:00'); await pg.click('dialog button.primary'); await pg.waitForTimeout(700); const s = G.ev.get('aaaaa2').start; assert.ok(s.dateTime?.endsWith('T10:00:00') && !s.date); });
await step('끌어서 날짜 옮기기', async () => { const c = pg.locator(`.chip[data-k="${WORK}|aaaaa4"]`).first(); if (!(await c.count())) return console.log('  (칸에 안 보여 건너뜀)'); const target = T.slice(8) > '15' ? plus(-4) : plus(4); await c.dragTo(pg.locator(`.cell[data-d="${target}"]`)); await pg.waitForTimeout(700); assert.equal(G.ev.get('aaaaa4').start.dateTime, target + 'T14:00:00'); });
await step('구글에서 바뀐 것 받아 오기(증분)', async () => { put({ ...G.ev.get('aaaaa3'), summary: '[홍길동][기일]SP26-902_다온_구글에서 바꾼 이름' }); put({ id: 'bbbbb1', summary: '[홍길동][검토]새로 온 일', ...all(T) }); G.ev.get('aaaaa4').status = 'cancelled'; G.ev.get('aaaaa4').rev = ++G.rev; await pg.click('#pill'); await pg.waitForTimeout(500); const v = await S(`(m)=>[m.S.view.get('${WORK}|aaaaa3').name,m.S.view.has('${WORK}|bbbbb1'),m.S.view.has('${WORK}|aaaaa4')]`); assert.deepEqual(v, ['구글에서 바꾼 이름', true, false]); });
await step('오프라인 수정 → 새로 열어도 남고 → 연결되면 전송', async () => { G.down = true; await S(`(m)=>{m.update('${WORK}|bbbbb1',{},{append:['오프라인 기록']})}`); await pg.waitForTimeout(600); await pg.reload(); await pill('대기').catch(() => {}); assert.ok(await S(`(m)=>m.S.memos.get('${WORK}|bbbbb1').includes('오프라인 기록')&&m.S.ops.length===1`)); G.down = false; await S('(m)=>m.sync()'); await pg.waitForTimeout(400); assert.ok(G.ev.get('bbbbb1').description.includes('오프라인 기록')); });
await step('응답이 끊긴 등록을 다시 보내도 한 건만', async () => { G.dropOnce = true; await S(`(m)=>{m.create('${WORK}',{summary:'끊김 시험',s:'${T}',e:'${T}'},'메모')}`); await pg.waitForTimeout(700); await S('(m)=>m.sync()'); await pg.waitForTimeout(400); assert.equal([...G.ev.values()].filter((x) => x.summary === '끊김 시험').length, 1); assert.equal(await S('(m)=>m.S.ops.length'), 0); });
await step('로그인 만료: 저장은 남고 누르면 이어짐', async () => { G.expire = true; await S(`(m)=>{m.update('${WORK}|bbbbb1',{color:'5'})}`); await pill('다시 연결 · 대기 1'); G.expire = false; await pg.click('#pill'); await pill('동기화됨'); await pg.waitForTimeout(300); assert.equal(G.ev.get('bbbbb1').colorId, '5'); });
await step('동시에 고친 제목은 덮어쓰지 않고 묻기', async () => { G.ev.get('bbbbb1').summary = '[홍길동][검토]다른 기기에서 바꿈'; G.ev.get('bbbbb1').rev = ++G.rev; await S(`(m)=>{m.update('${WORK}|bbbbb1',{summary:'[홍길동][검토]내가 바꿈'})}`); await pill('확인 1건'); assert.equal(sum('bbbbb1'), '[홍길동][검토]다른 기기에서 바꿈'); await pg.click('#pill'); await pg.click('[data-x="0"]'); await pill('동기화됨'); await pg.waitForTimeout(300); assert.equal(await S(`(m)=>m.S.view.get('${WORK}|bbbbb1').name`), '다른 기기에서 바꿈'); });
await step('삭제 → 실행취소, 삭제 → 전송', async () => { await openEv('bbbbb1'); await pg.click('[data-del]'); await pg.click('#toast button'); assert.ok(await S(`(m)=>m.S.view.has('${WORK}|bbbbb1')`)); await openEv('bbbbb1'); await pg.click('[data-del]'); await pg.waitForTimeout(8000); assert.equal(G.ev.get('bbbbb1').status, 'cancelled'); });
await step('검색(메모 포함)', async () => { await pg.keyboard.press('/'); await pg.fill('#q', '첨부 급수'); await pg.waitForSelector('#qr .card'); await pg.keyboard.press('Escape'); });
if (process.argv[2]) {
  await step('실제 자료 숫자 대조', async () => {
    if (process.env.STAFF) { await S('(m,s)=>m.saveSettings({staff:s})', process.env.STAFF); await pg.waitForTimeout(400); }
    const r = await pg.evaluate(async () => { const [{ S }, d] = [await import('/js/sync.js'), await import('/js/dashboard.js')]; const l = d.work(), c = d.compute(l, { a: '2026-12-01', b: '2026-12-31' }); return { work: l.length, fin: c.finished.length, p: c.finished.filter((v) => v.right === '특허').length, d: c.finished.filter((v) => v.right === '디자인').length, open: c.open.length, size: S.view.size }; });
    console.log('  화면 계산:', JSON.stringify(r));
  });
  const t0 = Date.now(); await pg.reload(); await pg.waitForSelector('.chip'); console.log('  저장본으로 다시 열기', Date.now() - t0, 'ms');
}
await pg.waitForTimeout(300); await pg.screenshot({ path: OUT + '/r-month.png' });
await pg.keyboard.press('g'); await pg.waitForTimeout(300); await pg.screenshot({ path: OUT + '/r-dash.png' });
// 화면 그림(예시 자료)
const shot = async (name, w, h, dark, setup, mobile) => { const c = await b.newContext({ viewport: { width: w, height: h }, colorScheme: dark ? 'dark' : 'light', deviceScaleFactor: mobile ? 2 : 1, hasTouch: !!mobile, isMobile: !!mobile, timezoneId: 'Asia/Seoul', locale: 'ko-KR' }); const p = await c.newPage(); p.on('pageerror', (e) => errs.push(name + ' ' + e.stack)); await p.goto(URL0 + '?demo=1'); await p.waitForSelector('.chip'); await setup?.(p); await p.waitForTimeout(250); const over = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1); if (over) errs.push(name + ' 가로 넘침'); await p.screenshot({ path: `${OUT}/${name}.png` }); await c.close(); };
await shot('d-month', 1366, 768); await shot('d-week', 1366, 768, true, (p) => p.keyboard.press('w')); await shot('d-day', 1366, 768, false, (p) => p.keyboard.press('d')); await shot('d-dash', 1366, 1500, false, (p) => p.keyboard.press('g'));
await shot('m-month', 390, 844, false, null, true); await shot('m-dash', 390, 1900, false, (p) => p.click('[data-tab=dash]'), true); await shot('m-edit', 390, 844, true, (p) => p.click('.fab'), true); await shot('m-week', 390, 844, false, (p) => p.click('[data-view=week]'), true); await shot('m-detail', 390, 844, false, (p) => p.click('.side .cardmain'), true);
await step('서비스 워커와 오프라인 열기', async () => { await pg.evaluate(() => navigator.serviceWorker.ready); await pg.waitForTimeout(500); await pg.reload(); srv.closeAllConnections(); await new Promise((ok) => srv.close(ok)); await pg.reload(); await pg.waitForSelector('.chip,.kpi', { timeout: 8000 }); });
console.log(errs.length ? '오류:\n' + errs.join('\n') : '화면 오류 없음'); if (errs.length) process.exitCode = 1;
console.log(`e2e: ${n}개 통과`); await b.close(); process.exit();
