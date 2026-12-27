// 실행: node tests/oa.test.mjs  (통지서 내용은 모두 지어낸 예시)
import assert from 'node:assert/strict';
import { parseNotice, noticeMemo, findCase, newBody, toLines } from '../js/oa.js';
let n = 0; const t = (name, f) => { f(); n++; };
const doc = (o = {}) => `${o.no || '10-2026-0123456'}
발송번호: 9-5-2026-000000001 수신 서울특별시 어딘가 (가
발송일자: 2026.12.01. 상동, 빌딩) 501호
제출기일: 2027.02.01. 법률사무소)
지 식 재 산 처
의견제출통지서
출 원 인 성 명 주식회사 가온테크 (특허고객번호: 120000000000)
주 소 서울특별시
대 리 인 성 명 홍길동 외 2 명
${o.title || '발 명 의 명 칭 토양 수분을 이용한 자동 급수 장치 및\n그 제어 방법'}
출 원 번 호 ${o.no || '10-2026-0123456'}
출 원 일 자 2026.08.31.
1. 이 출원에 대한 심사결과 다음과 같은 거절이유가 있어 특허법 제63조에 따라 이를 통지
하오니 상기 제출기일(2027.02.01.)까지 의견서[특허법시행규칙 별지 제24호서식]를 제출
${o.extra || ''}
[심사결과]
□ 심사 대상 청구항 : 제1-10항
□ 이 출원의 거절이유가 있는 부분과 관련 법조항
순번 거절이유가 있는 부분 관련 법조항
${o.rows || '1 청구항 전항 특허법 제29조제2항'}
[구체적인 거절이유]
특허법 제36조제1항은 본문에만 나온다
2026.12.01.
지식재산처 전기통신심사국
건설기술심사과 심사관 김하늘
<< 안내 >>
이 통지서 내용에 대한 사항은 지식재산처 건설기술심사과 ☎042-481-0000(대표번호)로 문의
특허법 제15조`.split('\n');
const P = (o) => parseNotice(doc(o));
t('기본 값', () => { const p = P(); assert.deepEqual([p.kind, p.appNo, p.appDate, p.sent, p.due, p.applicant, p.name, p.laws, p.team, p.examiner, p.tel, p.right, p.final, p.partial, p.missing], ['의견제출통지서', '10-2026-0123456', '2026-08-31', '2026-12-01', '2027-02-01', '주식회사 가온테크', '토양 수분을 이용한 자동 급수 장치 및 그 제어 방법', ['29.2'], '건설기술심사과', '김하늘', '042-481-0000', '특허', false, false, []]); });
t('여러 조문과 일부 청구항', () => { const p = P({ rows: '1 청구항 제1항, 제3항, 제5-7항 특허법 제29조제1항제2호, 제29조제2항\n2 청구항 제2항, 제4항 특허법 제42조제4항제1호 및 제2호' }); assert.deepEqual(p.laws, ['29.1.2', '29.2', '42.4.1', '42.4.2']); assert.equal(p.partial, true); });
t('나눠 적었지만 전부 거절', () => assert.equal(P({ rows: '1 청구항 제1-5항 특허법 제29조제2항\n2 청구항 제6항 내지 제10항 특허법 제29조제2항' }).partial, false));
t('최후', () => { const p = P({ extra: '이 통지는 최후거절이유통지에 해당합니다.' }); assert.equal(p.final, true); assert.equal(noticeMemo(p, '2026.10.02 우선심사결정'), '10-2026-0123456\n2026.08.31 출원\n2026.10.02 우선심사결정\n최후\n29.2\n건설기술심사과 김하늘 심사관(042-481-0000)\n제출기일 : 27.2.1(월)'); });
t('디자인', () => { const p = P({ no: '30-2026-0001234', title: '디자인의 대상이 되는 물품 키링', rows: '1 전부 디자인보호법 제33조제1항 공업상 이용할 수 있는' }); assert.deepEqual([p.right, p.name, p.laws], ['디자인', '키링', ['공업상 이용가능성']]); });
t('다른 문서·글자 없는 PDF', () => { assert.equal(parseNotice(['견적서', '합계 100원']).kind, ''); assert.equal(parseNotice([]).missing.length, 4); });
t('사건 찾기', () => {
  const v = [{ k: 'a', work: true, app: '', name: '자동 급수 장치', body: '가온테크_자동 급수 장치', s: '2026-08-01' }, { k: 'b', work: true, app: '10-2026-0123456', name: '토양 수분 급수', body: 'SP26-1_가온테크_토양 수분 급수', s: '2026-08-31' }, { k: 'c', work: true, app: '', name: 'x', body: 'y', s: '2026-09-01' }];
  const f = findCase(P(), v, new Map([['c', '출원번호 10-2026-0123456']])); assert.deepEqual(f.sure.map((x) => x.k), ['b', 'c']);
  assert.equal(newBody(P()), '가온테크_토양 수분을 이용한 자동 급수 장치 및 그 제어 방법');
});
t('글자 조각 모으기', () => { const i = (str, x, y, w) => ({ str, width: w, transform: [10, 0, 0, 10, x, y] }); assert.deepEqual(toLines([i('나', 30, 100.5, 10), i('가', 0, 100, 10), i('다', 0, 80, 10), i('라', 10.5, 80, 10)]), ['가 나', '다라']); });
console.log(`oa: ${n}개 통과`);
