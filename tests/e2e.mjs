// 가짜 구글 서버로 전체 흐름을 시험한다. 실제 캘린더에는 접속하지 않는다.
// 실행: PLAYWRIGHT=<playwright 모듈 경로> node tests/e2e.mjs [일정.json]
import assert from 'node:assert/strict';
import http from 'node:http'; import { readFileSync, existsSync } from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
import { server, USER, PW } from './caldav.mock.mjs'; import relay from '../relay/worker.js';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const ROOT = path.resolve(import.meta.dirname, '..'), OUT = process.env.OUT || '/tmp';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, r) => { let f = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (f.endsWith('/')) f += 'index.html'; if (!f.startsWith(ROOT) || !existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'text/plain' }); r.end(readFileSync(f)); }).listen(0);
await new Promise((ok) => srv.once('listening', ok)); const URL0 = `http://localhost:${srv.address().port}/`;

const T = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), plus = (n) => new Date(Date.parse(T) + n * 864e5).toISOString().slice(0, 10);
const G = { rev: 1, log: [], ev: new Map(), expire: false, down: false };
const WORK = 'work@x', HOL = 'ko#holiday@x';
G.lists = []; const inSpan = (e, u) => { const ms = (x) => Date.parse(x.dateTime || x.date + 'T00:00:00+09:00'), a = u.searchParams.get('timeMin'), b = u.searchParams.get('timeMax'); return (!a || ms(e.end) > Date.parse(a)) && (!b || ms(e.start) < Date.parse(b)); };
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
  if (p[0] === 'users') return J(200, { items: [{ id: 'me@x', summary: 'me@x', primary: true, accessRole: 'owner' }, { id: WORK, summary: '홍길동_일정', accessRole: 'owner', backgroundColor: '#24c' }, { id: 'peer@x', summary: '김동료_일정', accessRole: 'owner' }, { id: HOL, summary: '대한민국의 휴일', accessRole: 'reader' }] });
  const out = ({ rev, cal, ...g }) => g;
  if (q.method() === 'GET' && !p[3]) {
    const since = u.searchParams.get('syncToken'), l = [...G.ev.values()].filter((e) => e.cal === p[1] && (since ? e.rev > +since : e.status !== 'cancelled' && inSpan(e, u))), _g = G.lists.push([p[1], u.searchParams.get('timeMin'), u.searchParams.get('timeMax')]), at = +(u.searchParams.get('pageToken') || 0), page = l.slice(at, at + 100);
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
const NOTICE = `<body style="font:15px 'Noto Sans CJK KR',sans-serif"><p>10-2026-0123456</p><p>발송번호: 9-5-2026-000000001</p><p>발송일자: ${plus(-2).replace(/-/g, '.')}.</p><p>제출기일: ${plus(58).replace(/-/g, '.')}.</p><h2>지 식 재 산 처</h2><h1>의견제출통지서</h1><p>출 원 인 성 명 주식회사 가온테크 (특허고객번호: 120000000000)</p><p>발 명 의 명 칭 시험용 급수 장치</p><p>출 원 번 호 10-2026-0123456</p><p>출 원 일 자 2026.08.31.</p><p>1. 이 출원에 대한 심사결과</p><p>[심사결과]</p><p>□ 심사 대상 청구항 : 제1-10항</p><p>□ 이 출원의 거절이유가 있는 부분과 관련 법조항</p><p>순번 거절이유가 있는 부분 관련 법조항</p><p>1 청구항 제1항, 제3-5항 특허법 제29조제2항</p><p>[구체적인 거절이유]</p><p>건설기술심사과 심사관 김하늘</p><p>지식재산처 건설기술심사과 ☎042-481-0000(대표번호)</p>`;
await step('통지서 PDF → [OA검토]·[기일] 두 건', async () => {
  put({ id: 'ccccc1', summary: '[完][홍길동][출원]SP26-901_가온테크(김하늘 대표)_시험용 급수 장치', description: '<p>26.8.31(월) 출원완료</p><p>10-2026-0123456</p>', ...all(plus(-40)) });
  await pg.click('#pill'); await pg.waitForTimeout(500);
  const tmp = await ctx.newPage(); await tmp.setContent(NOTICE); const buffer = await tmp.pdf(); await tmp.close();
  const [fc] = await Promise.all([pg.waitForEvent('filechooser'), pg.click('[data-pdf]').then(() => pg.click('.dropzone'))]); await fc.setFiles({ name: '통지서.pdf', mimeType: 'application/pdf', buffer });
  await pg.waitForSelector('text=의견제출통지서 등록', { timeout: 15000 }); await pg.waitForTimeout(200); await pg.screenshot({ path: OUT + '/notice.png' });
  assert.equal(await pg.textContent('[data-o=기일]'), '[홍길동][기일][부분]SP26-901_가온테크(김하늘 대표)_시험용 급수 장치'); await pg.click('#nGo'); await pill('동기화됨'); await pg.waitForTimeout(900);
  const mk = [...G.ev.values()].filter((e) => /\[(기일|OA검토)\]\[부분\]SP26-901/.test(e.summary)); assert.equal(mk.length, 2);
  const due = mk.find((e) => e.summary.includes('기일')); assert.equal(due.start.date, plus(58)); assert.equal(due.colorId, '11'); assert.match(due.description, /10-2026-0123456<\/p><p>2026\.08\.31 출원<\/p><p>부분<\/p><p>29\.2<\/p><p>건설기술심사과 김하늘 심사관\(042-481-0000\)<\/p><p>제출기일 : /);
});
await step('끌어다 놓기 안내: 끄는 동안만, 일정을 가리지 않게', async () => {
  put({ id: 'ccccc2', summary: '[完-포기][홍길동][출원]SP26-902_가온테크_포기한 건', ...all(T) }); await pg.click('#pill'); await pg.waitForSelector('.chip:has-text("포기한 건")');
  const guides = () => pg.evaluate(() => [...document.querySelectorAll('*')].filter((x) => ['::before', '::after'].some((q) => /PDF/.test(getComputedStyle(x, q).content))).map((x) => x.tagName));
  const fire = (type, name) => pg.evaluate(([type, name]) => { const d = new DataTransfer(); d.items.add(new File(['x'], name)); document.querySelector('.cell').dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: d })); }, [type, name]);
  assert.deepEqual(await guides(), []); await fire('dragover', 'a.pdf'); assert.deepEqual(await guides(), ['BODY']); await pg.screenshot({ path: OUT + '/drag.png' });
  const [bottom, cell] = await pg.evaluate(() => [parseFloat(getComputedStyle(document.body, '::after').height) + 16, document.querySelector('.cell').getBoundingClientRect().top]); assert.ok(bottom < cell);
  await pg.waitForTimeout(1000); assert.deepEqual(await guides(), []); // 놓지 않고 나가면 저절로 사라진다
  await fire('dragover', 'a.txt'); await fire('drop', 'a.txt'); assert.deepEqual(await guides(), []); await pg.waitForSelector('text=PDF 파일만');
  await fire('drop', 'a.pdf'); await pg.waitForSelector('text=PDF를 읽지 못했습니다'); // 깨진 PDF
  const tmp = await ctx.newPage(); await tmp.setContent(NOTICE); const b64 = (await tmp.pdf()).toString('base64'); await tmp.close();
  await pg.evaluate(async (b) => { const d = new DataTransfer(); d.items.add(new File([await (await fetch('data:application/pdf;base64,' + b)).blob()], '통지서.pdf')); document.querySelector('.cell').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: d })); }, b64);
  await pg.waitForSelector('text=의견제출통지서 등록'); await pg.click('dialog [data-close]');
});
await step('통지서 등록 단추: 열린 칸에 끌어다 놓기', async () => {
  const tmp = await ctx.newPage(); await tmp.setContent(NOTICE); const b64 = (await tmp.pdf()).toString('base64'); await tmp.close();
  const fire = (type, sel, names) => pg.evaluate(async ([type, sel, names, b]) => { const d = new DataTransfer(), pdf = await (await fetch('data:application/pdf;base64,' + b)).blob(); for (const n of names) d.items.add(new File([pdf], n)); document.querySelector(sel).dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: d })); }, [type, sel, names, b64]);
  await pg.click('[data-pdf]'); await pg.waitForSelector('.dropzone'); await fire('dragover', '.dropzone', ['a.pdf']); assert.notEqual(await pg.evaluate(() => getComputedStyle(document.querySelector('.dropzone')).boxShadow), 'none'); await pg.screenshot({ path: OUT + '/dropzone.png' });
  await fire('drop', '.dropzone', ['a.txt']); await pg.waitForSelector('text=PDF 파일만'); assert.equal(await pg.locator('.dropzone').count(), 1, 'PDF가 아니면 칸이 그대로 있다');
  await fire('drop', '.dropzone', ['하나.pdf', '둘.pdf']); for (const n of ['하나.pdf', '둘.pdf']) { await pg.waitForSelector(`dialog.edit .sub:has-text("${n}")`, { timeout: 15000 }); assert.equal(await pg.locator('.dropzone').count(), 0); await pg.click('dialog [data-close]'); await pg.waitForTimeout(200); }
  assert.equal(await pg.locator('dialog[open]').count(), 0);
});
await step('같은 통지서를 다시 넣으면 중복 등록을 막는다', async () => {
  const tmp = await ctx.newPage(); await tmp.setContent(NOTICE); const buffer = await tmp.pdf(); await tmp.close();
  const [fc] = await Promise.all([pg.waitForEvent('filechooser'), pg.click('[data-pdf]').then(() => pg.click('.dropzone'))]); await fc.setFiles({ name: '통지서.pdf', mimeType: 'application/pdf', buffer });
  await pg.waitForSelector('text=이미 열린 [기일]'); assert.equal(await pg.isDisabled('#nGo'), true); await pg.click('dialog [data-close]');
});
const picture = async (html) => { const a = await ctx.newPage(); await a.setViewportSize({ width: 794, height: 1100 }); await a.setContent(html); const png = await a.screenshot({ scale: 'device' }); await a.setContent(`<style>@page{margin:0}body{margin:0}</style><img style="width:794px" src="data:image/png;base64,${png.toString('base64')}">`); const b = await a.pdf({ width: '794px', height: '1100px' }); await a.close(); return b; };
const give = async (name, buffer, p = pg) => { const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('.dropzone')]); await fc.setFiles({ name, mimeType: 'application/pdf', buffer }); };
await step('글자 정보가 없는 통지서(그림)도 글자를 인식해 채운다', async () => {
  const b = await picture(NOTICE.replace('15px', '19px')); await pg.click('[data-pdf]'); await give('스캔.pdf', b); await pg.waitForSelector('text=글자를 인식했습니다', { timeout: 60000 });
  assert.equal(await pg.inputValue('[data-d=기일]'), plus(58)); assert.match(await pg.inputValue('#nMemo'), /^10-2026-0123456\n/); assert.ok((await pg.textContent('dialog .roll')).includes('SP26-901')); await pg.screenshot({ path: OUT + '/ocr.png' }); await pg.click('dialog [data-close]');
});
await step('우선심사결정서: 새 일정 없이 사건 메모에 경과', async () => {
  put({ id: 'ccccc3', summary: '[完][홍길동][우선심사]SP26-901_가온테크(김하늘 대표)_시험용 급수 장치', description: '<p>10-2026-0123456</p><p>26.9.1(화) 우선심사신청서 제출</p>', ...all(plus(-20)) }); await pg.click('#pill'); await pg.waitForTimeout(500); const n = G.ev.size;
  await pg.click('[data-pdf]'); await give('10-2026-0123456_가온테크_우선심사결정서.pdf', await picture('<h1>&nbsp;</h1>')); await pg.waitForSelector('text=우선심사결정서 기록', { timeout: 60000 }); assert.equal(await pg.locator('dialog .roll input:checked').count(), 1); await pg.screenshot({ path: OUT + '/record.png' });
  await pg.click('#cGo'); await pg.waitForTimeout(900); assert.equal(G.ev.size, n); assert.match(G.ev.get('ccccc3').description, /우선심사신청서 제출<\/p>[\s\S]*우선심사결정<\/p>$/);
});
await step('통지서 창을 앱 밖으로 꺼내기, 다시 넣기, 다음에도 밖에서 열기', async () => {
  const tmp = await ctx.newPage(); await tmp.setContent(NOTICE); const buffer = await tmp.pdf(); await tmp.close(); const pop = () => pg.waitForEvent('popup');
  await pg.click('[data-pdf]'); await give('하나.pdf', buffer); await pg.waitForSelector('#nBody'); await pg.fill('#nBody', '적던 내용'); let [w] = await Promise.all([pop(), pg.click('dialog .popbtn')]); await w.waitForSelector('#nBody'); assert.equal(await w.inputValue('#nBody'), '적던 내용'); assert.equal(await pg.locator('dialog').count(), 0);
  await w.waitForTimeout(400); await w.screenshot({ path: OUT + '/pop.png' }); assert.ok(await w.evaluate(() => { const d = document.querySelector('dialog').getBoundingClientRect(); return document.compatMode === 'CSS1Compat' && Math.abs(d.width - innerWidth) < 2 && Math.abs(d.height - innerHeight) < 2 && getComputedStyle(document.querySelector('.primary')).backgroundColor !== 'rgb(239, 239, 239)'; }), '꺼낸 창 모양'); await pg.click('[data-tab=dash]'); await pg.click('[data-tab=cal]'); // 앱은 뒤에서 그대로 쓴다
  await w.click('[data-g=최후]'); assert.ok((await w.textContent('[data-o=기일]')).includes('[최후]')); await Promise.all([w.waitForEvent('close'), w.click('.popbtn >> nth=-1')]); assert.equal(await pg.inputValue('#nBody'), '적던 내용'); assert.equal(await pg.evaluate(() => document.querySelector('dialog').matches(':modal')), true);
  [w] = await Promise.all([pop(), pg.click('dialog .popbtn')]); await w.waitForSelector('#nBody'); await w.click('dialog [data-close]'); await Promise.all([w.waitForEvent('close'), w.click('dialog [data-close]')]); await pg.waitForTimeout(200);
  [w] = await Promise.all([pop(), pg.click('[data-pdf]')]); await w.waitForSelector('.dropzone'); await give('둘.pdf', buffer, w); await w.waitForSelector('#nBody', { timeout: 15000 }); assert.equal(await pg.locator('dialog').count(), 0); await pg.click('[data-pdf]'); await pg.waitForTimeout(300); assert.equal(await w.locator('dialog').count(), 1);
  await w.check('[data-on=OA검토]'); const n = G.ev.size; await Promise.all([w.waitForEvent('close'), w.click('#nGo')]); await pg.waitForTimeout(1000); assert.equal(G.ev.size, n + 1); await pg.click('#toast button'); await pg.waitForTimeout(500);
  [w] = await Promise.all([pop(), pg.click('[data-pdf]')]); await w.waitForSelector('.dropzone'); await w.close(); await pg.waitForTimeout(300); assert.equal(await pg.locator('dialog').count(), 0); await pg.evaluate(async () => (await import('/js/ui.js')).savePref({ popOut: false }));
});
await step('주간업무보고서: 미리보기·고치기·줄 빼기·저장·맞추기', async () => {
  await pg.click('[data-tab=dash]'); await pg.click('[data-week]'); const f = pg.frameLocator('#wF'); await f.locator('.doc-title').waitFor(); await pg.waitForTimeout(300);
  const rows = await f.locator('tbody tr').count(); assert.ok(rows > 2); await f.locator('td[data-f=etc]').first().fill('고친 비고'); await f.locator('td.x button').last().click(); await pg.waitForTimeout(300); assert.equal(await f.locator('tbody tr').count(), rows - 1);
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-save]')]); assert.match(dl.suggestedFilename(), /^\d{6} 주간업무보고서\.html$/); const html = readFileSync(await dl.path(), 'utf8'); assert.ok(html.includes('고친 비고') && !html.includes('data-r=') && html.includes('이번주 계획/현황'));
  const prev = process.env.PREV ? readFileSync(process.env.PREV, 'utf8') : html.replace('</tbody></table></div>', '<tr><td class="cat" rowspan="1">초안작성예정</td><td></td><td>옛고객</td><td>캘린더에 없는 아이템</td><td></td><td></td><td></td><td></td></tr></tbody></table></div>');
  const [fc] = await Promise.all([pg.waitForEvent('filechooser'), pg.click('[data-prev]')]); await fc.setFiles({ name: 'p.html', mimeType: 'text/html', buffer: Buffer.from(prev) }); await f.locator('tr.old').first().waitFor(); await pg.waitForTimeout(300); console.log('  ', await pg.textContent('#wC li')); await pg.screenshot({ path: OUT + '/weekly.png' });
  await pg.click('.wide-dlg [data-close]'); await pg.click('[data-tab=cal]');
});
await step('일정마다 완료 단추: 달력 칸에서 바로, 개인 캘린더 포함, 동료 캘린더 제외', async () => {
  const D = T.slice(8) > '15' ? plus(-6) : plus(6);
  await pg.click('[data-tab=cal]'); await pg.click('.seg [data-view=month]'); put({ id: 'ddddd1', cal: 'me@x', summary: '치과 예약', ...all(D) }); put({ id: 'ddddd2', cal: 'peer@x', summary: '[김동료][초안]동료 일', ...all(D) }); put({ id: 'ddddd3', summary: '[홍길동][출원]다온_단추 시험', ...all(D) });
  put({ id: 'ddddd4', summary: '시간표 시험', start: { dateTime: T + 'T10:00:00+09:00' }, end: { dateTime: T + 'T10:30:00+09:00' } });
  await S(`(m)=>m.changeCalendars({ work: '${WORK}', show: ['me@x', 'peer@x', '${HOL}'] })`); await pg.waitForSelector('.chip:has-text("치과 예약")'); await pill('동기화됨');
  const chipOf = (t) => pg.locator('.month .chip', { hasText: t }).first(), line = (t) => pg.evaluate((t) => getComputedStyle([...document.querySelectorAll('.month .chipmain>span')].find((x) => x.textContent.includes(t))).textDecorationLine, t);
  assert.equal(await chipOf('동료 일').locator('.tick').count(), 0); assert.equal(await line('치과 예약'), 'none');
  const order = () => pg.evaluate((d) => [...document.querySelectorAll(`.cell[data-d="${d}"] .chip`)].map((x) => x.dataset.k), D), before = await order();
  for (const [t, id, was] of [['치과 예약', 'ddddd1', '치과 예약'], ['단추 시험', 'ddddd3', '[홍길동][출원]다온_단추 시험']]) {
    await chipOf(t).locator('.tick').click(); await pg.waitForTimeout(700); assert.equal(sum(id), '[完]' + was); assert.deepEqual(Object.keys(G.log.at(-1)[2]), ['summary']);
    assert.equal(await line(t), 'line-through'); assert.equal(await pg.locator('dialog[open]').count(), 0);
  }
  assert.deepEqual(await order(), before, '누른 일정이 제자리에 있다'); await pg.screenshot({ path: OUT + '/tick-month.png' });
  await chipOf('치과 예약').locator('.tick').click(); await pg.waitForTimeout(700); assert.equal(sum('ddddd1'), '치과 예약'); assert.equal(await line('치과 예약'), 'none');
  G.ev.get('ddddd1').summary = '[完]치과 예약'; G.ev.get('ddddd1').rev = ++G.rev; await pg.click('#pill'); await pg.waitForTimeout(700); assert.equal(await line('치과 예약'), 'line-through'); // 구글에서 붙인 [完]도 선으로
  G.down = true; await chipOf('단추 시험').locator('.tick').click(); await pg.waitForTimeout(500); assert.equal(await line('단추 시험'), 'none'); assert.equal(sum('ddddd3'), '[完][홍길동][출원]다온_단추 시험'); G.down = false; await S('(m)=>m.sync()'); await pg.waitForTimeout(700); assert.equal(sum('ddddd3'), '[홍길동][출원]다온_단추 시험');
  await chipOf('치과 예약').locator('.chipmain').click(); await pg.waitForSelector('dialog.detail [data-st=open]'); assert.equal(await pg.locator('dialog.detail [data-st]').count(), 2); await pg.click('dialog [data-close]');
  await pg.click('.seg [data-view=week]'); await pg.waitForSelector('.week .chip .tick'); await pg.screenshot({ path: OUT + '/tick-week.png' });
  await pg.click('.seg [data-view=day]'); await pg.click('[data-go="0"]'); await pg.click('.slot:has-text("시간표 시험") .tick'); await pg.waitForTimeout(700); assert.equal(sum('ddddd4'), '[完]시간표 시험'); assert.equal(await pg.locator('.slot:has-text("시간표 시험") .slotmain>span').evaluate((x) => getComputedStyle(x).textDecorationLine), 'line-through'); await pg.screenshot({ path: OUT + '/tick-day.png' });
  await pg.click('.seg [data-view=month]');
});
await step('주간: 위는 종일, 아래는 30분 시간표 · 끌어 옮기기 · 빈 칸에 추가 · 높이 조절', async () => {
  const ev = (id) => { const e = G.ev.get(id); return [e.start.dateTime?.slice(0, 16) || e.start.date, e.end.dateTime?.slice(0, 16) || e.end.date]; }, W = '#cal .wk ', ws = (t) => pg.locator(W + `.ws:has-text("${t}")`), other = new Date(T + 'T00:00Z').getUTCDay() === 6 ? plus(-1) : plus(1);
  G.ev.get('ddddd4').summary = '시간표 시험'; G.ev.get('ddddd4').rev = ++G.rev;
  put({ id: 'wwww1', summary: '밤샘 작업', start: { dateTime: T + 'T22:30:00+09:00' }, end: { dateTime: plus(1) + 'T00:00:00+09:00' } });
  put({ id: 'wwww2', summary: '나란히 회의', start: { dateTime: T + 'T10:00:00+09:00' }, end: { dateTime: T + 'T11:00:00+09:00' } });
  put({ id: 'wwww3', summary: '[홍길동][출원]다온_주간 업무', ...all(T) });
  await pg.click('#pill'); await pg.waitForTimeout(700); await pg.click('#cal [data-go="0"]'); await pg.click('#cal .seg [data-view=week]'); await ws('나란히 회의').waitFor();
  assert.equal(await pg.locator(W + '.wktop .chip:has-text("시간표 시험")').count(), 0); assert.ok(await pg.locator(W + '.wktop .chip:has-text("주간 업무")').count()); assert.equal(await pg.locator(W + `.tcol[data-d="${T}"] .hs`).count(), 48);
  const [a, b] = [await ws('시간표 시험').boundingBox(), await ws('나란히 회의').boundingBox()]; assert.ok(Math.abs(a.y - b.y) < 1 && (a.x + a.width <= b.x + 1 || b.x + b.width <= a.x + 1), '겹치면 나란히');
  const drop = async (from, sel, y = 6) => { await from.dragTo(pg.locator(W + sel), { sourcePosition: { x: 40, y: 6 }, targetPosition: { x: 30, y } }); await pg.waitForTimeout(700); };
  await drop(ws('나란히 회의'), `.tcol[data-d="${other}"] .hs[data-hour="11:30"]`); assert.deepEqual(ev('wwww2'), [other + 'T11:30', other + 'T12:30']);
  await pg.click('#toast button'); await pg.waitForTimeout(700); assert.deepEqual(ev('wwww2'), [T + 'T10:00', T + 'T11:00'], '실행취소');
  await drop(ws('밤샘 작업'), `.tcol[data-d="${other}"] .hs[data-hour="23:30"]`); assert.deepEqual(ev('wwww1'), [other + 'T23:30', (other > T ? plus(2) : T) + 'T01:00'], '자정을 넘겨도 길이 그대로');
  await pg.locator(W + '.wkgrid').evaluate((g) => { g.scrollTop = 450; }); await drop(ws('나란히 회의'), `.wktop .cell[data-d="${other}"] .num`); assert.equal(ev('wwww2')[0], other); assert.ok(!G.ev.get('wwww2').start.dateTime, '위로 올리면 종일');
  await drop(pg.locator(W + '.wktop .chip:has-text("나란히 회의")'), `.tcol[data-d="${T}"] .hs[data-hour="09:30"]`, 3); assert.deepEqual(ev('wwww2'), [T + 'T09:30', T + 'T10:30'], '아래로 내리면 1시간');
  const k = G.ev.get('wwww3').start.date; await drop(pg.locator(W + '.wktop .chip:has-text("주간 업무")').first(), `.tcol[data-d="${other}"] .hs[data-hour="09:30"]`); assert.equal(G.ev.get('wwww3').start.date, other, '업무 일정은 날짜만'); await pg.click('#toast button'); await pg.waitForTimeout(700); assert.equal(G.ev.get('wwww3').start.date, k);
  await pg.click(W + `.tcol[data-d="${other}"] .hs[data-hour="08:30"]`); await pg.waitForSelector('dialog[open] #eT0'); assert.equal(await pg.inputValue('#eT0'), '08:30'); assert.equal(await pg.inputValue('#eS'), other); await pg.click('dialog[open] [data-close]'); await pg.waitForTimeout(200); if (await pg.locator('dialog[open]').count()) await pg.keyboard.press('Escape');
  const sp = await pg.locator(W + '.wksplit').boundingBox(), h = async () => (await pg.locator(W + '.wktop').boundingBox()).height; await pg.mouse.move(sp.x + 200, sp.y + 4); await pg.mouse.down(); await pg.mouse.move(sp.x + 200, sp.y + 74, { steps: 4 }); await pg.mouse.up(); const h1 = await h(); assert.ok(Math.abs(h1 - (sp.y + 74 - (await pg.locator('#cal .wk').boundingBox()).y)) < 9, 'h ' + h1);
  await pg.reload(); await ws('시간표 시험').waitFor(); assert.ok(Math.abs(await h() - h1) < 2, '높이를 기억한다'); await pg.screenshot({ path: OUT + '/week-grid.png' }); await pg.dblclick(W + '.wksplit'); assert.equal(await pg.locator('#cal .wk.set').count(), 0);
  await pg.click('#cal .seg [data-view=month]'); for (const id of ['wwww1', 'wwww2', 'wwww3']) { G.ev.get(id).status = 'cancelled'; G.ev.get(id).rev = ++G.rev; } await pg.click('#pill'); await pg.waitForTimeout(700);
});
await step('업무 지시서 PDF: 미리보기·저장·문구 복사·메모 기록', async () => {
  const day = plus(-7), D8 = T.slice(8) > '15' ? plus(-5) : plus(5);
  put({ id: 'eeee1', summary: '[홍길동][출원]SP26-910_가온테크(김하늘 대표)_시험용 정수 장치(~' + D8.slice(2, 4) + '.' + +D8.slice(5, 7) + '.' + +D8.slice(8) + ')', description: `<p>대표 지인 소개</p><p>발명자 : 윤마루</p><p>&nbsp;</p><p>26.9.1(화) 메일접수</p><p>RE: 정수 장치 문의</p><p>안녕하세요. 첨부 확인 부탁드립니다.</p><p>&nbsp;</p><p>26.10.2(금) 초안송부</p>`, ...all(D8) });
  put({ id: 'eeee2', summary: '[完][홍길동][초안]SP26-910_가온테크(김하늘 대표)_시험용 정수 장치', description: '<p>26.8.20(목) 내방 상담</p><p>26.9.1(화) 메일접수</p>', ...all(plus(-60)) });
  await pg.click('[data-tab=cal]'); await pg.click('.seg [data-view=month]'); await pg.click('#pill'); await pg.click('.chip:has-text("시험용 정수") .chipmain'); await pg.click('[data-order]');
  await pg.waitForSelector('.ordview canvas', { timeout: 20000 }); assert.equal(await pg.locator('.ordhist [data-n]').count(), 3);
  await pg.fill('[data-p=to]', '김관리'); await pg.click('[data-q="0"]'); assert.match(await pg.inputValue('[data-p=text]'), /출원 진행해 주세요/); await pg.fill('[data-p=by]', D8); await pg.click('.ordhist [data-n="0"]'); await pg.waitForTimeout(1500); await pg.screenshot({ path: OUT + '/order.png' });
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-make]')]); assert.match(dl.suggestedFilename(), /^\d{6}_업무지시_SP26-910_가온테크_시험용 정수 장치\.pdf$/); await dl.saveAs(OUT + '/order.pdf');
  const { execFileSync } = await import('node:child_process'); const txt = execFileSync('pdftotext', ['-layout', OUT + '/order.pdf', '-']).toString();
  for (const w of ['업무 지시서', '수신 김관리', '발신 홍길동', 'SP26-910', '가온테크(김하늘 대표)', '윤마루', '출원 진행해 주세요', '처리 기한', '메일접수', '첨부 확인 부탁드립니다', '초안송부']) assert.ok(txt.includes(w), w); for (const w of ['내방 상담', '대표 지인 소개']) assert.ok(!txt.includes(w), w);
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']); await pg.click('[data-msg]'); await pg.waitForTimeout(150); assert.match(await pg.evaluate(() => navigator.clipboard.readText()), /^@김관리 SP26-910 가온테크\(김하늘 대표\) 시험용 정수 장치\n초안이 컨펌/);
  await pg.click('dialog [data-log]'); await pg.waitForTimeout(800); assert.match(G.ev.get('eeee1').description, /초안송부<\/p>.*업무지시\(잔디\)<\/p><p[^>]*>@김관리 초안이 컨펌/s); assert.equal(sum('eeee2'), '[完][홍길동][초안]SP26-910_가온테크(김하늘 대표)_시험용 정수 장치');
  await pg.click('dialog [data-close]');
});
await step('태그 추가·수정: 새 일정에 쓰이고, 이름을 바꿔도 예전 일정을 알아본다', async () => {
  const D9 = T.slice(8) > '15' ? plus(-4) : plus(4); put({ id: 'fffa1', summary: '[홍길동][OA검토][침해]다온_예전 이름 일정', ...all(D9) });
  await pg.click('#pill'); await pg.waitForSelector('.chip:has-text("예전 이름 일정")'); await pg.keyboard.press('n'); await pg.click('#eMan'); await pg.waitForSelector('.tagman');
  await pg.fill('[data-new="0"]', '[나쁨]'); await pg.click('[data-add="0"]'); await pg.waitForSelector('text=쓸 수 없습니다'); await pg.fill('[data-new="0"]', '연차료'); await pg.press('[data-new="0"]', 'Enter');
  const nth = await pg.locator('.tagman ul').first().locator('li').count() - 1; await pg.selectOption(`[data-as="${nth}"]`, '등록'); await pg.click('[data-col="연차료"]'); await pg.click('[data-pick="5"]');
  const rowOf = (v) => pg.evaluate((v) => [...document.querySelectorAll('.tagman [data-name]')].find((x) => x.value === v)?.dataset.name, v);
  await pg.fill(`[data-name="${await rowOf('OA검토')}"]`, '중간사건검토'); await pg.click(`[data-off="${await rowOf('기술수요조사서')}"]`); await pg.click('[data-found="침해"]'); await pg.fill('[data-new="5"]', '긴급'); await pg.click('[data-add="5"]'); await pg.screenshot({ path: OUT + '/tags.png' });
  await pg.click('[data-save]'); await pg.waitForSelector('.tagman', { state: 'detached' });
  assert.equal(await pg.locator('#eType [data-t="기술수요조사서"]').count(), 0); await pg.click('#eType >> text=연차료'); await pg.click('#eTags >> text=긴급'); await pg.fill('#eBody', '다온_새 태그 일정'); await pg.fill('#eS', D9); assert.equal(await pg.textContent('#eOut'), '[홍길동][연차료][긴급]다온_새 태그 일정'); await pg.screenshot({ path: OUT + '/tags-edit.png' }); await pg.click('dialog form .primary'); await pill('동기화됨'); await pg.waitForTimeout(700);
  assert.ok([...G.ev.values()].some((e) => e.summary === '[홍길동][연차료][긴급]다온_새 태그 일정'));
  assert.equal(await pg.textContent('.chip:has-text("새 태그 일정") .tag'), '연차료'); assert.equal(await pg.textContent('.chip:has-text("예전 이름 일정") .tag'), '중간사건검토'); assert.equal(sum('fffa1'), '[홍길동][OA검토][침해]다온_예전 이름 일정');
  await pg.reload(); await pg.waitForSelector('.chip'); assert.equal(await pg.textContent('.chip:has-text("예전 이름 일정") .tag'), '중간사건검토');
  await pg.keyboard.press('n'); await pg.click('#eMan'); await pg.click('[data-reset]'); await pg.click('[data-reset]'); await pg.waitForSelector('.tagman', { state: 'detached' }); await pg.click('dialog [data-close]'); assert.equal(await pg.textContent('.chip:has-text("예전 이름 일정") .tag'), 'OA검토');
});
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
await shot('m-month', 390, 844, false, null, true); await shot('m-dash', 390, 1900, false, (p) => p.click('[data-tab=dash]'), true); await shot('m-edit', 390, 844, true, (p) => p.click('.fab'), true); await shot('m-week', 390, 844, false, (p) => p.click('.seg [data-view=week]'), true); await shot('m-weekly', 390, 844, false, async (p) => { await p.click('[data-tab=dash]'); await p.click('[data-week]'); await p.waitForTimeout(600); }, true); await shot('m-detail', 390, 844, false, (p) => p.click('.side .cardmain'), true);
await step('검색 기간: 예전 일정을 구글에서 불러와 찾는다', async () => {
  const Y = +T.slice(0, 4), old = (n, md = '03-05') => `${Y - n}-${md}`;
  put({ id: 'e2', summary: `[完][홍길동][출원]SP24-777_라온_접이식 급수관 구조`, ...all(old(2)) }); put({ id: 'e3', summary: '[홍길동][초안]누리바이오_예전 센서', description: '<p>접이식 급수관 참고</p>', ...all(old(3)) }); put({ id: 'e7', summary: '[完][홍길동][검토]접이식 급수관 최초 상담', ...all(old(7)) }); put({ id: 'e4', cal: 'me@x', summary: '접이식 개인 메모', ...all(old(4)) });
  for (let i = 0; i < 1500; i++) put({ id: 'f' + i.toString(32), summary: `[完][홍길동][초안]라온_묶음 ${i}`, description: '<p>본문</p>'.repeat(20), ...all(old(5 + (i % 3), '06-01')) });
  const rows = () => pg.locator('#qr .card').count(), od0 = await pg.locator('[data-roll]').allTextContents(), size0 = await S('(m)=>m.S.view.size');
  const stat = () => pg.evaluate(async () => JSON.stringify([(await import('/js/dashboard.js')).work().length, (await import('/js/calendar.js')).overdue().length])), s0 = await stat();
  await pg.keyboard.press('/'); G.lists = []; await pg.fill('#q', '급수관 접이'); await pg.waitForSelector('#qr .empty'); assert.equal(await rows(), 0); assert.equal(G.lists.length, 0, '기본 기간은 구글에 묻지 않는다');
  await pg.click('[data-span="3"]'); await pg.waitForSelector('#qr .card'); assert.equal(await rows(), 2); assert.match(await pg.textContent('#qr'), new RegExp(`${String(Y - 2).slice(2)}\\.3\\.5`));
  assert.ok(G.lists.every(([c, a, b]) => c !== HOL && a.startsWith(`${Y - 3}`) && b.startsWith(`${Y - 1}-01-01`)), JSON.stringify(G.lists));
  await pg.click('[data-span="all"]'); await pg.waitForFunction(() => !document.querySelector('#qr .note') && document.querySelectorAll('#qr .card').length === 3); await pg.screenshot({ path: OUT + '/search-all.png' });
  await pg.fill('#q', '묶음'); await pg.waitForSelector('#qr [data-more]'); assert.match(await pg.textContent('#qr .sub'), /1,500건 중 100건/); await pg.click('#qr [data-more]'); assert.equal(await rows(), 200);
  const asked = G.lists.length; await pg.click('[data-span="5"]'); await pg.waitForTimeout(200); assert.equal(G.lists.length, asked, '한 번 받은 기간은 다시 묻지 않는다');
  await pg.click('[data-span="pick"]'); await pg.fill('#qa', old(3, '01-01')); await pg.fill('#qb', old(3, '12-31')); await pg.fill('#q', '급수관'); await pg.waitForTimeout(300); assert.equal(await rows(), 1); await pg.screenshot({ path: OUT + '/search-pick.png' });
  await pg.click('#qr .tick'); await pg.waitForTimeout(700); assert.equal(sum('e3'), '[完][홍길동][초안]누리바이오_예전 센서'); await pg.click('#qr .tick'); await pg.waitForTimeout(700); assert.equal(sum('e3'), '[홍길동][초안]누리바이오_예전 센서');
  await pg.click('#qr .cardmain'); await pg.waitForSelector('dialog.detail .when'); assert.match(await pg.textContent('dialog.detail .when'), new RegExp(`^${Y - 3}년`)); await pg.click('dialog [data-close]');
  assert.equal(await stat(), s0, '밀린 일과 대시보드 숫자는 그대로'); assert.ok(await S('(m)=>m.S.view.size') > size0 + 1500);
  await pg.evaluate(() => (0, 0)); await pg.reload(); await pg.waitForSelector('.chip'); assert.ok(await S('(m)=>m.S.view.size') < size0 + 5, '예전 일정은 기기에 쌓지 않는다'); assert.equal(await stat(), s0);
  // 달력에서 예전 달을 열어도 나온다
  await pg.fill('#cal .bar input[type=date]', old(2)); await pg.waitForSelector('.chip:has-text("접이식 급수관")'); await pg.click('[data-go="0"]');
  // 로그인이 끊겼을 때: 있는 것만 보여 주고 다시 연결하면 이어서 찾는다
  await pg.evaluate(() => localStorage.removeItem('wc:tok')); await pg.reload(); await pg.waitForSelector('.chip'); await pg.keyboard.press('/'); await pg.click('[data-span="all"]'); await pg.fill('#q', '급수관 최초'); await pg.waitForSelector('#qr [data-far]'); assert.equal(await rows(), 0); await pg.click('#qr [data-far]'); await pg.waitForSelector('#qr .card'); assert.equal(await rows(), 1);
  await pg.click('[data-span="last"]'); await pg.click('dialog [data-close]');
});
await step('휴대폰 폭에서 도구 줄이 잘리지 않는다', async () => {
  for (const w of [320, 344, 360, 384, 412, 480, 700]) {
    const c = await b.newContext({ viewport: { width: w, height: 800 }, isMobile: true, hasTouch: true, timezoneId: 'Asia/Seoul', locale: 'ko-KR' }), p = await c.newPage(); await p.goto(URL0 + '?demo=1'); await p.waitForSelector('.chip');
    for (const v of ['month', 'week', 'day', 'list', 'naver', 'dash']) {
      await p.click(/dash|naver/.test(v) ? `[data-tab=${v}]` : `.seg [data-view=${v}]`); await p.waitForTimeout(60);
      const bad = await p.evaluate(() => { const bar = [...document.querySelectorAll('.bar')].find((x) => x.offsetParent), out = []; for (const x of bar.querySelectorAll('button')) { const r = x.getBoundingClientRect(), s = x.closest('.seg')?.getBoundingClientRect(); if (r.width && (r.left < 0 || r.right > innerWidth || r.width < 28 || x.scrollWidth > x.clientWidth + 1 || (s && (r.right > s.right + 1 || r.left < s.left - 1)))) out.push(x.textContent.trim()); } return out; });
      assert.deepEqual(bad, [], `${w}px ${v}`); if (v === 'month') assert.ok(await p.isVisible('[data-roll]'));
    }
    if (w === 360) { await p.click('[data-tab=cal]'); await p.click('.seg [data-view=month]'); await p.waitForTimeout(100); await p.screenshot({ path: OUT + '/m360-month.png' }); await p.click('.seg [data-view=week]'); await p.waitForTimeout(100); await p.screenshot({ path: OUT + '/m360-week.png' }); }
    await c.close();
  }
});
await step('휴대폰: 오늘 단추가 오늘 칸까지 데려간다', async () => {
  for (const [w, h] of [[360, 740], [412, 860], [740, 340]]) {
    const c = await b.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, timezoneId: 'Asia/Seoul', locale: 'ko-KR' }), p = await c.newPage(); await p.goto(URL0 + '?demo=1'); await p.waitForSelector('.chip');
    const seen = () => p.evaluate(() => { const b = document.querySelector('#cal .body').getBoundingClientRect(), r = document.querySelector('.cell.today')?.getBoundingClientRect(); return !!r && r.top >= b.top - 1 && r.top + Math.min(r.height, 50) <= b.bottom + 1; });
    const scroll = (y) => p.evaluate((y) => { document.querySelector('#cal .body').scrollTop = y; }, y), tall = () => p.evaluate(() => document.querySelector('.month .cell').offsetHeight);
    assert.ok(await seen(), `${w} 처음`); const t0 = await tall();
    for (const v of ['month', 'week']) {
      await p.click(`.seg [data-view=${v}]`); await p.waitForTimeout(60); assert.ok(await seen(), `${w} ${v} 바꾼 직후`);
      for (const y of [0, 9999]) { await scroll(y); await p.click('[data-go="0"]'); await p.waitForTimeout(60); assert.ok(await seen(), `${w} ${v} ${y}에서 오늘`); }
      for (const n of ['-1', '1', '1']) { await p.click(`[data-go="${n}"]`); await scroll(9999); }
      await p.click('[data-go="0"]'); await p.waitForTimeout(60); assert.ok(await seen(), `${w} ${v} 다른 달·주에서 오늘`);
    }
    await p.click('.seg [data-view=month]'); await p.waitForTimeout(60); assert.equal(await tall(), t0, '주간에 다녀와도 월간 칸 높이가 같다');
    await scroll(120); const y = await p.evaluate(() => document.querySelector('#cal .body').scrollTop); await p.evaluate(async () => (await import('/js/calendar.js')).render()); assert.equal(await p.evaluate(() => document.querySelector('#cal .body').scrollTop), y, '동기화로 다시 그려도 보던 자리 유지');
    await p.click('[data-go="0"]'); await p.waitForTimeout(60); await p.screenshot({ path: `${OUT}/today-${w}.png` }); await c.close();
  }
});
// ---------- 네이버 탭: 진짜 중계 서버 코드 + 가짜 네이버 ----------
const NV = server(T), KEY = {}, realFetch = globalThis.fetch;
globalThis.fetch = async (u, o) => { if (!String(u).startsWith('https://caldav.calendar.naver.com')) return realFetch(u, o); const r = NV.handle(o.method, new URL(u).pathname, Object.fromEntries(Object.entries(o.headers).map(([k, v]) => [k.toLowerCase(), v])), o.body); return new Response(r.status === 204 ? null : r.body, { status: r.status, headers: r.headers }); };
await ctx.route('https://relay.test/**', async (r) => { const q = r.request(); if (NV.cut) { NV.cut = false; await relay.fetch(new Request(q.url(), { method: 'POST', headers: q.headers(), body: q.postData() }), KEY.env); return r.abort(); } const x = await relay.fetch(new Request(q.url(), { method: q.method(), headers: { ...q.headers(), origin: URL0.slice(0, -1) }, body: q.postData() || undefined }), KEY.env); await r.fulfill({ status: x.status, headers: Object.fromEntries(x.headers), body: await x.text() }); });
await ctx.route('https://notrelay.test/**', (r) => r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, body: '<html>' }));
const nvGet = (c, u) => NV.ev.get(`${NV.H}${c}/${u}.ics`)?.ics, nvText = () => pg.textContent('#naver .side'), said = (t) => pg.waitForFunction((x) => document.querySelector('#toast').textContent.includes(x) || [...document.querySelectorAll('output')].some((o) => o.textContent.includes(x)), t, { timeout: 8000 });
const nvOpen = async (t) => { await pg.click(`#naver .side .cardmain:has-text("${t}")`); await pg.waitForSelector('dialog.detail[open]'); };
await step('네이버: 연결 안내와 잘못된 값의 까닭', async () => {
  KEY.env = { NAVER_ID: USER, NAVER_PW: 'wrong', APP_KEY: 'x'.repeat(9), EXTRA_ORIGIN: URL0.slice(0, -1) };
  await pg.click('[data-tab=naver]'); await pg.waitForSelector('.nset'); const go = async (u, why) => { await pg.fill('[data-f=url] input', u); await pg.click('[data-f=url] button'); await said(why); };
  assert.match(await pg.getAttribute('.nset .btn.primary', 'href'), /deploy\.workers\.cloudflare\.com.*\/relay$/);
  await go('notrelay.test', '중계 서버가 아닙니다'); await go('https://relay.test', '너무 짧습니다'); KEY.env.APP_KEY = ''; await go('https://relay.test', 'APP_KEY 값을 받지 못했습니다'); KEY.env.APP_KEY = 'x'.repeat(30); await go('https://relay.test', 'APP_KEY와 다릅니다'); KEY.env.APP_KEY = await pg.evaluate(() => JSON.parse(localStorage.getItem('wc:naver')).key); assert.ok(KEY.env.APP_KEY.length >= 30);
  await go('https://relay.test', '애플리케이션 비밀번호'); KEY.env.NAVER_PW = PW; await go('https://relay.test/', '연결했습니다');
});
await step('네이버: 반복·음력·여러 날·보기 전용까지 달력에', async () => { await pg.waitForSelector('#naver .chip'); const t = await nvText(); assert.ok(t.includes('치과 정기 검진') && t.includes('수영 강습')); const v = await pg.evaluate(async (d) => { const m = await import('/js/naver.js'); return d.map((x) => (m.byDay().day.get(x) || []).map((e) => e.title)); }, [plus(1), plus(4), plus(7), plus(8), plus(2)]); assert.deepEqual(v, [['음력 생신'], ['가족 여행'], [], ['수영 강습(보강)'], ['구독 행사']]); assert.ok(!(await pg.textContent('#naver')).includes('할 일')); await nvOpen('수영 강습'); assert.ok((await pg.textContent('dialog footer')).includes('반복 일정')); await pg.click('dialog [data-close]'); await pg.screenshot({ path: OUT + '/naver.png' }); });
await step('네이버: 새 일정, 응답이 끊겨도 한 건만', async () => { await pg.fill('#quickIn', '모레 저녁 7시 가족 모임'); await pg.press('#quickIn', 'Enter'); await pg.waitForSelector('dialog.edit[open]'); assert.equal(await pg.inputValue('[name=t0]'), '19:00'); await pg.fill('[name=title]', '가족 모임'); await pg.fill('[name=loc]', '시험, 식당'); NV.cut = true; const c0 = NV.ev.size; await pg.click('dialog button.primary'); await said('연결하지 못했습니다'); await pg.click('dialog button.primary'); await said('등록했습니다'); assert.equal(NV.ev.size, c0 + 1); const i = [...NV.ev.values()].at(-1).ics; assert.ok(i.includes(`DTSTART;TZID=Asia/Seoul:${plus(2).replace(/-/g, '')}T190000`) && i.includes('LOCATION:시험\\, 식당')); assert.ok((await nvText()).includes('가족 모임')); });
await step('네이버: 완료 단추 → [完], 실행취소, 그사이 바뀐 일정, 실패하면 되돌리기', async () => {
  await pg.click('#naver [data-go="0"]'); await pg.click(`#naver .cell[data-d="${T}"] .num`); const B = (t) => `#naver .side .card:has-text("${t}") .tick`, on = (v) => pg.waitForFunction((x) => [...document.querySelectorAll('#naver .side .card')].find((c) => c.textContent.includes('치과')).classList.contains('done') === x, v), sum = () => nvGet(101, 'dent').match(/SUMMARY:.*/)[0];
  await pg.click(`#naver .cell[data-d="${T}"] .chip:has-text("치과") .tick`); await on(true); await said('완료로 저장'); assert.equal(sum(), 'SUMMARY:[完]치과 정기 검진'); assert.ok(nvGet(101, 'dent').includes('TRIGGER:-PT30M') && nvGet(101, 'dent').includes('T183000')); assert.ok(!(await nvText()).includes('[完]')); await pg.screenshot({ path: OUT + '/naver-done.png' });
  await pg.click('#toast button'); await on(false); await said('취소했습니다'); assert.equal(sum(), 'SUMMARY:치과 정기 검진');
  await pg.evaluate((s) => { const b = document.querySelector(s); b.click(); }, `#naver .side .tick[data-tick*="dent"]`); await pg.evaluate((s) => document.querySelector(s).click(), `#naver .side .tick[data-tick*="dent"]`); await pg.evaluate((s) => document.querySelector(s).click(), `#naver .side .tick[data-tick*="dent"]`); await said('완료로 저장'); await pg.waitForTimeout(300); assert.equal(sum(), 'SUMMARY:[完]치과 정기 검진', '빨리 세 번 눌러도 마지막 상태');
  NV.put(101, 'dent', nvGet(101, 'dent').replace(/SUMMARY:.*/, 'SUMMARY:[完]치과(오후로)')); await pg.click(B('치과')); await said('취소했습니다'); assert.equal(sum(), 'SUMMARY:치과(오후로)');
  NV.down = true; await pg.click(B('치과')); await said('저장하지 못했습니다'); await on(false); NV.down = false; NV.put(101, 'dent', nvGet(101, 'dent').replace('치과(오후로)', '치과 정기 검진')); await pg.click('#naver [data-sync]'); await said('새로 받았습니다');
  await nvOpen('치과 정기 검진'); await pg.click('[data-done]'); await said('완료로 저장'); await nvOpen('치과 정기 검진'); assert.ok((await pg.textContent('[data-done]')).includes('완료 취소')); await pg.click('[data-done]'); await said('취소했습니다'); assert.equal(sum(), 'SUMMARY:치과 정기 검진');
});
await step('네이버: 반복 일정은 그 회차만 완료, 못 받는 서버면 원래대로', async () => {
  const B = `#naver .side .card:has-text("수영 강습") .tick`, o = nvGet(102, 'swim'), titles = () => pg.evaluate(async (d) => { const m = await import('/js/naver.js'); return d.map((x) => (m.byDay().day.get(x) || []).filter((e) => e.title.includes('수영')).map((e) => e.title).join()); }, [plus(-14), T, plus(8), plus(14)]), base = ['수영 강습', '수영 강습', '수영 강습(보강)', '수영 강습'];
  await pg.click(B); await said('이 회차만 완료로 저장'); const i = nvGet(102, 'swim'); assert.ok(i.includes(`RECURRENCE-ID;TZID=Asia/Seoul:${T.replace(/-/g, '')}T070000`) && i.includes('RRULE:FREQ=WEEKLY')); assert.deepEqual(await titles(), ['수영 강습', '[完]수영 강습', '수영 강습(보강)', '수영 강습']);
  await pg.click(`#naver .side .cardmain:has-text("수영 강습")`); await pg.waitForSelector('dialog.detail[open]'); assert.ok((await pg.textContent('dialog footer')).includes('이 회차 완료 취소')); await pg.click('[data-done]'); await said('이 회차만 완료를 취소'); assert.deepEqual(await titles(), base); assert.ok(!nvGet(102, 'swim').includes(`RECURRENCE-ID;TZID=Asia/Seoul:${T.replace(/-/g, '')}`));
  for (const m of ['one', 'flat']) { NV.mode = m; await pg.click(B); await said('받아 주지 않아 원래대로'); NV.mode = ''; assert.deepEqual(await titles(), base, m); assert.ok(nvGet(102, 'swim').includes('RRULE:FREQ=WEEKLY')); await pg.evaluate(() => { document.querySelector('#toast').textContent = ''; }); NV.put(102, 'swim', o); await pg.click('#naver [data-sync]'); await said('새로 받았습니다'); }
  NV.mode = 'stuck'; await pg.click(B); await said('되돌리지도 못했습니다'); NV.mode = ''; NV.put(102, 'swim', o); await pg.click('#naver [data-sync]'); await said('새로 받았습니다'); assert.deepEqual(await titles(), base);
});
await step('네이버: 고친 항목만 보내고 알림은 그대로', async () => { await pg.click('#naver [data-go="0"]'); await pg.click(`#naver .cell[data-d="${T}"] .num`); await nvOpen('치과 정기 검진'); await pg.click('[data-edit]'); await pg.fill('[name=title]', '치과 변경'); await pg.click('dialog button.primary'); await said('고쳤습니다'); const i = nvGet(101, 'dent'); assert.ok(i.includes('SUMMARY:치과 변경') && i.includes('TRIGGER:-PT30M') && i.includes('X-NAVER-STICKER-ID:001') && i.includes('T183000')); });
await step('네이버: 그사이 바뀐 일정은 덮어쓰지 않는다', async () => { await nvOpen('치과 변경'); await pg.click('[data-edit]'); await pg.fill('[name=title]', '내가 바꿈'); NV.put(101, 'dent', nvGet(101, 'dent').replace('치과 변경', '네이버에서 바꿈')); await pg.click('dialog button.primary'); await said('먼저 바뀐 일정'); assert.ok(nvGet(101, 'dent').includes('네이버에서 바꿈')); assert.ok((await nvText()).includes('네이버에서 바꿈')); });
await step('네이버: 두 번 눌러 삭제, 다시 열어도 저장본, 예전 일정 찾기', async () => {
  await nvOpen('네이버에서 바꿈'); await pg.click('[data-del]'); await pg.waitForTimeout(100); assert.ok(nvGet(101, 'dent')); await pg.click('[data-del]'); await said('삭제했습니다'); assert.ok(!nvGet(101, 'dent')); assert.equal(NV.log.filter((l) => l[0] === 'DELETE').length, 1);
  NV.put(101, 'old', NV.wrap(['UID:old', 'SUMMARY:아주 오래된 모임', 'DTSTART;VALUE=DATE:20120505', 'DTEND;VALUE=DATE:20120506'])); await pg.click('[data-act=search]'); await pg.fill('#nq', '오래된'); assert.ok((await pg.textContent('#nres')).includes('0건')); await pg.click('[data-allyears]'); await pg.waitForFunction(() => document.querySelector('#nres').textContent.includes('12.5.5')); await pg.click('dialog [data-close]');
  NV.down = true; await pg.reload(); await pg.waitForSelector('#naver .chip'); assert.ok((await pg.textContent('#naver')).includes('가족 모임')); await pg.click('#naver [data-sync]'); await pg.waitForSelector('.nerr:not([hidden])'); NV.down = false; await pg.click('#naver [data-sync]'); await pg.waitForSelector('.nerr', { state: 'hidden' });
});
await step('네이버: 주간 시간표에서 시간 옮기기', async () => {
  NV.put(101, 'wk', NV.wrap(['UID:wk', 'SUMMARY:점심 약속', `DTSTART;TZID=Asia/Seoul:${T.replace(/-/g, '')}T120000`, `DTEND;TZID=Asia/Seoul:${T.replace(/-/g, '')}T130000`])); await pg.click('#naver [data-sync]'); await pg.click('#naver [data-go="0"]'); await pg.click('#naver .seg [data-view=week]'); const c = pg.locator(`#naver .wk .tcol[data-d="${T}"] .ws:has-text("점심 약속")`); await c.waitFor();
  const t = await c.getAttribute('title'), m0 = +(await c.getAttribute('data-a')), hm = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); console.log('  ', t);
  await c.dragTo(pg.locator(`#naver .wk .tcol[data-d="${T}"] .hs[data-hour="${hm(m0 - 60)}"]`), { sourcePosition: { x: 40, y: 6 }, targetPosition: { x: 40, y: 6 } }); await said('로 옮겼습니다'); assert.ok([...NV.ev.values()].some((e) => e.ics.includes('T' + hm(m0 - 60).replace(':', '') + '00')));
  await pg.click('#toast button'); await pg.waitForFunction(([d, t]) => [...document.querySelectorAll(`#naver .tcol[data-d="${d}"] .ws`)].some((x) => x.title === t), [T, t]); await pg.screenshot({ path: OUT + '/naver-week.png' }); await pg.click('#naver .seg [data-view=month]');
});
await step('네이버: 연결 코드로 다른 기기 연결, 끊기', async () => { const code = await pg.evaluate(async () => (await import('/js/naver.js')).linkCode()); await pg.click('#naver [data-cals]'); await pg.click('[data-cut]'); await pg.click('[data-cut]'); await pg.waitForSelector('.nset'); assert.equal(await pg.evaluate(() => localStorage.getItem('wc:naver')), null); await pg.fill('[data-f=code] input', 'naver.xx'); await pg.click('[data-f=code] button'); await said('연결 코드가 아닙니다'); await pg.fill('[data-f=code] input', code); await pg.click('[data-f=code] button'); await pg.waitForSelector('#naver .chip'); assert.equal(G.log.filter((l) => JSON.stringify(l).includes('가족 모임')).length, 0, '구글에는 쓰지 않는다'); await pg.click('[data-tab=cal]'); });
await step('서비스 워커와 오프라인 열기', async () => { await pg.evaluate(() => navigator.serviceWorker.ready); await pg.waitForTimeout(500); await pg.reload(); srv.closeAllConnections(); await new Promise((ok) => srv.close(ok)); await pg.reload(); await pg.waitForSelector('.chip,.kpi', { timeout: 8000 }); });
console.log(errs.length ? '오류:\n' + errs.join('\n') : '화면 오류 없음'); if (errs.length) process.exitCode = 1;
console.log(`e2e: ${n}개 통과`); await b.close(); process.exit();
