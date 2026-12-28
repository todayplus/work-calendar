import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { history, mergeHistory, caseInfo, orders, fileName, message, toPdf, subsetter } from '../js/order.js'; import { derive } from '../js/rules.js';
const A = '10-2026-0123456\n2026.06.10 출원\n발명자 : 한가온/윤마루\n29.2\n제출기일 : 26.12.31(목)\n\n26.9.1(화) 의견제출통지서 접수\n\n26.10.5(월) 검토보고서 송부\n[안내] 검토보고서 송부의 건\n안녕하세요.\n25.12.22 임시출원했던 건입니다.\n26.10.7(수)까지 회신 부탁드립니다.\n감사합니다.\n \n26.12.4(금) 보정안 컨펌';
const v = (t, s = '2026-12-31') => derive({ k: 'c|1', id: '1', cal: 'c', summary: t, s, e: s, t0: '', t1: '', ml: null, app: '10-2026-0123456' });
test('메모를 날짜별 경과로 나누고 머리말과 메일 속 날짜는 섞지 않는다', () => {
  const h = history(A); assert.equal(h.head.length, 5); assert.deepEqual(h.items.map((i) => i.title), ['의견제출통지서 접수', '검토보고서 송부', '보정안 컨펌']);
  assert.ok(h.items[1].body.includes('25.12.22 임시출원했던 건입니다.'));
});
test('같은 사건 메모를 합치면 겹치는 경과는 한 번만', () => { const m = mergeHistory([A, '26.9.1(화) 의견제출통지서 접수\n원문 첨부\n\n26.8.1(토) 우선심사신청 완료']); assert.deepEqual(m.items.slice(0, 2).map((i) => i.title), ['우선심사신청 완료', '의견제출통지서 접수']); assert.deepEqual(m.items[1].body, ['원문 첨부']); });
test('사건 정보, 자주 쓰는 지시, 파일 이름, 메신저 문구', () => {
  const e = v('[홍길동][기일][최후]SP25-140_마루에너지(윤 책임)_열전 소자 냉각 모듈'), c = caseInfo(e, history(A)); assert.equal(c.app, '10-2026-0123456'); assert.equal(c.inventor, '한가온/윤마루'); assert.equal(c.due, '2026-12-31'); assert.equal(c.client, '마루에너지(윤 책임)'); assert.match(orders(e, c)[0][1], /의견서와 보정서 제출해 주세요 \(제출기일 26\.12\.31\(목\)\)/);
  const o = { date: '2026-12-28', to: '김관리', text: '제출해 주세요.', by: '2026-12-30', info: c }; assert.equal(fileName(o), '261228_업무지시_SP25-140_마루에너지_열전 소자 냉각 모듈'); assert.equal(message(o), '@김관리 SP25-140 마루에너지(윤 책임) 열전 소자 냉각 모듈\n제출해 주세요.\n처리 기한: 26.12.30(수)');
});
test('PDF로 만들고, 긴 메모는 여러 쪽으로 넘긴다', async () => {
  const m = await import('../vendor/pdfmake/pdfmake.mjs'), f = (n) => readFileSync(new URL(`../vendor/pdfmake/NotoSansKR-${n}.ttf`, import.meta.url)), lib = { ...m, regular: f('Regular'), bold: f('Bold'), subset: await subsetter(readFileSync(new URL('../vendor/pdfmake/harfbuzz-subset.wasm', import.meta.url))) };
  const small = m.fontkit.create(lib.subset(lib.regular, '가힣完①A7☃')); for (const c of '가힣完①A7') assert.ok(small.glyphForCodePoint(c.codePointAt(0)).path.commands.length > 3, `${c} 모양이 비어 있다`);
  const e = v('[홍길동][기일]SP25-140_마루에너지_열전 소자 냉각 모듈'), h = history(A + '\n\n26.12.5(토) 긴 메일\n' + '아주 긴 본문 줄입니다. 띄어쓰기없이이어지는글자가아주길게계속되는경우도줄안에서끊어야합니다. ①②③ 完 登 😀 '.repeat(4).concat('\n').repeat(60));
  const r = await toPdf(lib, { date: '2026-12-28', to: '관리팀', from: '홍길동', by: '2026-12-30', text: '의견서와 보정서 제출해 주세요.\n완료 후 알려 주세요.', info: caseInfo(e, h), items: h.items, body: true }); assert.ok(r.pages >= 3); assert.equal(Buffer.from(r.bytes.slice(0, 5)).toString(), '%PDF-'); assert.ok(r.bytes.length < 400000, String(r.bytes.length));
});
